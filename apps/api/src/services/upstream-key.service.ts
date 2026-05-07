import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { decryptSecret, encryptSecret, previewSecret, sha256 } from '../security';

export type UpstreamAttempt = {
  id?: string;
  name: string;
  keyPreview: string;
  apiKey: string;
  isLegacyChannelKey: boolean;
};

@Injectable()
export class UpstreamKeyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  list(channelId?: string) {
    return this.prisma.upstreamKey.findMany({
      where: {
        channelId: channelId || undefined,
        status: { not: 'DELETED' },
      },
      orderBy: [{ status: 'asc' }, { priority: 'asc' }, { createdAt: 'desc' }],
      select: publicSelect,
    });
  }

  async create(actorId: string, input: any) {
    if (!input.channelId) throw new BadRequestException('channelId is required');
    if (!input.apiKey) throw new BadRequestException('apiKey is required');
    const apiKey = String(input.apiKey).trim();
    if (!apiKey) throw new BadRequestException('apiKey is required');
    const channel = await this.prisma.channel.findUniqueOrThrow({ where: { id: input.channelId } });
    const keyHash = sha256(apiKey);
    const existing = await this.prisma.upstreamKey.findUnique({ where: { keyHash } });
    if (existing && existing.status !== 'DELETED') {
      throw new BadRequestException('Upstream key already exists');
    }
    if (existing) {
      const key = await this.prisma.upstreamKey.update({
        where: { id: existing.id },
        data: {
          channelId: channel.id,
          name: input.name ?? `${channel.name} Key`,
          keyPreview: previewSecret(apiKey),
          apiKeyCipher: encryptSecret(apiKey, this.secret()),
          status: input.status ?? 'ACTIVE',
          priority: Number(input.priority ?? channel.priority ?? 100),
          weight: Number(input.weight ?? 1),
          dailyTokenLimit: input.dailyTokenLimit === undefined || input.dailyTokenLimit === '' ? null : Number(input.dailyTokenLimit),
          failCount: 0,
          lastError: null,
          lastFailedAt: null,
          cooldownUntil: null,
          deletedAt: null,
        },
        select: publicSelect,
      });
      await this.audit(actorId, 'upstream_key.restore', key.id, { channelId: channel.id, name: key.name, keyPreview: key.keyPreview });
      return key;
    }
    const key = await this.prisma.upstreamKey.create({
      data: {
        channelId: channel.id,
        name: input.name ?? `${channel.name} Key`,
        keyHash,
        keyPreview: previewSecret(apiKey),
        apiKeyCipher: encryptSecret(apiKey, this.secret()),
        status: input.status ?? 'ACTIVE',
        priority: Number(input.priority ?? channel.priority ?? 100),
        weight: Number(input.weight ?? 1),
        dailyTokenLimit: input.dailyTokenLimit === undefined || input.dailyTokenLimit === '' ? null : Number(input.dailyTokenLimit),
      },
      select: publicSelect,
    });
    await this.audit(actorId, 'upstream_key.create', key.id, { channelId: channel.id, name: key.name, keyPreview: key.keyPreview });
    return key;
  }

  async update(actorId: string, id: string, input: any) {
    const data: Prisma.UpstreamKeyUpdateInput = {
      name: input.name,
      status: input.status,
      priority: input.priority === undefined ? undefined : Number(input.priority),
      weight: input.weight === undefined ? undefined : Number(input.weight),
      dailyTokenLimit: input.dailyTokenLimit === undefined || input.dailyTokenLimit === '' ? undefined : input.dailyTokenLimit === null ? null : Number(input.dailyTokenLimit),
      dailyTokenUsed: input.dailyTokenUsed === undefined ? undefined : Number(input.dailyTokenUsed),
      cooldownUntil: input.cooldownUntil === undefined ? undefined : input.cooldownUntil ? new Date(input.cooldownUntil) : null,
    };
    if (input.apiKey) {
      data.keyHash = sha256(input.apiKey);
      data.keyPreview = previewSecret(input.apiKey);
      data.apiKeyCipher = encryptSecret(input.apiKey, this.secret());
      data.failCount = 0;
      data.lastError = null;
      data.cooldownUntil = null;
    }
    const key = await this.prisma.upstreamKey.update({ where: { id }, data, select: publicSelect });
    await this.audit(actorId, 'upstream_key.update', id, { name: key.name, status: key.status, keyPreview: key.keyPreview });
    return key;
  }

  async setStatus(actorId: string, id: string, status: string) {
    const key = await this.prisma.upstreamKey.update({
      where: { id },
      data: {
        status: status as any,
        cooldownUntil: status === 'COOLDOWN' ? new Date(Date.now() + 60_000) : null,
        deletedAt: status === 'DELETED' ? new Date() : null,
      },
      select: publicSelect,
    });
    await this.audit(actorId, `upstream_key.${status.toLowerCase()}`, id, { keyPreview: key.keyPreview, name: key.name });
    return key;
  }

  async remove(actorId: string, id: string) {
    const key = await this.prisma.upstreamKey.findUnique({ where: { id }, select: publicSelect });
    if (!key) throw new NotFoundException('Upstream key not found');
    await this.prisma.$transaction(async (tx) => {
      await tx.usageLog.updateMany({
        where: { upstreamKeyId: id },
        data: { upstreamKeyId: null },
      });
      await tx.upstreamKey.delete({ where: { id } });
    });
    await this.audit(actorId, 'upstream_key.delete', id, { keyPreview: key.keyPreview, name: key.name });
    return { ok: true, deletedId: id };
  }

  async test(actorId: string, id: string) {
    const key = await this.prisma.upstreamKey.findUnique({ where: { id }, include: { channel: true } });
    if (!key || key.status === 'DELETED') throw new NotFoundException('Upstream key not found');
    const started = Date.now();
    const response = await fetch(`${key.channel.baseUrl.replace(/\/+$/, '')}/v1/models`, {
      headers: { authorization: `Bearer ${decryptSecret(key.apiKeyCipher, this.secret())}` },
      signal: AbortSignal.timeout(15_000),
    }).catch((error) => ({ ok: false, status: 0, statusText: error.message }));
    const result = { ok: response.ok, status: response.status, statusText: response.statusText, latencyMs: Date.now() - started };
    await this.audit(actorId, 'upstream_key.test', id, { keyPreview: key.keyPreview, ...result });
    if (result.ok) {
      await this.prisma.upstreamKey.update({
        where: { id },
        data: { status: 'ACTIVE', failCount: 0, lastError: null, cooldownUntil: null },
      });
    } else {
      await this.markFailure(id, result.status, result.statusText);
    }
    return result;
  }

  async attemptsForChannel(channel: { id: string; name: string; apiKeyCipher: string; priority: number }, limit: number): Promise<UpstreamAttempt[]> {
    const now = new Date();
    const keys = await this.prisma.upstreamKey.findMany({
      where: {
        channelId: channel.id,
        OR: [
          { status: 'ACTIVE', OR: [{ cooldownUntil: null }, { cooldownUntil: { lte: now } }] },
          { status: 'COOLDOWN', cooldownUntil: { lte: now } },
        ],
      },
      orderBy: [{ priority: 'desc' }, { updatedAt: 'asc' }],
      take: 200,
    });
    const available: typeof keys = [];
    for (const key of keys) {
      let prepared = await this.prepareDailyQuota(key);
      if (isLocalQuotaExhausted(prepared)) continue;
      if (prepared.status === 'COOLDOWN') {
        prepared = await this.prisma.upstreamKey.update({
          where: { id: prepared.id },
          data: { status: 'ACTIVE', cooldownUntil: null },
        });
      }
      available.push(prepared);
    }
    if (available.length > 0) {
      return weightedByPriority(available, Math.max(1, limit)).map((key) => ({
        id: key.id,
        name: key.name,
        keyPreview: key.keyPreview,
        apiKey: decryptSecret(key.apiKeyCipher, this.secret()),
        isLegacyChannelKey: false,
      }));
    }

    return [
      {
        name: `${channel.name} Legacy Key`,
        keyPreview: 'legacy-channel-key',
        apiKey: decryptSecret(channel.apiKeyCipher, this.secret()),
        isLegacyChannelKey: true,
      },
    ];
  }

  async markSuccess(id?: string, totalTokens = 0) {
    if (!id) return Promise.resolve(null);
    const key = await this.prisma.upstreamKey.findUnique({ where: { id } });
    if (!key) return null;
    const prepared = await this.prepareDailyQuota(key);
    const resetAt = prepared.dailyTokenResetAt ?? nextDailyReset();
    return this.prisma.upstreamKey.update({
      where: { id },
      data: {
        lastUsedAt: new Date(),
        failCount: 0,
        lastError: null,
        cooldownUntil: null,
        status: 'ACTIVE',
        dailyTokenResetAt: resetAt,
        dailyTokenUsed: { increment: Math.max(0, Math.trunc(totalTokens || 0)) },
      },
    });
  }

  markFailure(id: string | undefined, statusCode: number | undefined, message: string) {
    if (!id) return Promise.resolve(null);
    const next = classifyKeyState(statusCode, message);
    return this.prisma.upstreamKey.update({
      where: { id },
      data: {
        status: next.status as any,
        failCount: { increment: 1 },
        lastError: message.slice(0, 2000),
        lastFailedAt: new Date(),
        cooldownUntil: next.cooldownMs ? new Date(Date.now() + next.cooldownMs) : null,
      },
    });
  }

  private secret() {
    return this.config.get<string>('SECRET_ENCRYPTION_KEY') ?? this.config.get<string>('JWT_SECRET') ?? 'dev-encryption-secret';
  }

  private audit(actorId: string, action: string, target?: string, metadata?: any) {
    return this.prisma.auditLog.create({ data: { actorId, action, target, metadata } });
  }

  private async prepareDailyQuota(key: any): Promise<any> {
    if (!key.dailyTokenLimit || key.dailyTokenLimit <= 0) return key;
    const now = new Date();
    if (!key.dailyTokenResetAt || key.dailyTokenResetAt <= now) {
      return this.prisma.upstreamKey.update({
        where: { id: key.id },
        data: { dailyTokenUsed: 0, dailyTokenResetAt: nextDailyReset(now) },
      });
    }
    return key;
  }
}

export function isFallbackable(statusCode: number | undefined, message = '') {
  const lower = message.toLowerCase();
  return (
    statusCode === 0 ||
    statusCode === 429 ||
    (statusCode !== undefined && statusCode >= 500) ||
    lower.includes('rate_limit_exceeded') ||
    lower.includes('insufficient_quota') ||
    lower.includes('billing_hard_limit_reached') ||
    lower.includes('quota_exceeded') ||
    lower.includes('timeout') ||
    lower.includes('terminated') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  );
}

function classifyKeyState(statusCode: number | undefined, message: string) {
  const lower = message.toLowerCase();
  if (lower.includes('insufficient_quota') || lower.includes('billing_hard_limit_reached') || lower.includes('quota_exceeded')) {
    return { status: 'EXHAUSTED', cooldownMs: 0 };
  }
  if (statusCode === 401 || statusCode === 403) return { status: 'ERROR', cooldownMs: 0 };
  if (statusCode === 429 || lower.includes('rate_limit_exceeded')) return { status: 'COOLDOWN', cooldownMs: 60_000 };
  if (statusCode === 0 || (statusCode !== undefined && statusCode >= 500)) return { status: 'COOLDOWN', cooldownMs: 60_000 };
  return { status: 'ERROR', cooldownMs: 0 };
}

function isLocalQuotaExhausted(key: { dailyTokenLimit: number | null; dailyTokenUsed: number; dailyTokenResetAt: Date | null }) {
  if (!key.dailyTokenLimit || key.dailyTokenLimit <= 0) return false;
  return Boolean(key.dailyTokenResetAt && key.dailyTokenResetAt > new Date() && key.dailyTokenUsed >= key.dailyTokenLimit);
}

function nextDailyReset(from = new Date()) {
  const reset = new Date(from);
  reset.setHours(24, 0, 0, 0);
  return reset;
}

function weightedByPriority<T extends { priority: number; weight: number }>(keys: T[], limit: number) {
  const grouped = new Map<number, T[]>();
  for (const key of keys) {
    const group = grouped.get(key.priority) ?? [];
    group.push(key);
    grouped.set(key.priority, group);
  }

  const selected: T[] = [];
  const priorities = [...grouped.keys()].sort((a, b) => b - a);
  for (const priority of priorities) {
    const group = grouped.get(priority)!;
    const sampled = group
      .map((key) => ({
        key,
        score: Math.pow(Math.random(), 1 / Math.max(1, Number(key.weight || 1))),
      }))
      .sort((a, b) => b.score - a.score)
      .map((item) => item.key);
    for (const key of sampled) {
      selected.push(key);
      if (selected.length >= limit) return selected;
    }
  }
  return selected;
}

const publicSelect = {
  id: true,
  channelId: true,
  name: true,
  keyPreview: true,
  status: true,
  priority: true,
  weight: true,
  dailyTokenLimit: true,
  dailyTokenUsed: true,
  dailyTokenResetAt: true,
  failCount: true,
  lastError: true,
  lastFailedAt: true,
  lastUsedAt: true,
  cooldownUntil: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UpstreamKeySelect;
