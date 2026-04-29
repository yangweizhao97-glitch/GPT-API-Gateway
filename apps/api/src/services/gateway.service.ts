import { ForbiddenException, HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiKey, Prisma, User } from '@prisma/client';
import { gptModelWhere, isGptModelName } from '../gpt';
import { PrismaService } from '../prisma.service';
import { sha256 } from '../security';

@Injectable()
export class GatewayService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async authenticateApiKey(rawKey: string, options: { requireBalance?: boolean; requireDailyLimit?: boolean; clientIp?: string } = {}): Promise<{ apiKey: ApiKey; user: User }> {
    const { requireBalance = true, requireDailyLimit = true } = options;
    const apiKey = await this.prisma.apiKey.findUnique({ where: { keyHash: sha256(rawKey) } });
    if (!apiKey || apiKey.status !== 'ACTIVE') throw new UnauthorizedException('Invalid API key');
    if (apiKey.expiresAt && apiKey.expiresAt <= new Date()) throw new UnauthorizedException('API key expired');
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: apiKey.userId } });
    if (user.status !== 'ACTIVE') throw new ForbiddenException('User is disabled');
    if (requireBalance && Number(user.balance) <= 0) throw new ForbiddenException('Insufficient balance');
    await this.ensureKeyPolicy(apiKey, options.clientIp);
    if (requireDailyLimit) await this.ensureDailyLimit(apiKey);
    return { apiKey, user };
  }

  async listAvailableModels(apiKey: ApiKey) {
    const allowList = Array.isArray(apiKey.modelAllowList) ? (apiKey.modelAllowList as string[]) : null;
    const models = await this.prisma.aiModel.findMany({
      where: allowList ? { enabled: true, name: { in: allowList.filter(isGptModelName) } } : gptModelWhere({ enabled: true }),
      orderBy: { name: 'asc' },
    });
    return {
      object: 'list',
      data: models.map((model) => ({
        id: model.name,
        object: 'model',
        created: Math.floor(model.createdAt.getTime() / 1000),
        owned_by: model.vendor,
      })),
    };
  }

  async resolveRoute(apiKey: ApiKey, requestedModel: string) {
    if (!isGptModelName(requestedModel)) {
      throw new ForbiddenException('Only GPT models are enabled on this gateway');
    }

    const allowList = Array.isArray(apiKey.modelAllowList) ? (apiKey.modelAllowList as string[]) : null;
    if (allowList && !allowList.includes(requestedModel)) {
      throw new ForbiddenException('Model is not allowed for this API key');
    }

    const model = await this.prisma.aiModel.findUnique({
      where: { name: requestedModel },
      include: {
        channelBindings: {
          where: { enabled: true, channel: { enabled: true } },
          include: { channel: true },
          orderBy: { channel: { priority: 'asc' } },
          take: 1,
        },
      },
    });
    if (!model || !model.enabled) throw new ForbiddenException('Model is not available');
    const binding = model.channelBindings[0];
    if (!binding) throw new ForbiddenException('Model has no enabled channel');
    return {
      model,
      channel: binding.channel,
      upstreamModelName: binding.upstreamModelName || model.name,
    };
  }

  upstreamUrl(baseUrl: string, path: string) {
    return `${baseUrl.replace(/\/+$/, '')}/${path.replace(/^\/+/, '')}`;
  }

  private async ensureDailyLimit(apiKey: ApiKey) {
    if (!apiKey.dailyLimit || new Prisma.Decimal(apiKey.dailyLimit).lte(0)) return;

    const since = new Date();
    since.setHours(0, 0, 0, 0);
    const usage = await this.prisma.usageLog.aggregate({
      where: {
        apiKeyId: apiKey.id,
        createdAt: { gte: since },
        status: { not: 'FAILED' },
      },
      _sum: { amount: true },
    });
    const spent = usage._sum.amount ?? new Prisma.Decimal(0);
    if (spent.gte(apiKey.dailyLimit)) throw new ForbiddenException('API key daily limit exceeded');
  }

  private async ensureKeyPolicy(apiKey: ApiKey, clientIp?: string) {
    if (apiKey.ipRestrictionEnabled) {
      const allowList = Array.isArray(apiKey.ipAllowList) ? apiKey.ipAllowList.map(String) : [];
      if (!allowList.length || !clientIp || !ipAllowed(clientIp, allowList)) {
        throw new ForbiddenException('API key IP restriction denied');
      }
    }

    if (apiKey.quotaEnabled && apiKey.quotaLimit && new Prisma.Decimal(apiKey.quotaLimit).gt(0)) {
      if (new Prisma.Decimal(apiKey.quotaUsed).gte(apiKey.quotaLimit)) {
        throw new ForbiddenException('API key quota exceeded');
      }
    }

    if (apiKey.rateLimitEnabled) {
      const since = new Date(Date.now() - 60_000);
      if (apiKey.rpmLimit && apiKey.rpmLimit > 0) {
        const count = await this.prisma.usageLog.count({
          where: { apiKeyId: apiKey.id, createdAt: { gte: since }, status: { not: 'FAILED' } },
        });
        if (count >= apiKey.rpmLimit) throw new HttpException('API key RPM limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      }
      if (apiKey.tpmLimit && apiKey.tpmLimit > 0) {
        const usage = await this.prisma.usageLog.aggregate({
          where: { apiKeyId: apiKey.id, createdAt: { gte: since }, status: { not: 'FAILED' } },
          _sum: { totalTokens: true },
        });
        if ((usage._sum.totalTokens ?? 0) >= apiKey.tpmLimit) throw new HttpException('API key TPM limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
      }
    }
  }
}

function ipAllowed(clientIp: string, allowList: string[]) {
  const normalized = normalizeIp(clientIp);
  return allowList.some((rule) => {
    const trimmed = rule.trim();
    if (!trimmed) return false;
    if (!trimmed.includes('/')) return normalizeIp(trimmed) === normalized;
    return cidrContains(normalized, trimmed);
  });
}

function normalizeIp(ip: string) {
  return ip.replace(/^::ffff:/, '').trim();
}

function cidrContains(ip: string, cidr: string) {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  const ipNum = ipv4ToNumber(ip);
  const baseNum = ipv4ToNumber(base);
  if (ipNum === null || baseNum === null || !Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ipNum & mask) === (baseNum & mask);
}

function ipv4ToNumber(ip: string) {
  const parts = normalizeIp(ip).split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}
