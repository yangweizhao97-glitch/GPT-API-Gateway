# ChatGPT 上游 Key 池核心需求

日期：2026-04-29

## 目标

当前中转站面向 ChatGPT/OpenAI 模型。用户只使用平台生成的中转站 Key，后台可以配置多个 OpenAI 官方 Key。当某个上游 Key 额度用完、限速或异常时，系统自动切换到其他可用上游 Key。用户侧 Base URL、API Key 和模型名保持不变。

## 用户侧范围

- 用户只看到自己的中转站 Key，例如 `sk-loucer-...`。
- 用户只需要配置：
  - Base URL：`http://你的地址:4000/v1`
  - API Key：用户自己的中转站 Key
  - Model：`gpt-4o-mini` 或 `gpt-4o`
- 用户余额 `<= 0` 时，直接拒绝请求。
- 用户前端不暴露 OpenAI 官方 Key、账号池、渠道细节。
- 上游 Key 自动切换不影响用户侧配置。

## 客户端配置分组

用户生成中转站 Key 后，前端需要把配置分成两部分展示，避免用户混淆不同客户端的字段和接口差异。

### Codex CLI 客户端配置

面向命令行 Codex / OpenAI-compatible CLI。

展示字段：

```text
Base URL: http://你的地址:4000/v1
API Key: 用户生成的中转站 Key
Model: gpt-4o-mini 或 gpt-4o
```

要求：

- 提供可复制的 `base_url`。
- 提供可复制的 `api_key`。
- 提供推荐模型。
- 如果 Codex CLI 调用 `POST /v1/responses`，中转站必须兼容 `/v1/responses`。
- 如果 Codex CLI 调用 `POST /v1/chat/completions`，中转站必须兼容 `/v1/chat/completions`。

### IDE 内 Codex 插件配置

面向 IDE 中的 Codex / OpenAI-compatible 插件。

展示字段：

```text
Base URL / API Base: http://你的地址:4000/v1
API Key / Token: 用户生成的中转站 Key
Model: gpt-4o-mini 或 gpt-4o
```

要求：

- 只展示用户自己的中转站 Key。
- 不展示 OpenAI 官方 Key。
- 不展示上游 Key 池。
- 前端说明不同 IDE 字段名可能不同，但值相同。
- IDE 插件如果只支持 Chat Completions，则使用 `/v1/chat/completions`。
- IDE 插件如果使用 Responses API，则使用 `/v1/responses`。

## 管理端新增功能

新增“上游 Key 池”管理能力：

- 添加 OpenAI Key。
- 编辑 Key 名称。
- 启用 / 禁用 Key。
- 软删除 Key。
- 测试 Key 是否可用。
- 展示 Key 脱敏预览。
- 展示最近错误。
- 展示最后使用时间。
- 展示当前状态：
  - `ACTIVE`
  - `DISABLED`
  - `EXHAUSTED`
  - `ERROR`
  - `COOLDOWN`

## 数据库需求

新增 `UpstreamKey` 表：

```text
id
channelId
name
keyHash
keyPreview
apiKeyCipher
status
priority
weight
failCount
lastError
lastUsedAt
cooldownUntil
createdAt
updatedAt
```

`UsageLog` 增加字段：

```text
upstreamKeyId
upstreamKeyName
retryCount
fallbackReason
streamStarted
streamInterrupted
```

后续可选字段：

```text
dailyLimit
monthlyLimit
todaySpend
monthSpend
```

第一版先不做精确官方余额读取，只做状态、错误和自动切换。

## 请求路由

当前链路：

```text
用户 Key -> 模型 -> 渠道 -> 单个 OpenAI Key
```

目标链路：

```text
用户 Key -> 检查用户余额 -> 模型 -> 渠道 -> 上游 Key 池 -> OpenAI
```

第一版选择规则：

1. 只选择 `ACTIVE` 状态的上游 Key。
2. 跳过 `cooldownUntil > now` 的 Key。
3. 按 `priority` 从小到大选择。
4. 同优先级使用轮询。
5. 每次请求最多尝试 3 个上游 Key。
6. 成功后记录 `lastUsedAt` 和使用日志。
7. 失败后根据错误类型决定是否切换下一个 Key。

## 自动切换规则

遇到以下情况切换到下一个 OpenAI Key：

- HTTP `429`
- `rate_limit_exceeded`
- `insufficient_quota`
- `billing_hard_limit_reached`
- `quota_exceeded`
- 网络超时
- 连接失败
- 上游 `5xx`

切换前提：

- 非流式请求可以在未向用户返回最终响应前切换。
- 流式请求只能在还没有向用户输出任何 chunk 前切换。
- 如果已经向用户输出过任何 chunk，禁止切换上游 Key。

状态处理：

- `insufficient_quota` / `billing_hard_limit_reached`：标记为 `EXHAUSTED`。
- `401` / `403`：标记为 `ERROR`。
- `429`：进入短暂冷却，例如 60 秒。
- 网络错误 / `5xx`：`failCount + 1`，超过阈值后进入冷却。

## 流式响应 fallback 规则

参考 CliGate 的处理思路：流式响应一旦已经提交给客户端，就不再重试其他账号，只记录错误并结束响应。结合当前项目的实现，不能只依赖 `res.headersSent` 判断，因为服务端可能已经发送了 SSE headers，但还没有真正给用户输出模型内容。

本项目第一版使用明确标记：

```text
hasSentChunkToClient = false
```

处理规则：

1. 请求 `stream !== true`：按普通非流式 fallback 处理。
2. 请求 `stream === true`，但上游在第一个 chunk 之前失败：允许切换下一个 `ACTIVE` 上游 Key 并重试。
3. 请求 `stream === true`，只要执行过一次 `res.write(chunk)`：立即设置 `hasSentChunkToClient = true`。
4. `hasSentChunkToClient === true` 后，上游中途断开、超时或报错：禁止再切换 Key。
5. 中途失败时直接结束本次响应，记录 `stream_interrupted`，避免用户收到重复内容或混乱内容。

当前代码落点：

```text
apps/api/src/controllers/gateway.controller.ts
```

流式循环中需要在写出 chunk 后立即标记：

```text
for await (const chunk of upstream.body) {
  hasSentChunkToClient = true
  res.write(chunk)
}
```

失败日志要求：

- 已输出 chunk 后失败：`UsageStatus.PARTIAL`。
- `fallbackReason = stream_interrupted`。
- `streamStarted = true`。
- `streamInterrupted = true`。
- `tokenSource = ESTIMATED`。
- 保存本次实际使用的 `upstreamKeyId` / `upstreamKeyName`。
- 第一版按已捕获内容估算 token；如果无法可靠估算，记录日志但不做额外重试。

重要限制：

- 不允许 Key A 输出一半后，再用 Key B 从头请求同一条消息。
- 不允许把 Key B 的新响应拼接到 Key A 的旧响应后面。
- 不允许对已开始输出的 stream 重放请求体。

## 计费规则

用户扣费逻辑保持不变：

```text
用户余额 - 模型 token 费用
```

要求：

- 用户余额不足时，不尝试任何上游 Key。
- 上游 Key 轮换不影响用户余额逻辑。
- 用户只为成功请求扣费。
- 失败请求只记录日志，不扣用户余额。
- 使用记录需要保存实际使用的上游 Key 脱敏名称或 ID。

## 后台统计

第一版展示：

- 每个上游 Key 今日请求数。
- 今日成功数。
- 今日失败数。
- 最近错误。
- 最后使用时间。
- 当前状态。
- 手动重置状态。

暂不做复杂图表。

## 管理员后台同步需求

参考 CliGate 的 Dashboard、Account Management、Usage & Costs、API Key Pool 思路，结合当前项目已有接口，管理员后台需要和上游 Key 池、用户余额、调用日志同步推进。

### P0 必须同步

1. 用户管理
   - 用户列表显示：邮箱、角色、状态、余额、注册时间、最近请求时间。
   - 支持搜索用户。
   - 支持启用 / 禁用用户。
   - 点击用户进入详情页。

2. 用户余额管理
   - 管理员可给指定用户加余额。
   - 管理员可扣减余额，用于人工修正。
   - 每次充值 / 扣款必须写入 `WalletTransaction`。
   - 每次充值 / 扣款必须写入 `AuditLog`，记录管理员 ID、目标用户 ID、金额和备注。
   - 余额流水显示：操作者、金额、备注、操作后余额、时间。
   - 大额充值需要二次确认，避免误操作。

3. 用户详情页
   - 显示当前余额。
   - 显示该用户的中转站 API Key 列表。
   - 显示最近调用记录。
   - 显示最近余额流水。
   - 显示今日消费、累计消费、累计请求数。
   - 支持在用户详情页直接充值 / 扣款。

4. 上游 Key 池管理
   - 添加 OpenAI Key。
   - 启用 / 禁用 Key。
   - 测试 Key 是否可用。
   - 显示脱敏 Key。
   - 显示状态、优先级、最后使用时间、最近错误。
   - 后台不返回、不展示完整 OpenAI Key。
   - 添加、启用、禁用、软删除、测试 Key 必须写入 `AuditLog`。

5. 使用日志
   - 显示用户、模型、输入 token、输出 token、扣费金额、使用的上游 Key、状态、错误原因。
   - 支持按用户、模型、状态筛选。
   - 流式中断需要显示 `stream_interrupted` / `PARTIAL`。
   - 日志中只显示上游 Key 名称或脱敏标识。

6. 管理员操作审计
   - 管理员充值必须写 `AuditLog`。
   - 管理员扣款必须写 `AuditLog`。
   - 管理员禁用用户必须写 `AuditLog`。
   - 管理员禁用中转站 API Key 必须写 `AuditLog`。
   - 管理员禁用 / 删除上游 OpenAI Key 必须写 `AuditLog`。
   - 审计记录至少包含：操作者、动作、目标对象、关键参数、时间。

### P1 第一版建议做

1. 管理员首页 Dashboard
   - 用户数。
   - 中转站 API Key 数。
   - 今日请求数。
   - 今日收入。
   - 今日成本。
   - 今日利润。
   - 上游 Key 可用数量 / 异常数量。
   - 最近错误请求。

2. 用户 API Key 管理
   - 管理员可查看某个用户生成了哪些中转站 Key。
   - 可禁用用户的某个中转站 Key。
   - 显示 Key 脱敏值、创建时间、状态、最近使用时间。
   - 不允许管理员查看完整用户 Key。

3. 兑换码管理
   - 生成兑换码。
   - 设置金额、最大使用次数、过期时间。
   - 查看已使用次数。
   - 禁用兑换码。
   - 测试期用户自助充值后续需要关闭，或改成仅管理员配置开关。

4. 模型价格管理
   - 只保留 GPT 模型。
   - 管理员可设置输入价格 / 输出价格。
   - 当前先按 OpenAI GPT token 价格。
   - 修改价格只影响新请求，不回改历史账单。

### P2 后续增强

1. 统计报表
   - 按用户统计消费。
   - 按模型统计消费。
   - 按上游 Key 统计请求数、失败数、成本。
   - 支持日 / 月维度统计。

2. 风控限制
   - 用户每日消费上限。
   - 用户每日请求上限。
   - 单个中转站 API Key 每日额度。
   - 余额低于阈值提醒。

3. 操作审计增强
   - 后台可查看最近管理员操作记录。
   - 支持按操作者、动作、目标用户、时间筛选。
   - 支持导出审计记录。

### 参考站点 UI 与运营体验增强

以下内容参考 `subapi.loucer.cn`、CliGate 以及常见中转站后台的交互方式。第一阶段只作为 UI、筛选、展示和批量操作体验增强，不改变当前核心业务逻辑，不改变用户余额、上游 Key 调度、计费、日志写入规则。

#### 用户端增强

1. Key 分组 / 项目管理
   - 当前项目已有 `project` 字段。
   - 用户创建 Key 时继续保留“名称 + 项目 / 分组”。
   - Key 列表增加项目 / 分组筛选。
   - Key 列表显示分组标识，例如 `GroupBadge`。
   - 不做强制绑定上游 Key；用户 Key 仍然走全局上游 Key 池调度。

2. Key 页面表格能力
   - 支持搜索 Key 名称、分组、脱敏 Key、状态。
   - 支持分页。
   - 支持持久化每页数量。
   - 支持空状态展示。
   - 后续可增加批量操作入口，但批量操作必须先做二次确认。

3. Key 使用详情页
   - 用户点击某个 Key 后进入详情页或详情抽屉。
   - 显示该 Key 的最近请求、消费、token 使用量。
   - 支持日期范围筛选。
   - 支持 token 使用趋势图。
   - 只展示用户自己的 Key 和用量，不展示上游 Key 池真实信息。

#### 管理员端增强

1. 渠道 / 上游 Key 健康监控
   - 加到管理员管理后台，不放到普通用户界面。
   - 监控对象包括渠道、上游 Key 池。
   - 展示健康状态、最近测试时间、延迟、失败率、最近错误。
   - 上游 Key 只展示脱敏值。
   - 可作为“管理后台原理 / 管理端需求”的一部分。

2. 上游 Key 池批量操作
   - 管理员可批量选择上游 Key。
   - 支持批量测试。
   - 支持批量启用。
   - 支持批量禁用。
   - 支持批量重置失效状态。
   - 支持批量清除最近错误。
   - 支持批量软删除。
   - 所有批量操作必须二次确认。
   - 所有批量操作必须写入 `AuditLog`。
   - 适用场景：上游账号充值后，管理员可以批量把 `EXHAUSTED` / `ERROR` 状态恢复为可用状态。

3. 运营看板
   - 放在管理员后台首页或单独“运营看板”菜单。
   - 展示请求量。
   - 展示失败率。
   - 展示可用 Key 数。
   - 展示冷却 Key 数。
   - 展示今日消耗。
   - 展示用户充值。
   - 展示最近错误请求。
   - 第一版只做统计展示，不改变计费和调度逻辑。

4. 管理端与用户端边界
   - 用户端只看自己的 API Key、分组、余额、使用记录。
   - 用户端不能看到上游 Key 池、渠道真实 Key、失败账号、账号池状态。
   - 管理员端可以看到用户、用户 Key、上游 Key 池、渠道、日志、审计、运营统计。
   - 管理员端所有 Key 只显示脱敏值，不返回完整 Key。

#### 优先级建议

1. 先做表格体验：搜索、分页、空状态、每页数量持久化。
2. 再做用户 Key 分组筛选和详情页。
3. 再做管理员上游 Key 健康监控。
4. 再做管理员批量操作。
5. 最后做运营看板趋势图。

### 当前项目已有基础

当前项目已经具备部分基础能力：

- `/api/admin/users`：可返回用户列表和余额。
- `/api/admin/users/:id/wallet/adjust`：管理员可调整用户余额。
- `/api/admin/usage-logs`：已有调用日志基础查询。
- `/api/admin/dashboard`：已有基础统计。
- `/api/admin/redeem-codes`：已有兑换码创建和列表。
- 前端管理后台已有简单用户列表和“用户加余额”表单。
- 当前后端已有部分 `AuditLog`：用户状态变更、管理员调余额、禁用渠道等已记录。

需要升级的重点：

- 把临时表单升级为用户详情页。
- 余额调整同时支持充值和扣款，并增加确认。
- 余额流水增加操作者信息。
- 管理员禁用用户、禁用中转站 API Key、禁用上游 Key 必须统一写入 `AuditLog`。
- 使用日志补充上游 Key 池字段。
- Dashboard 增加上游 Key 健康状态。
- 管理端所有 Key 均只显示脱敏值。

## 安全要求

- OpenAI Key 加密保存。
- 前端只展示脱敏值。
- API 返回绝不包含完整上游 Key。
- 创建上游 Key 后也不回显完整 OpenAI Key。
- `.env` 仅作为初始导入或兜底，不作为长期 Key 池管理方式。

## 初始化兼容

当前根目录 `.env` 中的：

```env
OPENAI_API_KEY=...
```

可以作为初始化数据导入到 `UpstreamKey` 表。

后续管理后台添加更多 Key 后，系统不再依赖 `.env` 中的单个 OpenAI Key。

## 核心验收标准

第一版完成后，必须满足以下验收标准。验收重点是：用户生成的中转站 Key 可以直接放到 IDE / Codex 类客户端中使用；上游账号池可以在某个 OpenAI Key 不可用时自动切换；用户侧配置不需要跟着变化。

参考项目：

```text
https://github.com/codeking-ai/cligate
```

参考 CliGate 的核心思路：

- 统一代理入口。
- API Key / Account Pool 独立管理。
- 可用凭证自动选择。
- 失败凭证标记错误或冷却。
- 速率限制或额度异常时自动 fallback。
- 请求日志记录实际使用的账号 / Key。
- 流式响应已经输出后不再重试。

### 1. IDE / Codex 客户端兼容

生成的中转站 Key 必须可以直接配置到 IDE / Codex 类客户端中使用：

```text
Base URL: http://你的地址:4000/v1
API Key: 用户生成的中转站 Key
Model: gpt-4o-mini 或 gpt-4o
```

验收要求：

1. 使用用户生成的中转站 Key 调用 `GET /v1/models` 返回可用 GPT 模型列表。
2. 使用用户生成的中转站 Key 调用 `POST /v1/chat/completions` 可以正常返回内容。
3. 修改 IDE / Codex 客户端配置后，不需要修改客户端代码即可使用。
4. 用户侧只感知中转站 Key，不感知真实 OpenAI Key。
5. 中转站 Key 被禁用后，IDE / Codex 客户端请求必须失败。
6. 用户余额为 `0` 或小于 `0` 时，IDE / Codex 客户端请求必须失败。

兼容端点要求：

- 第一版必须支持 OpenAI-compatible `GET /v1/models`。
- 第一版必须支持 OpenAI-compatible `POST /v1/chat/completions`。
- 如果目标 IDE / Codex 客户端实际调用 `POST /v1/responses`，则必须增加 `/v1/responses` 兼容端点后才算验收通过。
- 如果目标 IDE / Codex 客户端实际调用其他 Codex 专用内部接口，第一版不默认支持，需要单独列入后续需求。

### 2. 上游 Key 池 fallback 验收

第一版账号池指 OpenAI API Key 池，不做 ChatGPT OAuth 账号池。

测试准备：

```text
上游 Key A：正常 Key
上游 Key B：正常 Key
上游 Key C：错误 Key 或已禁用 Key
用户 Key U：平台生成的中转站 Key
```

验收场景：

1. Key A 正常时，用户 Key U 请求成功，日志记录实际使用 Key A。
2. Key A 被管理员禁用后，用户 Key U 请求自动切到 Key B。
3. Key A 返回 `insufficient_quota` / `billing_hard_limit_reached` / `quota_exceeded` 时，系统标记 Key A 为 `EXHAUSTED`，并自动切到 Key B。
4. Key A 返回 `429` 或 `rate_limit_exceeded` 时，系统让 Key A 进入 `COOLDOWN`，并自动切到 Key B。
5. Key A 网络超时、连接失败或上游 `5xx` 时，系统记录失败并尝试 Key B。
6. Key C 为错误 Key 时，系统不能把完整 Key 暴露给前端或日志，只记录脱敏标识和错误原因。
7. 所有上游 Key 都不可用时，返回明确错误，例如 `502` 或 `429`，并提示 `No available upstream key`。
8. 每次请求最多尝试 3 个上游 Key，避免死循环。

### 3. Key 选择器验收

Key 选择器必须满足：

1. 只选择 `ACTIVE` 状态的 Key。
2. 跳过 `DISABLED`、`DELETED`、`EXHAUSTED` 状态的 Key。
3. 跳过 `cooldownUntil > now` 的 Key。
4. 按 `priority` 从小到大选择。
5. 同优先级使用轮询，避免所有请求长期打到同一个 Key。
6. 成功后更新 `lastUsedAt`。
7. 失败后更新 `failCount`、`lastError`、`cooldownUntil` 或 `status`。

### 4. 流式响应验收

流式请求必须单独验收：

1. `stream: true` 且第一个 chunk 前失败，可以切换下一个上游 Key。
2. `stream: true` 且已经输出过 chunk，不允许切换上游 Key。
3. 已输出 chunk 后中途失败，记录 `UsageStatus.PARTIAL`。
4. 已输出 chunk 后中途失败，记录 `fallbackReason = stream_interrupted`。
5. 用户端不能收到重复内容。
6. 用户端不能收到 Key A 半截内容 + Key B 新内容拼接的混乱内容。

### 5. 计费验收

1. 用户余额不足时，不请求任何上游 Key。
2. 非流式成功请求按 OpenAI 返回的 `usage` 扣费。
3. 非流式失败请求不扣费，只记录失败日志。
4. 流式成功请求按估算 token 扣费，并标记 `tokenSource = ESTIMATED`。
5. 流式中断请求第一版记录 `PARTIAL`，按已捕获内容估算；如果无法估算，则只记录日志不额外重试。
6. 扣费必须写入 `WalletTransaction`。
7. 高并发下扣费不能把用户余额扣成负数，扣费事务内需要再次检查余额。

### 6. 管理后台验收

1. 管理员可以看到用户余额。
2. 管理员可以给用户充值。
3. 管理员可以给用户扣款。
4. 管理员充值 / 扣款必须写入 `WalletTransaction`。
5. 管理员充值 / 扣款必须写入 `AuditLog`。
6. 管理员禁用用户必须写入 `AuditLog`。
7. 管理员禁用中转站 API Key 必须写入 `AuditLog`。
8. 管理员禁用 / 删除上游 OpenAI Key 必须写入 `AuditLog`。
9. 管理后台所有 OpenAI Key 和中转站 Key 只显示脱敏值。
10. 管理后台接口不得返回完整 OpenAI Key。

### 7. 测试期安全验收

1. 用户自助充值必须有开关，例如 `ENABLE_TEST_RECHARGE`。
2. 测试充值必须有单次金额上限。
3. 测试充值关闭后，普通用户不能再通过用户界面自助加余额。
4. `.env` 中的 OpenAI Key 只允许后端读取。
5. 前端环境变量只允许出现 `NEXT_PUBLIC_API_BASE_URL` 这类非敏感配置。

## 第一版不做

- ChatGPT OAuth 账号登录池。
- Claude / Gemini / 其他平台账号池。
- 自动读取 OpenAI 官方余额。
- 多租户按用户绑定上游 Key。
- 复杂权重调度。
- 成本利润复杂图表。
- Telegram / 飞书通知。
- 客户端凭证回写。

## 推荐开发顺序

1. 数据库增加 `UpstreamKey`，`UsageLog` 增加上游 Key 字段。
2. 后端管理接口：添加、列表、禁用、测试 OpenAI Key。
3. 路由服务改成从 Key 池选择上游 Key。
4. 实现非流式失败自动切换。
5. 实现流式请求的 `hasSentChunkToClient` 保护。
6. 使用日志记录实际使用的上游 Key。
7. 管理后台增加简单 Key 池页面。
8. 端到端测试：禁用 Key、错误 Key、额度不足 Key、正常 Key 自动切换。
9. 流式专项测试：
   - 第一个 chunk 前失败，可以 fallback。
   - 第一个 chunk 后失败，不 fallback。
   - 中途失败记录 `stream_interrupted` 和 `PARTIAL`。
   - 用户端不会收到重复内容。

## 补充需求：用户密钥项目化与管理员详情页

日期：2026-04-29

### 目标

当前用户创建中转站 API Key 的功能过于简单，只能快速生成一个 Key。后续需要升级成类似成熟中转站的“创建密钥”弹窗，支持名称、项目/分组、额度、速率、IP、有效期等配置。同时管理员后台的用户管理不能把某个用户详情直接展开在长页面下面，应该通过“详情”按钮进入独立详情视图或弹窗，便于管理大量用户。

### 用户端创建密钥界面

用户点击“创建 Key / 创建密钥”后，展示独立弹窗。

弹窗字段：

```text
名称
项目 / 分组
自定义密钥
IP 限制
额度限制
速率限制
密钥有效期
```

第一版字段要求：

1. 名称
   - 必填。
   - 默认值可以是“我的 API 密钥”。
   - 保存到 `ApiKey.name`。

2. 项目 / 分组
   - 用于把用户的多个 Key 分组管理。
   - 第一版可以叫“项目”，也可以叫“分组”，前端文案统一。
   - 用户可以选择已有项目，也可以创建新项目。
   - Key 列表中显示所属项目。

3. 自定义密钥
   - 默认关闭。
   - 第一版建议暂不开放用户自定义完整 Key，避免弱 Key 和撞库风险。
   - 可以先保留 UI 开关，关闭状态下不可填写。
   - 后续如果开放，必须校验前缀、长度、唯一性和强随机性。

4. IP 限制
   - 默认关闭。
   - 开启后可填写 IP 白名单。
   - 支持多个 IP 或 CIDR。
   - 请求时如果客户端 IP 不在白名单内，直接拒绝。

5. 额度限制
   - 默认关闭。
   - 开启后填写该 Key 可消耗的最大金额。
   - `0` 或空表示无限制。
   - 到达额度后，该 Key 请求失败，但用户其他 Key 不受影响。

6. 速率限制
   - 默认关闭。
   - 开启后可设置 RPM / TPM。
   - 第一版可先只做 RPM。
   - 超过限制返回 `429`。

7. 密钥有效期
   - 默认关闭。
   - 开启后可选择过期时间。
   - 过期后该 Key 请求失败。

创建成功后：

- 完整中转站 Key 只显示一次。
- 后续列表只显示脱敏值。
- 可直接打开“Codex CLI 配置”和“IDE Codex 配置”。

### 数据库需求：用户项目 / 分组

新增 `ApiKeyProject` 表：

```text
id
userId
name
description
createdAt
updatedAt
```

`ApiKey` 表增加字段：

```text
projectId
customKeyEnabled
ipRestrictionEnabled
ipAllowList
quotaEnabled
quotaLimit
quotaUsed
rateLimitEnabled
rpmLimit
tpmLimit
expiresAt
lastUsedAt
```

说明：

- `projectId` 关联 `ApiKeyProject`。
- `ipAllowList` 使用 JSON 保存。
- `quotaLimit` / `quotaUsed` 使用金额口径，和用户余额单位一致。
- `dailyLimit` 如果已有，可继续保留；但需要明确它和 `quotaLimit` 的区别：
  - `dailyLimit`：每日消费上限。
  - `quotaLimit`：该 Key 生命周期总额度。
- `lastUsedAt` 用于列表展示最近使用时间。

### 后端接口需求：用户密钥

新增或升级接口：

```text
GET    /api/key-projects
POST   /api/key-projects
PATCH  /api/key-projects/:id
DELETE /api/key-projects/:id

GET    /api/api-keys
POST   /api/api-keys
PATCH  /api/api-keys/:id
DELETE /api/api-keys/:id
POST   /api/api-keys/:id/regenerate
```

创建 Key 请求体需要支持：

```json
{
  "name": "我的 API 密钥",
  "projectId": "project_id",
  "customKeyEnabled": false,
  "customKey": "",
  "ipRestrictionEnabled": false,
  "ipAllowList": [],
  "quotaEnabled": false,
  "quotaLimit": 0,
  "rateLimitEnabled": false,
  "rpmLimit": null,
  "tpmLimit": null,
  "expiresAt": null
}
```

请求鉴权时需要增加校验：

1. Key 状态必须是 `ACTIVE`。
2. 如果 `expiresAt <= now`，拒绝。
3. 如果开启 IP 限制，客户端 IP 必须命中白名单。
4. 如果开启额度限制，`quotaUsed < quotaLimit` 才允许请求。
5. 如果开启速率限制，超过 RPM / TPM 返回 `429`。
6. 成功扣费后，同步增加该 Key 的 `quotaUsed` 和 `lastUsedAt`。

### 用户端 Key 列表

Key 列表需要展示：

```text
名称
项目 / 分组
脱敏 Key
状态
额度限制
已用额度
每日限制
有效期
最近使用时间
创建时间
操作
```

操作：

```text
查看配置
编辑
禁用 / 启用
重新生成
删除
```

### 管理员后台：用户管理改造

管理员后台“用户管理”页面必须只展示用户列表，不要把某个用户详情直接展开在列表下面。

用户列表字段：

```text
邮箱
用户名
角色
状态
余额
API Key 数
今日请求数
今日消费
累计消费
注册时间
最近请求时间
操作
```

操作：

```text
详情
充值 / 扣款
禁用 / 启用
```

点击“详情”后进入独立详情界面或弹窗。

推荐第一版使用右侧抽屉或独立页面：

```text
/admin/users/:id
```

如果暂时不做路由，也必须使用弹窗/抽屉，不要在长列表下面展开。

### 管理员用户详情页

用户详情页需要分 Tab：

```text
概览
API Key
使用记录
余额流水
审计记录
```

概览展示：

```text
用户邮箱
用户名
角色
状态
余额
注册时间
最近请求时间
今日请求数
今日消费
累计请求数
累计消费
```

API Key Tab 展示：

```text
Key 名称
项目 / 分组
脱敏 Key
状态
额度限制
已用额度
IP 限制状态
速率限制
有效期
最近使用时间
创建时间
```

使用记录 Tab 展示：

```text
请求时间
使用的用户 Key
模型
请求类型
输入 token
输出 token
总 token
扣费金额
使用的上游 Key
状态
错误原因
客户端 IP
User-Agent
```

余额流水 Tab 展示：

```text
时间
类型
金额
操作后余额
操作者
备注
关联请求 ID
```

审计记录 Tab 展示：

```text
时间
操作者
动作
目标对象
关键参数
```

### 管理员接口需求

新增或升级接口：

```text
GET /api/admin/users
GET /api/admin/users/:id
GET /api/admin/users/:id/api-keys
GET /api/admin/users/:id/usage-logs
GET /api/admin/users/:id/wallet-transactions
GET /api/admin/users/:id/audit-logs
POST /api/admin/users/:id/wallet/adjust
PATCH /api/admin/users/:id/status
PATCH /api/admin/api-keys/:id/status
```

要求：

- 列表接口只返回摘要，避免一次返回大量明细。
- 详情接口按 Tab 分页加载。
- 使用记录必须支持分页和筛选。
- 所有 Key 只返回脱敏值。
- 管理员禁用用户、禁用 Key、充值、扣款必须写 `AuditLog`。

### 验收标准

1. 普通用户创建 Key 时看到独立创建密钥弹窗。
2. 创建 Key 时可以填写名称和项目 / 分组。
3. 创建 Key 成功后完整 Key 只展示一次。
4. Key 列表显示项目 / 分组、额度、有效期、最近使用时间。
5. Key 达到额度限制后，请求被拒绝，不影响同用户其他 Key。
6. 管理员用户管理页面只显示用户列表。
7. 点击用户“详情”后进入独立详情界面或弹窗。
8. 用户详情中能看到该用户的 Key、使用记录、余额流水。
9. 用户使用记录能看到请求了什么模型、用了哪个用户 Key、用了哪个上游 Key、扣了多少钱。
10. 管理端所有 Key 均只显示脱敏值。
