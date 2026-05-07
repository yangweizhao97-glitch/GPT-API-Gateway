import { BadRequestException, Body, Controller, Delete, Get, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, TransactionType } from '@prisma/client';
import { AuthGuard } from '../guards/auth.guard';
import { AdminGuard } from '../guards/admin.guard';
import { gptModelWhere, isGptModelName } from '../gpt';
import { PrismaService } from '../prisma.service';
import { decryptSecret, encryptSecret, previewSecret, randomSecret, sha256 } from '../security';
import { BillingService } from '../services/billing.service';
import { UpstreamKeyService } from '../services/upstream-key.service';

@Controller('api/admin')
@UseGuards(AuthGuard, AdminGuard)
export class AdminController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly billing: BillingService,
    private readonly upstreamKeys: UpstreamKeyService,
  ) {}

  @Get('dashboard')
  async dashboard() {
    const since = startOfToday();
    const [users, apiKeys, upstreamKeyStats, usage, todayUsage, todaySuccess, todayFailed, todayRecharge, modelStats, channelStats, recentErrors] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.apiKey.count(),
      this.prisma.upstreamKey.groupBy({
        by: ['status'],
        where: { status: { not: 'DELETED' } },
        _count: true,
      }),
      this.prisma.usageLog.aggregate({ _sum: { amount: true, cost: true, totalTokens: true }, _count: true }),
      this.prisma.usageLog.aggregate({
        where: { createdAt: { gte: since } },
        _sum: { amount: true, cost: true, totalTokens: true },
        _count: true,
      }),
      this.prisma.usageLog.count({ where: { createdAt: { gte: since }, status: 'SUCCESS' } }),
      this.prisma.usageLog.count({ where: { createdAt: { gte: since }, status: { not: 'SUCCESS' } } }),
      this.prisma.walletTransaction.aggregate({
        where: { createdAt: { gte: since }, amount: { gt: 0 } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.usageLog.groupBy({
        by: ['modelName'],
        _sum: { amount: true, cost: true, totalTokens: true },
        _count: true,
        orderBy: { _count: { modelName: 'desc' } },
        take: 10,
      }),
      this.prisma.usageLog.groupBy({
        by: ['channelId'],
        _sum: { amount: true, cost: true, totalTokens: true },
        _count: true,
        orderBy: { _count: { channelId: 'desc' } },
        take: 10,
      }),
      this.prisma.usageLog.findMany({
        where: { status: { not: 'SUCCESS' } },
        orderBy: { createdAt: 'desc' },
        take: 10,
      }),
    ]);
    return { users, apiKeys, upstreamKeyStats, usage, todayUsage, todaySuccess, todayFailed, todayRecharge, modelStats, channelStats, recentErrors };
  }

  @Get('users')
  async users(@Query('q') q?: string) {
    const since = startOfToday();
    const keyword = q?.trim();
    const users = await this.prisma.user.findMany({
      where: keyword
        ? {
            OR: [
              { email: { contains: keyword } },
              { name: { contains: keyword } },
            ],
          }
        : undefined,
      orderBy: { createdAt: 'desc' },
      take: 200,
      select: { id: true, email: true, name: true, role: true, status: true, balance: true, createdAt: true },
    });
    const ids = users.map((user) => user.id);
    const [keyCounts, todayUsage, totalUsage, lastRequests] = await Promise.all([
      this.prisma.apiKey.groupBy({ by: ['userId'], where: { userId: { in: ids }, status: { not: 'DELETED' } }, _count: true }),
      this.prisma.usageLog.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, createdAt: { gte: since }, status: { not: 'FAILED' } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.usageLog.groupBy({
        by: ['userId'],
        where: { userId: { in: ids }, status: { not: 'FAILED' } },
        _sum: { amount: true },
        _count: true,
      }),
      this.prisma.usageLog.groupBy({
        by: ['userId'],
        where: { userId: { in: ids } },
        _max: { createdAt: true },
      }),
    ]);
    const keyCountMap = Object.fromEntries(keyCounts.map((item) => [item.userId, item._count]));
    const todayMap = Object.fromEntries(todayUsage.map((item) => [item.userId, item]));
    const totalMap = Object.fromEntries(totalUsage.map((item) => [item.userId, item]));
    const lastMap = Object.fromEntries(lastRequests.map((item) => [item.userId, item._max.createdAt]));
    return users.map((user) => ({
      ...user,
      apiKeyCount: keyCountMap[user.id] ?? 0,
      todayRequests: todayMap[user.id]?._count ?? 0,
      todaySpend: todayMap[user.id]?._sum?.amount ?? 0,
      totalRequests: totalMap[user.id]?._count ?? 0,
      totalSpend: totalMap[user.id]?._sum?.amount ?? 0,
      lastRequestAt: lastMap[user.id],
    }));
  }

  @Get('users/:id')
  async user(@Param('id') id: string) {
    const since = startOfToday();
    const [user, apiKeys, recentUsage, walletTransactions, todayUsage, totalUsage] = await Promise.all([
      this.prisma.user.findUnique({
        where: { id },
        select: { id: true, email: true, name: true, role: true, status: true, balance: true, createdAt: true, updatedAt: true },
      }),
      this.prisma.apiKey.findMany({
        where: { userId: id, status: { not: 'DELETED' } },
        orderBy: { createdAt: 'desc' },
        select: adminApiKeySelect,
      }),
      this.prisma.usageLog.findMany({ where: { userId: id }, orderBy: { createdAt: 'desc' }, take: 20 }),
      this.prisma.walletTransaction.findMany({
        where: { userId: id },
        orderBy: { createdAt: 'desc' },
        take: 20,
        include: { actor: { select: { id: true, email: true } } },
      }),
      this.prisma.usageLog.aggregate({
        where: { userId: id, createdAt: { gte: since }, status: { not: 'FAILED' } },
        _sum: { amount: true, totalTokens: true },
        _count: true,
      }),
      this.prisma.usageLog.aggregate({
        where: { userId: id, status: { not: 'FAILED' } },
        _sum: { amount: true, totalTokens: true },
        _count: true,
      }),
    ]);
    return { user, apiKeys, recentUsage, walletTransactions, todayUsage, totalUsage };
  }

  @Get('users/:id/api-keys')
  userApiKeys(@Param('id') id: string) {
    return this.prisma.apiKey.findMany({
      where: { userId: id, status: { not: 'DELETED' } },
      orderBy: { createdAt: 'desc' },
      select: adminApiKeySelect,
    });
  }

  @Get('users/:id/usage-logs')
  userUsageLogs(@Param('id') id: string, @Query() query: any) {
    return this.prisma.usageLog.findMany({
      where: {
        userId: id,
        apiKeyId: query.apiKeyId || undefined,
        modelName: query.model || undefined,
        status: query.status || undefined,
        createdAt: dateRange(query.from, query.to),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(query.take ?? 100), 500),
    });
  }

  @Get('users/:id/wallet-transactions')
  userWalletTransactions(@Param('id') id: string) {
    return this.prisma.walletTransaction.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { id: true, email: true } } },
    });
  }

  @Get('users/:id/audit-logs')
  userAuditLogs(@Param('id') id: string) {
    return this.prisma.auditLog.findMany({
      where: { target: id },
      include: { actor: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Patch('users/:id/status')
  async updateUserStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const user = await this.prisma.user.update({ where: { id }, data: { status: body.status } });
    await this.audit(req.user.id, 'user.status.update', id, { status: body.status });
    return user;
  }

  @Patch('api-keys/:id/status')
  async updateApiKeyStatus(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    const apiKey = await this.prisma.apiKey.update({ where: { id }, data: { status: body.status } });
    await this.audit(req.user.id, 'api_key.status.update', id, { status: body.status, keyPreview: apiKey.keyPreview });
    return {
      id: apiKey.id,
      name: apiKey.name,
      keyPreview: apiKey.keyPreview,
      status: apiKey.status,
      userId: apiKey.userId,
    };
  }

  @Get('api-keys')
  apiKeys(@Query('userId') userId?: string) {
    return this.prisma.apiKey.findMany({
      where: { userId: userId || undefined, status: { not: 'DELETED' } },
      orderBy: { createdAt: 'desc' },
      take: 300,
      select: adminApiKeySelect,
    });
  }

  @Get('users/:id/transactions')
  userTransactions(@Param('id') id: string) {
    return this.prisma.walletTransaction.findMany({
      where: { userId: id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { actor: { select: { id: true, email: true } } },
    });
  }

  @Post('users/:id/wallet/adjust')
  async adjustWallet(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    if (!id) throw new BadRequestException('userId is required');
    let amount: Prisma.Decimal;
    try {
      amount = new Prisma.Decimal(body.amount);
    } catch {
      throw new BadRequestException('amount must be a valid number');
    }
    if (!amount.isFinite() || amount.eq(0)) throw new BadRequestException('amount must not be zero');
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id }, data: { balance: { increment: amount } } });
      const txRecord = await tx.walletTransaction.create({
        data: {
          userId: id,
          actorId: req.user.id,
          type: TransactionType.ADMIN_ADJUST,
          amount,
          balanceAfter: user.balance,
          remark: body.remark,
        },
      });
      return { user, transaction: txRecord };
    });
    await this.audit(req.user.id, 'wallet.adjust', id, { amount: body.amount, remark: body.remark });
    return result;
  }

  @Get('models')
  models() {
    return this.prisma.aiModel.findMany({ where: gptModelWhere(), orderBy: { createdAt: 'desc' } });
  }

  @Post('models')
  createModel(@Body() body: any) {
    if (!isGptModelName(body.name)) throw new BadRequestException('Only GPT models can be created');
    return this.prisma.aiModel.create({
      data: {
        name: body.name,
        displayName: body.displayName ?? body.name,
        vendor: body.vendor ?? 'OpenAI-Compatible',
        type: body.type ?? 'chat',
        contextLength: body.contextLength,
        maxOutputLength: body.maxOutputLength,
        supportsStream: body.supportsStream ?? true,
        supportsTools: body.supportsTools ?? false,
        supportsVision: body.supportsVision ?? false,
        supportsJson: body.supportsJson ?? false,
        inputPricePerM: body.inputPricePerM ?? 0,
        outputPricePerM: body.outputPricePerM ?? 0,
        inputCostPerM: body.inputCostPerM ?? 0,
        outputCostPerM: body.outputCostPerM ?? 0,
        enabled: body.enabled ?? true,
      },
    });
  }

  @Patch('models/:id')
  updateModel(@Param('id') id: string, @Body() body: any) {
    if (body.name && !isGptModelName(body.name)) throw new BadRequestException('Only GPT models can be configured');
    return this.prisma.aiModel.update({ where: { id }, data: body });
  }

  @Delete('models/:id')
  async deleteModel(@Req() req: any, @Param('id') id: string) {
    const model = await this.prisma.aiModel.update({ where: { id }, data: { enabled: false } });
    await this.audit(req.user.id, 'model.disable', id);
    return model;
  }

  @Patch('models/:id/channels')
  async bindModelChannel(@Param('id') modelId: string, @Body() body: any) {
    if (!modelId) throw new BadRequestException('modelId is required');
    if (!body.channelId) throw new BadRequestException('channelId is required');
    if (!body.upstreamModelName?.trim()) throw new BadRequestException('upstreamModelName is required');
    return this.prisma.modelChannelBinding.upsert({
      where: { modelId_channelId: { modelId, channelId: body.channelId } },
      create: {
        modelId,
        channelId: body.channelId,
        upstreamModelName: body.upstreamModelName,
        enabled: body.enabled ?? true,
      },
      update: {
        upstreamModelName: body.upstreamModelName,
        enabled: body.enabled ?? true,
      },
    });
  }

  @Get('channels')
  async channels() {
    const channels = await this.prisma.channel.findMany({ include: { upstreamKeys: { where: { status: { not: 'DELETED' } } } }, orderBy: [{ enabled: 'desc' }, { priority: 'asc' }] });
    return channels.map((channel) => ({
      ...channel,
      apiKeyCipher: previewSecret(channel.apiKeyCipher),
      upstreamKeys: channel.upstreamKeys.map(({ apiKeyCipher: _cipher, keyHash: _hash, ...key }) => key),
    }));
  }

  @Post('channels')
  createChannel(@Body() body: any) {
    if (!body.name?.trim()) throw new BadRequestException('name is required');
    if (!body.baseUrl?.trim()) throw new BadRequestException('baseUrl is required');
    if (!body.apiKey?.trim()) throw new BadRequestException('apiKey is required');
    return this.prisma.channel.create({
      data: {
        name: body.name.trim(),
        type: body.type ?? 'OPENAI_COMPATIBLE',
        baseUrl: body.baseUrl.trim(),
        apiKeyCipher: encryptSecret(body.apiKey.trim(), this.encryptionSecret()),
        enabled: body.enabled ?? true,
        priority: body.priority ?? 100,
        rpmLimit: body.rpmLimit,
        tpmLimit: body.tpmLimit,
        timeoutMs: body.timeoutMs ?? 120000,
        maxRetries: body.maxRetries ?? 0,
        supportsStream: body.supportsStream ?? true,
        remark: body.remark,
      },
    });
  }

  @Patch('channels/:id')
  updateChannel(@Param('id') id: string, @Body() body: any) {
    const data = { ...body };
    if (body.apiKey) data.apiKeyCipher = encryptSecret(body.apiKey, this.encryptionSecret());
    delete data.apiKey;
    return this.prisma.channel.update({ where: { id }, data });
  }

  @Delete('channels/:id')
  async deleteChannel(@Req() req: any, @Param('id') id: string) {
    const channel = await this.prisma.channel.update({ where: { id }, data: { enabled: false } });
    await this.audit(req.user.id, 'channel.disable', id);
    return { ...channel, apiKeyCipher: previewSecret(channel.apiKeyCipher) };
  }

  @Post('channels/:id/test')
  async testChannel(@Param('id') id: string) {
    const channel = await this.prisma.channel.findUniqueOrThrow({ where: { id } });
    const started = Date.now();
    const response = await fetch(`${channel.baseUrl.replace(/\/+$/, '')}/v1/models`, {
      headers: {
        authorization: `Bearer ${decryptSecret(channel.apiKeyCipher, this.encryptionSecret())}`,
      },
      signal: AbortSignal.timeout(15000),
    }).catch((error) => ({ ok: false, status: 0, statusText: error.message }));
    return { ok: response.ok, status: response.status, statusText: response.statusText, latencyMs: Date.now() - started };
  }

  @Get('usage-logs')
  usageLogs(@Query() query: any) {
    return this.prisma.usageLog.findMany({
      where: {
        modelName: query.model || undefined,
        status: query.status || undefined,
        userId: query.userId || undefined,
        apiKeyId: query.apiKeyId || undefined,
        upstreamKeyId: query.upstreamKeyId || undefined,
        createdAt: dateRange(query.from, query.to),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(query.take ?? 200), 1000),
    });
  }

  @Get('upstream-keys')
  upstreamKeyList(@Query('channelId') channelId?: string) {
    return this.upstreamKeys.list(channelId);
  }

  @Get('upstream-keys/health')
  async upstreamKeyHealth() {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [keys, usage] = await Promise.all([
      this.prisma.upstreamKey.findMany({
        where: { status: { not: 'DELETED' } },
        select: {
          id: true,
          name: true,
          keyPreview: true,
          status: true,
          failCount: true,
          lastError: true,
          lastFailedAt: true,
          lastUsedAt: true,
          cooldownUntil: true,
          priority: true,
          weight: true,
          dailyTokenLimit: true,
          dailyTokenUsed: true,
          dailyTokenResetAt: true,
          channel: { select: { id: true, name: true, enabled: true } },
        },
        orderBy: [{ status: 'asc' }, { updatedAt: 'desc' }],
      }),
      this.prisma.usageLog.groupBy({
        by: ['upstreamKeyId', 'status'],
        where: { upstreamKeyId: { not: null }, createdAt: { gte: since } },
        _count: true,
        _avg: { latencyMs: true },
      }),
    ]);
    return keys.map((key) => {
      const rows = usage.filter((item) => item.upstreamKeyId === key.id);
      const requests24h = rows.reduce((sum, item) => sum + item._count, 0);
      const failures24h = rows.filter((item) => item.status !== 'SUCCESS').reduce((sum, item) => sum + item._count, 0);
      const latencyRows = rows.filter((item) => item._avg.latencyMs !== null);
      const avgLatencyMs = latencyRows.length
        ? Math.round(latencyRows.reduce((sum, item) => sum + Number(item._avg.latencyMs ?? 0), 0) / latencyRows.length)
        : null;
      return {
        ...key,
        requests24h,
        failures24h,
        failureRate24h: requests24h ? Number((failures24h / requests24h).toFixed(4)) : 0,
        avgLatencyMs,
      };
    });
  }

  @Post('upstream-keys/bulk')
  async bulkUpstreamKeys(@Req() req: any, @Body() body: any) {
    const ids = Array.isArray(body.ids) ? body.ids.filter(Boolean) : [];
    const action = body.action;
    if (!ids.length) throw new BadRequestException('ids is required');
    if (!['test', 'enable', 'disable', 'reset', 'clearError', 'delete'].includes(action)) {
      throw new BadRequestException('Unsupported bulk action');
    }
    if (action === 'test') {
      const results: any[] = [];
      for (const id of ids) results.push({ id, result: await this.upstreamKeys.test(req.user.id, id) });
      await this.audit(req.user.id, 'upstream_key.bulk.test', 'upstream-keys', { ids, count: ids.length });
      return { ok: true, action, count: ids.length, results };
    }
    if (action === 'enable' || action === 'disable' || action === 'delete') {
      const results: any[] = [];
      if (action === 'delete') {
        for (const id of ids) results.push(await this.upstreamKeys.remove(req.user.id, id));
      } else {
        const status = action === 'enable' ? 'ACTIVE' : 'DISABLED';
        for (const id of ids) results.push(await this.upstreamKeys.setStatus(req.user.id, id, status));
      }
      await this.audit(req.user.id, `upstream_key.bulk.${action}`, 'upstream-keys', { ids, count: ids.length });
      return { ok: true, action, count: results.length };
    }
    if (action === 'reset') {
      const result = await this.prisma.upstreamKey.updateMany({
        where: { id: { in: ids }, status: { not: 'DELETED' } },
        data: { status: 'ACTIVE', failCount: 0, lastError: null, cooldownUntil: null },
      });
      await this.audit(req.user.id, 'upstream_key.bulk.reset', 'upstream-keys', { ids, count: result.count });
      return { ok: true, action, count: result.count };
    }
    const result = await this.prisma.upstreamKey.updateMany({
      where: { id: { in: ids }, status: { not: 'DELETED' } },
      data: { failCount: 0, lastError: null, cooldownUntil: null },
    });
    await this.audit(req.user.id, 'upstream_key.bulk.clear_error', 'upstream-keys', { ids, count: result.count });
    return { ok: true, action, count: result.count };
  }

  @Post('upstream-keys')
  createUpstreamKey(@Req() req: any, @Body() body: any) {
    return this.upstreamKeys.create(req.user.id, body);
  }

  @Patch('upstream-keys/:id')
  updateUpstreamKey(@Req() req: any, @Param('id') id: string, @Body() body: any) {
    return this.upstreamKeys.update(req.user.id, id, body);
  }

  @Post('upstream-keys/:id/test')
  testUpstreamKey(@Req() req: any, @Param('id') id: string) {
    return this.upstreamKeys.test(req.user.id, id);
  }

  @Post('upstream-keys/:id/enable')
  enableUpstreamKey(@Req() req: any, @Param('id') id: string) {
    return this.upstreamKeys.setStatus(req.user.id, id, 'ACTIVE');
  }

  @Post('upstream-keys/:id/disable')
  disableUpstreamKey(@Req() req: any, @Param('id') id: string) {
    return this.upstreamKeys.setStatus(req.user.id, id, 'DISABLED');
  }

  @Delete('upstream-keys/:id')
  deleteUpstreamKey(@Req() req: any, @Param('id') id: string) {
    return this.upstreamKeys.remove(req.user.id, id);
  }

  @Get('statistics/profit')
  async profit() {
    const totals = await this.prisma.usageLog.aggregate({ _sum: { amount: true, cost: true } });
    const income = totals._sum.amount ?? new Prisma.Decimal(0);
    const cost = totals._sum.cost ?? new Prisma.Decimal(0);
    return { income, cost, grossProfit: income.sub(cost) };
  }

  @Post('redeem-codes')
  async createRedeemCode(@Body() body: any) {
    const code = body.code ?? randomSecret('rdm-');
    const redeem = await this.prisma.redeemCode.create({
      data: {
        codeHash: sha256(code),
        codePreview: previewSecret(code),
        amount: body.amount,
        maxUses: body.maxUses ?? 1,
        expiresAt: body.expiresAt ? new Date(body.expiresAt) : null,
      },
    });
    return { ...redeem, code };
  }

  @Get('redeem-codes')
  redeemCodes() {
    return this.prisma.redeemCode.findMany({ orderBy: { createdAt: 'desc' } });
  }

  @Get('audit-logs')
  auditLogs(@Query() query: any) {
    return this.prisma.auditLog.findMany({
      where: {
        actorId: query.actorId || undefined,
        action: query.action ? { contains: query.action } : undefined,
        target: query.target || undefined,
      },
      include: { actor: { select: { id: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(query.take ?? 200), 1000),
    });
  }

  @Get('runtime-config')
  runtimeConfig() {
    return {
      enableTestRecharge: this.config.get<string>('ENABLE_TEST_RECHARGE') !== 'false',
      testRechargeMax: this.config.get<string>('TEST_RECHARGE_MAX') ?? '100000',
    };
  }

  @Get('settings')
  settings() {
    return this.prisma.systemSetting.findMany();
  }

  @Patch('settings')
  async updateSettings(@Req() req: any, @Body() body: Record<string, any>) {
    const updates = await Promise.all(
      Object.entries(body).map(([key, value]) =>
        this.prisma.systemSetting.upsert({ where: { key }, update: { value }, create: { key, value } }),
      ),
    );
    await this.audit(req.user.id, 'settings.update', 'system', { keys: Object.keys(body) });
    return updates;
  }

  @Post('test/tokenize')
  tokenize(@Body() body: any) {
    return this.billing.estimateTokens(body, body.output ?? '');
  }

  private audit(actorId: string, action: string, target?: string, metadata?: any) {
    return this.prisma.auditLog.create({ data: { actorId, action, target, metadata } });
  }

  private encryptionSecret() {
    return this.config.get<string>('SECRET_ENCRYPTION_KEY') ?? this.config.get<string>('JWT_SECRET') ?? 'dev-encryption-secret';
  }
}

function startOfToday() {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function dateRange(from?: string, to?: string) {
  if (!from && !to) return undefined;
  return {
    gte: from ? new Date(from) : undefined,
    lte: to ? new Date(to) : undefined,
  };
}

const adminApiKeySelect = {
  id: true,
  userId: true,
  projectId: true,
  project: { select: { id: true, name: true } },
  name: true,
  keyPreview: true,
  status: true,
  dailyLimit: true,
  customKeyEnabled: true,
  ipRestrictionEnabled: true,
  ipAllowList: true,
  quotaEnabled: true,
  quotaLimit: true,
  quotaUsed: true,
  rateLimitEnabled: true,
  rpmLimit: true,
  tpmLimit: true,
  expiresAt: true,
  lastUsedAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ApiKeySelect;
