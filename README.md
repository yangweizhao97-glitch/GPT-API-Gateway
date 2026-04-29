# 多模型 API 中转站

本仓库按需求文档搭建第一版 MVP：

- `apps/api`：NestJS + Prisma 后端，提供用户 API、管理 API 和 OpenAI-Compatible 网关。
- `apps/web`：Next.js + Tailwind 前端，提供用户端和管理端基础界面。
- `docker-compose.yml`：本地 MySQL + Redis。

## 本地启动

```bash
cp .env.example .env
docker compose up -d
pnpm install
pnpm prisma:generate
pnpm prisma:migrate
pnpm dev
```

默认服务：

- Web: http://localhost:3000
- API: http://localhost:4000
- Gateway Base URL: http://localhost:4000/v1

