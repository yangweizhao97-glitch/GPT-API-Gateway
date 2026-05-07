import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { gptModelWhere, isGptModelName } from '../gpt';
import { PrismaService } from '../prisma.service';
import { decryptSecret, encryptSecret, previewSecret, randomSecret, sha256 } from '../security';

@Injectable()
export class ApiKeyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async create(userId: string, input: any) {
    const prefix = this.config.get<string>('API_KEY_PREFIX') ?? 'sk-loucer-';
    if (input.customKeyEnabled || input.customKey) {
      throw new BadRequestException('Custom API keys are not enabled in the first version');
    }
    const projectId = await this.resolveProject(userId, input.projectId, input.projectName);
    const secret = randomSecret(prefix);
    const secretCipher = encryptSecret(secret, this.config.get<string>('JWT_SECRET') ?? 'dev-secret');
    const key = await this.prisma.apiKey.create({
      data: {
        userId,
        projectId,
        name: input.name ?? '我的 API 密钥',
        keyPrefix: prefix,
        keyHash: sha256(secret),
        keyPreview: previewSecret(secret),
        secretCipher,
        expiresAt: input.expiresAt ? new Date(input.expiresAt) : null,
        dailyLimit: input.dailyLimit ? new Prisma.Decimal(input.dailyLimit) : null,
        customKeyEnabled: false,
        ipRestrictionEnabled: Boolean(input.ipRestrictionEnabled),
        ipAllowList: normalizeIpAllowList(input.ipAllowList),
        quotaEnabled: Boolean(input.quotaEnabled),
        quotaLimit: input.quotaLimit ? new Prisma.Decimal(input.quotaLimit) : null,
        rateLimitEnabled: Boolean(input.rateLimitEnabled),
        rpmLimit: input.rpmLimit ? Number(input.rpmLimit) : null,
        tpmLimit: input.tpmLimit ? Number(input.tpmLimit) : null,
        modelAllowList: normalizeGptAllowList(input.modelAllowList),
      },
      include: { project: { select: { id: true, name: true } } },
    });
    return { ...sanitizeKey(key), secret, hasFullSecret: true };
  }

  async list(userId: string) {
    const keys = await this.prisma.apiKey.findMany({
      where: { userId, status: { not: 'DELETED' } },
      orderBy: { createdAt: 'desc' },
      select: ownerKeySelect,
    });
    return keys.map((key) => ({ ...sanitizeKey(key), hasFullSecret: Boolean(key.secretCipher), projectName: key.project?.name ?? '' }));
  }

  async update(userId: string, id: string, input: any) {
    await this.ensureOwner(userId, id);
    const projectId = input.projectId !== undefined || input.projectName ? await this.resolveProject(userId, input.projectId, input.projectName) : undefined;
    return this.prisma.apiKey.update({
      where: { id },
      data: {
        projectId,
        name: input.name,
        status: input.status,
        expiresAt: input.expiresAt === undefined ? undefined : input.expiresAt ? new Date(input.expiresAt) : null,
        dailyLimit: decimalOrNullOrUndefined(input.dailyLimit),
        ipRestrictionEnabled: input.ipRestrictionEnabled === undefined ? undefined : Boolean(input.ipRestrictionEnabled),
        ipAllowList: input.ipAllowList === undefined ? undefined : normalizeIpAllowList(input.ipAllowList),
        quotaEnabled: input.quotaEnabled === undefined ? undefined : Boolean(input.quotaEnabled),
        quotaLimit: decimalOrNullOrUndefined(input.quotaLimit),
        rateLimitEnabled: input.rateLimitEnabled === undefined ? undefined : Boolean(input.rateLimitEnabled),
        rpmLimit: input.rpmLimit === undefined ? undefined : input.rpmLimit ? Number(input.rpmLimit) : null,
        tpmLimit: input.tpmLimit === undefined ? undefined : input.tpmLimit ? Number(input.tpmLimit) : null,
        modelAllowList: input.modelAllowList === undefined ? undefined : normalizeGptAllowList(input.modelAllowList),
      },
      select: publicKeySelect,
    });
  }

  async regenerate(userId: string, id: string) {
    await this.ensureOwner(userId, id);
    const prefix = this.config.get<string>('API_KEY_PREFIX') ?? 'sk-loucer-';
    const secret = randomSecret(prefix);
    const secretCipher = encryptSecret(secret, this.config.get<string>('JWT_SECRET') ?? 'dev-secret');
    const key = await this.prisma.apiKey.update({
      where: { id },
      data: { keyHash: sha256(secret), keyPreview: previewSecret(secret), keyPrefix: prefix, secretCipher },
    });
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'api_key.regenerate', target: id },
    });
    return { ...sanitizeKey(key), secret, hasFullSecret: true };
  }

  async remove(userId: string, id: string) {
    const key = await this.ensureOwner(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.usageLog.updateMany({
        where: { apiKeyId: id },
        data: { apiKeyId: null },
      });
      await tx.apiKey.delete({ where: { id } });
    });
    await this.prisma.auditLog.create({
      data: { actorId: userId, action: 'api_key.delete', target: id, metadata: { keyPreview: key.keyPreview, name: key.name } },
    });
    return { ok: true, deletedId: id };
  }

  async getConfig(userId: string, id: string) {
    const key = await this.ensureOwner(userId, id);
    const models = await this.prisma.aiModel.findMany({ where: gptModelWhere({ enabled: true }), orderBy: { name: 'asc' } });
    const secret = key.secretCipher ? decryptSecret(key.secretCipher, this.config.get<string>('JWT_SECRET') ?? 'dev-secret') : null;
    return {
      baseUrl: this.config.get<string>('DEFAULT_BASE_URL') ?? 'http://localhost:4000/v1',
      key: sanitizeKey(key),
      secret,
      models: models.map((model) => ({
        name: model.name,
        displayName: model.displayName,
        contextLength: model.contextLength,
      })),
    };
  }

  listProjects(userId: string) {
    return this.prisma.apiKeyProject.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, name: true, description: true, createdAt: true, updatedAt: true, _count: { select: { apiKeys: true } } },
    });
  }

  createProject(userId: string, input: any) {
    if (!input.name?.trim()) throw new BadRequestException('Project name is required');
    return this.prisma.apiKeyProject.create({
      data: { userId, name: input.name.trim(), description: input.description },
      select: { id: true, name: true, description: true, createdAt: true, updatedAt: true },
    });
  }

  async updateProject(userId: string, id: string, input: any) {
    await this.ensureProjectOwner(userId, id);
    return this.prisma.apiKeyProject.update({
      where: { id },
      data: { name: input.name?.trim(), description: input.description },
      select: { id: true, name: true, description: true, createdAt: true, updatedAt: true },
    });
  }

  async removeProject(userId: string, id: string) {
    await this.ensureProjectOwner(userId, id);
    await this.prisma.apiKey.updateMany({ where: { userId, projectId: id }, data: { projectId: null } });
    await this.prisma.apiKeyProject.delete({ where: { id } });
    return { ok: true };
  }

  async convertCcswitch(userId: string, id: string, config: any) {
    const key = await this.ensureOwner(userId, id);
    if (!key.secretCipher) {
      throw new BadRequestException('完整 API Key 不可用，请先重新生成后再导出 CCS 配置');
    }
    const secret = decryptSecret(key.secretCipher, this.config.get<string>('JWT_SECRET') ?? 'dev-secret');
    const parsed = typeof config === 'string' ? JSON.parse(config) : config;
    const baseUrl = this.config.get<string>('DEFAULT_BASE_URL') ?? 'http://127.0.0.1:4000/v1';
    const converted = JSON.parse(JSON.stringify(parsed ?? {}));
    const rewriteProvider = (provider: any) => {
      if (!provider || typeof provider !== 'object') return provider;
      provider.base_url = baseUrl;
      provider.baseURL = baseUrl;
      provider.api_key = secret;
      provider.apiKey = secret;
      return provider;
    };

    if (Array.isArray(converted.providers)) converted.providers = converted.providers.map(rewriteProvider);
    else if (converted.providers && typeof converted.providers === 'object') {
      for (const providerKey of Object.keys(converted.providers)) rewriteProvider(converted.providers[providerKey]);
    } else rewriteProvider(converted);

    return {
      baseUrl,
      keyPreview: key.keyPreview,
      config: converted,
      note: '已使用加密保存的完整 API Key 生成配置。',
    };
  }

  private async ensureOwner(userId: string, id: string) {
    const key = await this.prisma.apiKey.findFirst({ where: { id, userId, status: { not: 'DELETED' } }, select: ownerKeySelect });
    if (!key) throw new NotFoundException('API key not found');
    return key;
  }

  private async ensureProjectOwner(userId: string, id: string) {
    const project = await this.prisma.apiKeyProject.findFirst({ where: { id, userId } });
    if (!project) throw new NotFoundException('API key project not found');
    return project;
  }

  private async resolveProject(userId: string, projectId?: string, projectName?: string) {
    if (projectId) {
      await this.ensureProjectOwner(userId, projectId);
      return projectId;
    }
    const name = projectName?.trim();
    if (!name) return null;
    const project = await this.prisma.apiKeyProject.upsert({
      where: { userId_name: { userId, name } },
      update: {},
      create: { userId, name },
    });
    return project.id;
  }
}

function sanitizeKey<T extends { secretCipher?: string | null }>(key: T) {
  const { secretCipher: _secretCipher, ...publicKey } = key;
  return publicKey;
}

const publicKeySelect = {
  id: true,
  projectId: true,
  name: true,
  keyPreview: true,
  status: true,
  expiresAt: true,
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
  lastUsedAt: true,
  modelAllowList: true,
  createdAt: true,
  updatedAt: true,
  project: { select: { id: true, name: true } },
} satisfies Prisma.ApiKeySelect;

const ownerKeySelect = {
  ...publicKeySelect,
  secretCipher: true,
} satisfies Prisma.ApiKeySelect;

function normalizeGptAllowList(value: any) {
  if (value === undefined || value === null || value === '') return Prisma.JsonNull;
  if (!Array.isArray(value)) throw new BadRequestException('modelAllowList must be an array');
  const names = value.map(String).map((name) => name.trim()).filter(Boolean);
  const invalid = names.filter((name) => !isGptModelName(name));
  if (invalid.length) throw new BadRequestException('Only GPT models can be assigned to API keys');
  return names.length ? names : Prisma.JsonNull;
}

function normalizeIpAllowList(value: any) {
  if (value === undefined || value === null || value === '') return Prisma.JsonNull;
  if (typeof value === 'string') {
    const items = value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
    return items.length ? items : Prisma.JsonNull;
  }
  if (Array.isArray(value)) {
    const items = value.map(String).map((item) => item.trim()).filter(Boolean);
    return items.length ? items : Prisma.JsonNull;
  }
  throw new BadRequestException('ipAllowList must be an array or string');
}

function decimalOrNullOrUndefined(value: any) {
  if (value === undefined) return undefined;
  if (value === null || value === '') return null;
  return new Prisma.Decimal(value);
}
