import { Injectable } from '@nestjs/common';
import { Prisma, TokenSource, TransactionType, UsageStatus } from '@prisma/client';
import { PrismaService } from '../prisma.service';

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  estimateTokens(payload: any, outputText = '') {
    const inputText = JSON.stringify(payload?.messages ?? payload?.input ?? payload ?? '');
    const inputTokens = Math.max(1, Math.ceil(inputText.length / 4));
    const outputTokens = Math.max(0, Math.ceil(outputText.length / 4));
    return { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens };
  }

  async recordUsage(input: {
    userId: string;
    apiKeyId?: string;
    apiKeyName?: string;
    modelId?: string;
    modelName: string;
    channelId?: string;
    upstreamKeyId?: string;
    upstreamKeyName?: string;
    retryCount?: number;
    fallbackReason?: string;
    streamStarted?: boolean;
    streamInterrupted?: boolean;
    requestType?: string;
    usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
    estimated?: { inputTokens: number; outputTokens: number; totalTokens: number };
    tokenSource: TokenSource;
    latencyMs?: number;
    status: UsageStatus;
    statusCode?: number;
    errorMessage?: string;
    userAgent?: string;
    clientIp?: string;
  }) {
    const model = input.modelId
      ? await this.prisma.aiModel.findUnique({ where: { id: input.modelId } })
      : await this.prisma.aiModel.findUnique({ where: { name: input.modelName } });

    const inputTokens = input.usage?.prompt_tokens ?? input.estimated?.inputTokens ?? 0;
    const outputTokens = input.usage?.completion_tokens ?? input.estimated?.outputTokens ?? 0;
    const totalTokens = input.usage?.total_tokens ?? input.estimated?.totalTokens ?? inputTokens + outputTokens;
    const amount = model
      ? new Prisma.Decimal(inputTokens)
          .mul(model.inputPricePerM)
          .div(1_000_000)
          .add(new Prisma.Decimal(outputTokens).mul(model.outputPricePerM).div(1_000_000))
      : new Prisma.Decimal(0);
    const cost = model
      ? new Prisma.Decimal(inputTokens)
          .mul(model.inputCostPerM)
          .div(1_000_000)
          .add(new Prisma.Decimal(outputTokens).mul(model.outputCostPerM).div(1_000_000))
      : new Prisma.Decimal(0);

    return this.prisma.$transaction(async (tx) => {
      const usageLog = await tx.usageLog.create({
        data: {
          userId: input.userId,
          apiKeyId: input.apiKeyId,
          apiKeyName: input.apiKeyName,
          modelId: model?.id,
          modelName: input.modelName,
          channelId: input.channelId,
          upstreamKeyId: input.upstreamKeyId,
          upstreamKeyName: input.upstreamKeyName,
          retryCount: input.retryCount ?? 0,
          fallbackReason: input.fallbackReason,
          streamStarted: input.streamStarted ?? false,
          streamInterrupted: input.streamInterrupted ?? false,
          requestType: input.requestType ?? 'chat.completions',
          inputTokens,
          outputTokens,
          totalTokens,
          tokenSource: input.tokenSource,
          amount,
          cost,
          latencyMs: input.latencyMs,
          status: input.status,
          statusCode: input.statusCode,
          errorMessage: input.errorMessage,
          userAgent: input.userAgent,
          clientIp: input.clientIp,
        },
      });

      if (input.status !== UsageStatus.FAILED && input.apiKeyId) {
        await tx.apiKey.update({
          where: { id: input.apiKeyId },
          data: {
            lastUsedAt: new Date(),
            quotaUsed: amount.gt(0) ? { increment: amount } : undefined,
          },
        });
      }

      if (input.status !== UsageStatus.FAILED && amount.gt(0)) {
        const updatedCount = await tx.user.updateMany({
          where: { id: input.userId, balance: { gte: amount } },
          data: { balance: { decrement: amount } },
        });
        if (updatedCount.count === 0) return usageLog;
        const updated = await tx.user.findUniqueOrThrow({ where: { id: input.userId } });
        await tx.walletTransaction.create({
          data: {
            userId: input.userId,
            type: TransactionType.API_USAGE,
            amount: amount.neg(),
            balanceAfter: updated.balance,
            refId: usageLog.id,
            remark: `${input.modelName} ${totalTokens} tokens`,
          },
        });
      }
      return usageLog;
    });
  }
}
