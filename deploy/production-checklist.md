# 生产环境启动检查清单

- `NODE_ENV=production`
- `ENABLE_TEST_RECHARGE=false`
- `JWT_SECRET` 至少 32 位随机值
- `SECRET_ENCRYPTION_KEY` 至少 32 位随机值，且不能等于 `JWT_SECRET`
- `WEB_ORIGIN` 只填写正式前端域名
- `DEFAULT_BASE_URL` 使用正式 API 域名
- `REQUEST_BODY_LIMIT` 设置为合理大小，例如 `1mb`
- MySQL、Redis 使用持久化卷
- 执行数据库结构同步：`pnpm prisma:push` 或容器启动时运行 `prisma db push`
- 反向代理启用 HTTPS，并保留流式响应所需的 `proxy_buffering off`
- 验证健康检查：`GET /health`
