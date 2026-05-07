# GPT API Gateway

GPT API Gateway 是一个面向 OpenAI-compatible 客户端的多用户 API 中转站。用户可以在平台内生成自己的中转站 API Key，并把它配置到 Codex、IDE 插件、OpenAI SDK、CCSwitch 或其他兼容客户端中使用；管理员在后台统一管理上游 Key 池、用户余额、模型价格、调用日志和运营状态。

本项目当前聚焦 GPT / OpenAI-compatible API 网关场景，适合在个人、团队或局域网环境中搭建统一的模型调用入口。

## 核心能力

- OpenAI-compatible 网关接口
  - `GET /v1/models`
  - `POST /v1/chat/completions`
  - `POST /v1/responses`
- 用户 API Key 管理
  - 创建、禁用、删除、重新生成
  - 项目 / 分组管理
  - Key 使用详情、日期筛选、Token 趋势
  - 一键生成 Codex / OpenCode / CCSwitch 配置
- 余额与计费
  - 请求前按模型、输入和最大输出上限做余额预授权
  - 成功请求优先按上游 `usage` 精准扣费
  - 失败请求自动释放预授权
  - 用户余额流水记录
- 上游 Key 池
  - 多个 OpenAI / OpenAI-compatible 上游 Key 统一管理
  - 上游 Key 加密保存
  - 按 `priority` 和 `weight` 调度可用 Key
  - 额度不足、限速、网络错误时自动 fallback
  - 失败 Key 自动进入 `EXHAUSTED`、`ERROR` 或 `COOLDOWN` 状态
  - 流式响应已输出内容后禁止重试，避免客户端收到重复内容
- 管理后台
  - 用户管理和用户详情
  - 管理员充值 / 扣款
  - 模型、渠道、上游 Key 池管理
  - 上游健康监控
  - 批量测试、启用、禁用、重置、清错、删除上游 Key
  - 使用日志、审计日志、运营看板
- 安全控制
  - Redis 负责 API Key 的 RPM / TPM 窗口限流
  - `JWT_SECRET` 和 `SECRET_ENCRYPTION_KEY` 分离
  - `/health` 健康检查
  - 请求体大小限制
  - 生产环境启动配置检查
  - OpenAI 官方 Key 不暴露给前端
  - 所有 Key 默认只展示脱敏值
  - 关键管理员操作写入 `AuditLog`
  - `.env` 不提交到仓库

## 技术栈

- 后端：NestJS、Prisma、MySQL、Redis
- 前端：Next.js、React、Tailwind CSS、Lucide Icons
- 包管理：pnpm workspace
- 部署：Docker Compose、Nginx 反向代理示例

## 项目结构

```text
apps/api                 NestJS 后端、Prisma、网关接口
apps/web                 Next.js 前端，包含用户端和管理员端
deploy/                  Nginx 示例和生产检查清单
tools/                   辅助脚本
README.md                GitHub 首页说明
项目启动方式.md          本地启动和接口测试说明
```

## 本地启动

安装依赖：

```powershell
pnpm install
```

准备环境变量：

```powershell
Copy-Item .env.example .env
```

确保 MySQL 和 Redis 可用，然后同步数据库结构：

```powershell
pnpm prisma:push
```

启动后端：

```powershell
pnpm api:dev
```

启动前端：

```powershell
pnpm web:dev
```

常用地址：

```text
前端：http://127.0.0.1:3000
后端：http://127.0.0.1:4000
OpenAI 兼容 Base URL：http://127.0.0.1:4000/v1
健康检查：http://127.0.0.1:4000/health
```

更完整的启动和测试命令见：

```text
项目启动方式.md
```

## 局域网使用

如果要给局域网内其他电脑使用，需要把 `.env` 中的地址改成服务器局域网 IP，例如：

```text
DEFAULT_BASE_URL="http://192.168.10.118:4000/v1"
WEB_ORIGIN="http://192.168.10.118:3000"
NEXT_PUBLIC_API_BASE_URL="http://192.168.10.118:4000"
```

局域网客户端配置：

```text
Base URL: http://192.168.10.118:4000/v1
API Key: 用户在平台生成的完整 sk-loucer-... 中转站 Key
Model: gpt-5.5
```

注意：客户端应使用平台生成的中转站 API Key，不要使用 `.env` 中的上游 OpenAI Key，也不要使用页面上的脱敏预览 Key。

## Docker 部署

复制生产环境示例并填入强密钥、域名和数据库密码：

```powershell
Copy-Item .env.production.example .env.production
docker compose --env-file .env.production up -d --build
```

服务默认暴露：

```text
Web: http://127.0.0.1:3000
API: http://127.0.0.1:4000
Health: http://127.0.0.1:4000/health
```

Nginx 和生产检查清单见：

```text
deploy/nginx.example.conf
deploy/production-checklist.md
```

## 接口测试

健康检查：

```powershell
Invoke-RestMethod "http://127.0.0.1:4000/health"
```

模型列表：

```powershell
$base = "http://127.0.0.1:4000/v1"
$key = "用户在平台生成的完整中转站 Key"

Invoke-RestMethod "$base/models" `
  -Headers @{ Authorization = "Bearer $key" }
```

对话请求：

```powershell
$base = "http://127.0.0.1:4000/v1"
$key = "用户在平台生成的完整中转站 Key"

$body = @{
  model = "gpt-5.5"
  messages = @(
    @{ role = "user"; content = "你好，用中文回复一句话。" }
  )
  max_tokens = 100
} | ConvertTo-Json -Depth 10

Invoke-RestMethod "$base/chat/completions" `
  -Method Post `
  -Headers @{ Authorization = "Bearer $key" } `
  -ContentType "application/json; charset=utf-8" `
  -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
```

## 管理员说明

第一个注册用户会自动成为管理员。管理员登录后进入独立管理后台，可管理用户、余额、模型、渠道、上游 Key 池、日志和运营看板。

## 注意事项

- 不要提交 `.env`、真实 OpenAI Key、用户中转站 Key。
- 当前实现的是 GPT / OpenAI-compatible API Key 池，不是 ChatGPT OAuth 网页账号池。
- `/` 和 `/v1` 直接访问返回 404 是正常的，实际测试应访问 `/health`、`/v1/models`、`/v1/chat/completions` 或 `/v1/responses`。
- 测试阶段可以使用后台或测试充值功能给用户加余额；正式使用前应关闭测试自助充值。
- 生产环境必须设置强 `JWT_SECRET` 和 `SECRET_ENCRYPTION_KEY`，并确保两者不同。

## 当前状态

核心 GPT API 中转、Redis 限流、余额预授权、usage 计费、上游 Key 状态管理、加权调度、fallback、管理员后台、健康监控、CCSwitch / Codex 配置生成和批量维护能力已实现。当前阶段聚焦 OpenAI 单供应商稳定运营。
