import { All, Body, Controller, Get, Headers, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { TokenSource, UsageStatus } from '@prisma/client';
import type { Request, Response } from 'express';
import { bearerToken } from '../guards/auth.guard';
import { BillingPreauthorization, BillingService } from '../services/billing.service';
import { GatewayService } from '../services/gateway.service';
import { isFallbackable, UpstreamKeyService } from '../services/upstream-key.service';

@Controller('v1')
export class GatewayController {
  constructor(
    private readonly gateway: GatewayService,
    private readonly billing: BillingService,
    private readonly upstreamKeys: UpstreamKeyService,
  ) {}

  @Get('models')
  async models(@Headers('authorization') authorization: string | undefined, @Req() req: Request) {
    const rawKey = bearerToken(authorization);
    if (!rawKey) throw new UnauthorizedException('Missing API key');
    const { apiKey } = await this.gateway.authenticateApiKey(rawKey, { requireBalance: false, requireDailyLimit: false, clientIp: req.ip });
    return this.gateway.listAvailableModels(apiKey);
  }

  @Post('chat/completions')
  chat(@Headers('authorization') authorization: string | undefined, @Body() body: any, @Req() req: Request, @Res() res: Response) {
    return this.proxyOpenAiEndpoint(authorization, body, req, res, {
      upstreamPath: '/v1/chat/completions',
      requestType: 'chat.completions',
    });
  }

  @Post('responses')
  responses(@Headers('authorization') authorization: string | undefined, @Body() body: any, @Req() req: Request, @Res() res: Response) {
    return this.proxyOpenAiEndpoint(authorization, body, req, res, {
      upstreamPath: '/v1/responses',
      requestType: 'responses',
    });
  }

  private async proxyOpenAiEndpoint(
    authorization: string | undefined,
    body: any,
    req: Request,
    res: Response,
    options: { upstreamPath: string; requestType: string },
  ) {
    const started = Date.now();
    const rawKey = bearerToken(authorization);
    if (!rawKey) {
      res.status(401).json({ error: { message: 'Missing API key' } });
      return;
    }

    let auth;
    let route;
    try {
      auth = await this.gateway.authenticateApiKey(rawKey, { clientIp: req.ip });
      route = await this.gateway.resolveRoute(auth.apiKey, body.model);
    } catch (error: any) {
      res.status(error.status ?? 403).json({ error: { message: error.message ?? 'Forbidden' } });
      return;
    }

    const estimated = this.billing.estimateRequestUsage(body, route.model);
    try {
      await this.gateway.enforceRateLimit(auth.apiKey, estimated.totalTokens);
    } catch (error: any) {
      const statusCode = error.status ?? 429;
      await this.billing.recordUsage({
        userId: auth.user.id,
        apiKeyId: auth.apiKey.id,
        apiKeyName: auth.apiKey.name,
        modelId: route.model.id,
        modelName: body.model,
        channelId: route.channel.id,
        requestType: options.requestType,
        estimated,
        tokenSource: TokenSource.ESTIMATED,
        latencyMs: Date.now() - started,
        status: UsageStatus.FAILED,
        statusCode,
        errorMessage: error.message ?? 'Rate limit exceeded',
        userAgent: req.headers['user-agent'],
        clientIp: req.ip,
      });
      res.status(statusCode).json({ error: { message: error.message ?? 'Rate limit exceeded' } });
      return;
    }

    let preauthorization: BillingPreauthorization | undefined;
    try {
      preauthorization = await this.billing.preauthorize(auth.user.id, route.model, body);
    } catch (error: any) {
      const statusCode = error.status ?? 403;
      await this.billing.recordUsage({
        userId: auth.user.id,
        apiKeyId: auth.apiKey.id,
        apiKeyName: auth.apiKey.name,
        modelId: route.model.id,
        modelName: body.model,
        channelId: route.channel.id,
        requestType: options.requestType,
        estimated,
        tokenSource: TokenSource.ESTIMATED,
        latencyMs: Date.now() - started,
        status: UsageStatus.FAILED,
        statusCode,
        errorMessage: error.message ?? 'Insufficient balance',
        userAgent: req.headers['user-agent'],
        clientIp: req.ip,
      });
      res.status(statusCode).json({ error: { message: error.message ?? 'Insufficient balance' } });
      return;
    }

    const upstreamBody = prepareUpstreamBody(body, route.upstreamModelName, options.requestType);
    const upstreamUrl = this.gateway.upstreamUrl(route.channel.baseUrl, options.upstreamPath);
    const attempts = await this.upstreamKeys.attemptsForChannel(route.channel, Number(route.channel.maxRetries ?? 0) + 1);
    let lastError = 'No available upstream key';
    let lastStatus = 502;
    let fallbackReason: string | undefined;
    const fallbackEvents: string[] = [];

    for (let attemptIndex = 0; attemptIndex < attempts.length; attemptIndex += 1) {
      const attempt = attempts[attemptIndex];
      let hasSentChunkToClient = false;
      let captured = '';

      try {
        const upstream = await fetch(upstreamUrl, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${attempt.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify(upstreamBody),
          signal: AbortSignal.timeout(route.channel.timeoutMs),
        });

        if (!upstream.ok) {
          const data = await readUpstreamPayload(upstream);
          const message = stringifyError(data);
          lastError = message;
          lastStatus = upstream.status;
          await this.upstreamKeys.markFailure(attempt.id, upstream.status, message);
          if (isFallbackable(upstream.status, message) && attemptIndex < attempts.length - 1) {
            fallbackEvents.push(`${attempt.name}:${upstream.status}:${message.slice(0, 120)}`);
            fallbackReason = fallbackEvents.join(' | ');
            continue;
          }
          res.status(upstream.status).json(data);
          await this.recordProxyUsage({
            auth,
            route,
            body,
            req,
            started,
            attempt,
            attemptIndex,
            fallbackReason,
            requestType: options.requestType,
            status: UsageStatus.FAILED,
            statusCode: upstream.status,
            errorMessage: message,
            estimatedOutput: JSON.stringify(data),
            preauthorization,
          });
          return;
        }

        res.status(upstream.status);
        copyUpstreamHeaders(upstream, res);

        if (body.stream) {
          res.setHeader('content-type', 'text/event-stream; charset=utf-8');
          try {
            if (upstream.body) {
              for await (const chunk of upstream.body as any) {
                hasSentChunkToClient = true;
                const text = Buffer.from(chunk).toString('utf8');
                captured += captured.length < 120000 ? text : '';
                res.write(chunk);
              }
            }
            res.end();
            const usageLog = await this.recordProxyUsage({
              auth,
              route,
              body,
              req,
              started,
              attempt,
              attemptIndex,
              fallbackReason,
              requestType: options.requestType,
              status: UsageStatus.SUCCESS,
              statusCode: upstream.status,
              usage: parseStreamUsage(captured),
              estimatedOutput: captured,
              streamStarted: true,
              preauthorization,
            });
            await this.upstreamKeys.markSuccess(attempt.id, usageLog.totalTokens);
            return;
          } catch (streamError: any) {
            lastError = streamError.message ?? 'Stream interrupted';
            lastStatus = 502;
            await this.upstreamKeys.markFailure(attempt.id, 0, lastError);
            if (!hasSentChunkToClient && attemptIndex < attempts.length - 1) {
              fallbackReason = fallbackReason ?? 'stream_failed_before_first_chunk';
              continue;
            }
            if (!res.headersSent) res.status(502);
            res.end();
            await this.recordProxyUsage({
              auth,
              route,
              body,
              req,
              started,
              attempt,
              attemptIndex,
              fallbackReason: 'stream_interrupted',
              requestType: options.requestType,
              status: hasSentChunkToClient ? UsageStatus.PARTIAL : UsageStatus.FAILED,
              statusCode: 502,
              errorMessage: lastError,
              usage: parseStreamUsage(captured),
              estimatedOutput: captured,
              streamStarted: true,
              streamInterrupted: true,
              preauthorization,
            });
            return;
          }
        }

        const data = await upstream.json();
        res.json(data);
        const usageLog = await this.recordProxyUsage({
          auth,
          route,
          body,
          req,
          started,
          attempt,
          attemptIndex,
          fallbackReason,
          requestType: options.requestType,
          status: UsageStatus.SUCCESS,
          statusCode: upstream.status,
          usage: normalizeUsage(data?.usage),
          estimatedOutput: JSON.stringify(data),
          preauthorization,
        });
        await this.upstreamKeys.markSuccess(attempt.id, usageLog.totalTokens);
        return;
      } catch (error: any) {
        const message = error.message ?? 'Upstream request failed';
        lastError = message;
        lastStatus = 502;
        await this.upstreamKeys.markFailure(attempt.id, 0, message);
        if (isFallbackable(0, message) && !hasSentChunkToClient && attemptIndex < attempts.length - 1) {
          fallbackEvents.push(`${attempt.name}:network:${message.slice(0, 120)}`);
          fallbackReason = fallbackEvents.join(' | ');
          continue;
        }
        await this.recordProxyUsage({
          auth,
          route,
          body,
          req,
          started,
          attempt,
          attemptIndex,
          fallbackReason,
          requestType: options.requestType,
          status: UsageStatus.FAILED,
          statusCode: 502,
          errorMessage: message,
          estimatedOutput: captured,
          preauthorization,
        });
        if (!res.headersSent) res.status(502).json({ error: { message: 'Upstream request failed', detail: message } });
        else res.end();
        return;
      }
    }

    await this.billing.recordUsage({
      userId: auth.user.id,
      apiKeyId: auth.apiKey.id,
      apiKeyName: auth.apiKey.name,
      modelId: route.model.id,
      modelName: body.model,
      channelId: route.channel.id,
      retryCount: attempts.length,
      fallbackReason,
      requestType: options.requestType,
      estimated: this.billing.estimateTokens(body),
      tokenSource: TokenSource.ESTIMATED,
      latencyMs: Date.now() - started,
      status: UsageStatus.FAILED,
      statusCode: lastStatus,
      errorMessage: lastError.slice(0, 2000),
      userAgent: req.headers['user-agent'],
      clientIp: req.ip,
      preauthorization,
    });
    res.status(lastStatus).json({ error: { message: 'No available upstream key', detail: lastError } });
  }

  private recordProxyUsage(input: {
    auth: any;
    route: any;
    body: any;
    req: Request;
    started: number;
    attempt: { id?: string; name: string };
    attemptIndex: number;
    fallbackReason?: string;
    requestType: string;
    status: UsageStatus;
    statusCode: number;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    errorMessage?: string;
    estimatedOutput?: string;
    streamStarted?: boolean;
    streamInterrupted?: boolean;
    preauthorization?: BillingPreauthorization;
  }) {
    return this.billing.recordUsage({
      userId: input.auth.user.id,
      apiKeyId: input.auth.apiKey.id,
      apiKeyName: input.auth.apiKey.name,
      modelId: input.route.model.id,
      modelName: input.body.model,
      channelId: input.route.channel.id,
      upstreamKeyId: input.attempt.id,
      upstreamKeyName: input.attempt.name,
      retryCount: input.attemptIndex,
      fallbackReason: input.fallbackReason,
      requestType: input.requestType,
      usage: input.usage,
      estimated: input.usage ? undefined : this.billing.estimateTokens(input.body, input.estimatedOutput ?? ''),
      tokenSource: input.usage ? TokenSource.UPSTREAM : TokenSource.ESTIMATED,
      latencyMs: Date.now() - input.started,
      status: input.status,
      statusCode: input.statusCode,
      errorMessage: input.errorMessage?.slice(0, 2000),
      streamStarted: input.streamStarted,
      streamInterrupted: input.streamInterrupted,
      userAgent: input.req.headers['user-agent'],
      clientIp: input.req.ip,
      preauthorization: input.preauthorization,
    });
  }

  @All('*path')
  fallback(@Res() res: Response) {
    res.status(404).json({ error: { message: 'This OpenAI-compatible endpoint is not enabled in MVP' } });
  }
}

function copyUpstreamHeaders(upstream: globalThis.Response, res: Response) {
  upstream.headers.forEach((value, key) => {
    if (!['content-encoding', 'content-length', 'transfer-encoding'].includes(key.toLowerCase())) {
      res.setHeader(key, value);
    }
  });
}

async function readUpstreamPayload(upstream: globalThis.Response) {
  const text = await upstream.text();
  try {
    return JSON.parse(text);
  } catch {
    return { error: { message: text || upstream.statusText } };
  }
}

function stringifyError(data: any) {
  return (data?.error?.message || data?.message || JSON.stringify(data)).slice(0, 2000);
}

function normalizeUsage(usage: any) {
  if (!usage) return undefined;
  return {
    prompt_tokens: usage.prompt_tokens ?? usage.input_tokens,
    completion_tokens: usage.completion_tokens ?? usage.output_tokens,
    total_tokens: usage.total_tokens,
  };
}

function prepareUpstreamBody(body: any, upstreamModelName: string, requestType: string) {
  const upstreamBody = { ...body, model: upstreamModelName };
  if (requestType === 'chat.completions' && body?.stream) {
    upstreamBody.stream_options = {
      ...(body.stream_options && typeof body.stream_options === 'object' ? body.stream_options : {}),
      include_usage: true,
    };
  }
  return upstreamBody;
}

function parseStreamUsage(captured: string) {
  if (!captured) return undefined;
  const lines = captured.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const raw = trimmed.slice(5).trim();
    if (!raw || raw === '[DONE]') continue;
    try {
      const parsed = JSON.parse(raw);
      const usage = normalizeUsage(parsed?.usage);
      if (usage && (usage.prompt_tokens || usage.completion_tokens || usage.total_tokens)) return usage;
    } catch {
      continue;
    }
  }
  return undefined;
}
