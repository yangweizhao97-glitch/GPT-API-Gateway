import { Body, Controller, Get, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, TransactionType } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuthGuard } from '../guards/auth.guard';
import { gptModelWhere } from '../gpt';
import { PrismaService } from '../prisma.service';
import { sha256 } from '../security';
import { sanitizeUser } from '../services/auth.service';

@Controller('api')
@UseGuards(AuthGuard)
export class UserController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  @Get('profile')
  profile(@Req() req: any) {
    return sanitizeUser(req.user);
  }

  @Patch('profile')
  async updateProfile(@Req() req: any, @Body() body: any) {
    const user = await this.prisma.user.update({
      where: { id: req.user.id },
      data: { name: body.name },
    });
    return sanitizeUser(user);
  }

  @Patch('profile/password')
  async updatePassword(@Req() req: any, @Body() body: any) {
    const passwordHash = await bcrypt.hash(body.password, 12);
    await this.prisma.user.update({ where: { id: req.user.id }, data: { passwordHash } });
    return { ok: true };
  }

  @Get('dashboard')
  async dashboard(@Req() req: any) {
    const [apiKeyCount, todayUsage, recentUsage, modelStats] = await Promise.all([
      this.prisma.apiKey.count({ where: { userId: req.user.id } }),
      this.prisma.usageLog.aggregate({
        where: { userId: req.user.id, createdAt: { gte: startOfToday() } },
        _sum: { totalTokens: true, amount: true },
        _count: true,
      }),
      this.prisma.usageLog.findMany({
        where: { userId: req.user.id },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      this.prisma.usageLog.groupBy({
        by: ['modelName'],
        where: { userId: req.user.id },
        _sum: { totalTokens: true, amount: true },
        _count: true,
        orderBy: { _count: { modelName: 'desc' } },
        take: 8,
      }),
    ]);
    return {
      balance: req.user.balance,
      apiKeyCount,
      todayRequests: todayUsage._count,
      todayTokens: todayUsage._sum.totalTokens ?? 0,
      todaySpend: todayUsage._sum.amount ?? new Prisma.Decimal(0),
      recentUsage,
      modelStats,
    };
  }

  @Get('models')
  models() {
    return this.prisma.aiModel.findMany({
      where: gptModelWhere({ enabled: true }),
      orderBy: { name: 'asc' },
      select: { name: true, displayName: true, vendor: true, contextLength: true, supportsStream: true },
    });
  }

  @Get('channel-status')
  async channelStatus() {
    const channels = await this.prisma.channel.findMany({
      where: { enabled: true },
      include: { bindings: { include: { model: true } } },
      orderBy: [{ priority: 'asc' }, { createdAt: 'desc' }],
    });
    return channels.map((channel) => ({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      status: '正常',
      priority: channel.priority,
      supportsStream: channel.supportsStream,
      models: channel.bindings.filter((binding) => binding.enabled && binding.model.enabled).map((binding) => binding.model.name),
      updatedAt: channel.updatedAt,
    }));
  }

  @Get('subscriptions')
  async subscriptions(@Req() req: any) {
    const [apiKeyCount, enabledModels, todayUsage] = await Promise.all([
      this.prisma.apiKey.count({ where: { userId: req.user.id, status: 'ACTIVE' } }),
      this.prisma.aiModel.count({ where: gptModelWhere({ enabled: true }) }),
      this.prisma.usageLog.aggregate({
        where: { userId: req.user.id, createdAt: { gte: startOfToday() } },
        _sum: { totalTokens: true, amount: true },
        _count: true,
      }),
    ]);
    return {
      planName: '余额计费',
      status: 'ACTIVE',
      balance: req.user.balance,
      apiKeyCount,
      enabledModels,
      todayRequests: todayUsage._count,
      todayTokens: todayUsage._sum.totalTokens ?? 0,
      todaySpend: todayUsage._sum.amount ?? new Prisma.Decimal(0),
      renewText: '当前版本按余额扣费，套餐订阅后续扩展。',
    };
  }

  @Get('wallet')
  wallet(@Req() req: any) {
    return { balance: req.user.balance };
  }

  @Get('wallet/transactions')
  transactions(@Req() req: any) {
    return this.prisma.walletTransaction.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  @Post('wallet/test-recharge')
  async testRecharge(@Req() req: any, @Body() body: any) {
    if (this.config.get<string>('ENABLE_TEST_RECHARGE') === 'false') {
      return { ok: false, message: 'Test recharge is disabled' };
    }
    let amount: Prisma.Decimal;
    try {
      amount = new Prisma.Decimal(body.amount ?? 0);
    } catch {
      return { ok: false, message: 'Amount must be a valid number' };
    }
    if (!amount.isFinite() || amount.lte(0)) {
      return { ok: false, message: 'Amount must be greater than 0' };
    }
    const maxAmount = new Prisma.Decimal(this.config.get<string>('TEST_RECHARGE_MAX') ?? '100000');
    if (amount.gt(maxAmount)) {
      return { ok: false, message: 'Amount is too large for test recharge' };
    }

    return this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: req.user.id },
        data: { balance: { increment: amount } },
      });
      const transaction = await tx.walletTransaction.create({
        data: {
          userId: req.user.id,
          type: TransactionType.ADMIN_ADJUST,
          amount,
          balanceAfter: user.balance,
          remark: '测试期自助充值',
        },
      });
      return { ok: true, amount, balance: user.balance, transaction };
    });
  }

  @Get('redeem/records')
  redeemRecords(@Req() req: any) {
    return this.prisma.walletTransaction.findMany({
      where: { userId: req.user.id, type: TransactionType.REDEEM },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
  }

  @Get('usage-logs')
  usageLogs(@Req() req: any, @Query() query: any) {
    return this.prisma.usageLog.findMany({
      where: {
        userId: req.user.id,
        apiKeyId: query.apiKeyId || undefined,
        modelName: query.model || undefined,
        status: query.status || undefined,
        createdAt: dateRange(query.from, query.to),
      },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(query.take ?? 100), 500),
    });
  }

  @Post('redeem')
  async redeem(@Req() req: any, @Body() body: any) {
    const codeHash = sha256(body.code);
    return this.prisma.$transaction(async (tx) => {
      const code = await tx.redeemCode.findUnique({ where: { codeHash } });
      if (!code || !code.enabled || code.usedCount >= code.maxUses || (code.expiresAt && code.expiresAt <= new Date())) {
        return { ok: false, message: 'Invalid redeem code' };
      }
      await tx.redeemCode.update({ where: { id: code.id }, data: { usedCount: { increment: 1 } } });
      const user = await tx.user.update({ where: { id: req.user.id }, data: { balance: { increment: code.amount } } });
      await tx.walletTransaction.create({
        data: {
          userId: req.user.id,
          type: TransactionType.REDEEM,
          amount: code.amount,
          balanceAfter: user.balance,
          refId: code.id,
          remark: 'Redeem code',
        },
      });
      return { ok: true, amount: code.amount, balance: user.balance };
    });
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
