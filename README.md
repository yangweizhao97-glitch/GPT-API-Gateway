# GPT API Gateway

一个面向 GPT / OpenAI-compatible 客户端的 API 中转站。用户在平台生成自己的中转站 API Key，并将它配置到 IDE、Codex、OpenAI SDK 或其他兼容客户端中使用；后台负责管理上游 OpenAI API Key 池、用户余额、调用日志和管理员运营。

## 核心能力

- OpenAI-compatible API 网关
  - `GET /v1/models`
  - `POST /v1/chat/completions`
  - `POST /v1/responses`
- 用户 API Key 管理
  - 创建、禁用、删除、重新生成
  - 项目 / 分组筛选
  - Key 使用详情、日期筛选、Token 趋势
- 用户余额和计费
  - 用户余额不足时拒绝请求
  - 成功请求按 token 扣费
  - 余额流水记录
- 上游 Key 池
  - 多个 OpenAI API Key 统一管理
  - 上游 Key 加密保存
  - 自动选择最久未使用的可用 Key
  - 额度不足、限速、网络错误时自动 fallback
  - 流式响应已输出内容后禁止重试，避免重复内容
- 管理后台
  - 独立管理员界面
  - 用户管理和用户详情
  - 管理员充值 / 扣款
  - 上游 Key 池管理
  - 上游健康监控
  - 批量测试、启用、禁用、重置、清错、删除上游 Key
  - 使用日志、审计日志、运营看板
- 安全控制
  - OpenAI 官方 Key 不暴露给前端
  - 所有 Key 只展示脱敏值
  - 关键管理员操作写入 `AuditLog`
  - `.env` 只用于后端敏感配置，不提交到仓库

## 技术栈

- 后端：NestJS、Prisma、MySQL
- 前端：Next.js、Tailwind CSS、Lucide Icons
- 网关：OpenAI-compatible HTTP API

## 项目结构

```text
apps/api     NestJS 后端、Prisma、网关接口
apps/web     Next.js 前端，包含用户端和管理员端
README.md    项目介绍
项目启动方式.md  本地启动和测试说明
```

## 本地启动

后端：

```powershell
cd C:\Users\Administrator\Desktop\m
pnpm api:dev
```

前端：

```powershell
cd C:\Users\Administrator\Desktop\m
pnpm --dir apps/web exec next dev -p 3000 -H 0.0.0.0
```

常用地址：

```text
前端：http://127.0.0.1:3000
后端：http://127.0.0.1:4000
OpenAI 兼容 Base URL：http://127.0.0.1:4000/v1
```

更完整的启动和测试命令见：

```text
项目启动方式.md
```

## 客户端配置示例

```text
Base URL: http://127.0.0.1:4000/v1
API Key: 用户在平台生成的中转站 Key
Model: gpt-4o-mini 或 gpt-4o
```

## 管理员说明

第一个注册用户会自动成为管理员。管理员登录后进入独立管理后台，可管理用户、余额、上游 Key 池、日志和运营看板。

## 注意事项

- 不要提交 `.env`、真实 OpenAI Key、用户中转站 Key。
- 当前实现的是 OpenAI API Key 池，不是 ChatGPT OAuth 网页账号池。
- `/` 和 `/v1` 直接访问返回 404 是正常的，实际测试应访问 `/v1/models` 或 `/v1/chat/completions`。
- 测试阶段可以使用后台或测试充值功能给用户加余额；正式使用前应关闭测试自助充值。

## 当前状态

核心 GPT API 中转、用户 Key、余额扣费、上游 Key 池、fallback、管理员后台、健康监控和批量维护已实现。后续可继续扩展支付订阅、复杂报表、更多模型供应商和官方余额读取等能力。
