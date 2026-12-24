# 通用 Harness 接入协议规范（v1）

本文档定义悬浮桌宠挂件（Neko Widget）对外暴露的本地 HTTP/Hook 协议、适配器（Adapter）能力模型与降级策略。任何 AI Agent Harness、CLI 工具、IDE 插件或脚本均可在**不修改桌宠核心代码**的前提下接入。

---

## 1. 架构概览

```text
任意 Harness（Hook / CLI 包装 / 日志监听）
          │  HTTP/1.1 (仅 127.0.0.1)
          ▼
   标准 HTTP 协议层 (/health, /state, /notify, /quit)
          │
          ▼
   Adapter 能力解析层（环境变量 > config.json > 预设默认值）
          │
          ▼
   通用桌宠核心（动画 / 气泡 / 音效 / customModes / 封条）
```

---

## 2. 传输与安全鉴权

### 2.1 绑定与端点
- 服务端**强制仅监听 `127.0.0.1`**，默认端口 `47891`（可通过 `NEKO_PORT` 或 `config.json` 中 `port` 修改）。
- 端点列表：
  - `GET /health`：存活检查，返回 `200 {"ok":true,"adapter":"...","capabilities":{...}}`（无需密钥）。
  - `POST /state`：更新桌宠状态模式或自定义模式。
  - `POST /notify`：触发任务完成提示（蹦跳、呆毛旋转、完成音效与气泡）。
  - `POST /quit`：请求挂件退出（受 `autoExit` 能力与配置约束）。

### 2.2 鉴权模式（`authMode`）
所有 `POST` 接口均经过统一鉴权检查，鉴权失败时**不会在日志中输出密钥原文**：

| `authMode` | 外部 `Origin` 头 | 未配置密钥时 | 已配置密钥时 |
| :--- | :--- | :--- | :--- |
| `required`（`antigravity` 默认） | 一律 `403` | 一律 `403` | 必须匹配 `X-Neko-Key` 请求头（恒定时间比对），否则 `403` |
| `optional`（`generic` 默认） | 一律 `403` | 允许本机回环请求 | 必须匹配 `X-Neko-Key` 请求头，否则 `403` |
| `none` | 一律 `403` | 允许本机回环请求 | 允许本机回环请求 |

- **密钥来源优先级**：`NEKO_AUTH_KEY` 环境变量 > `config.json` 的 `authKey` > `NEKO_AUTH_KEY_PATH` / `authKeyPath` 指向的文件（如 `widget.key`）。
- **无密钥安全边界说明（`optional` / `none`）**：
  - 挂件仅绑定 `127.0.0.1` 并拒绝任何携带 `Origin` 请求头的浏览器跨站请求，可防止网页 CSRF / DNS Rebinding。
  - 在未配置密钥的 `optional` / `none` 模式下，本机同一系统中的其他本地进程可以直接调用 `POST /state` 与 `POST /notify`。
  - 对于 `POST /quit`：`generic` 预设默认关闭 `autoExit`（`autoExitMode: "none"`），非强制 `/quit` 将返回 `409`；若使用 `?force=1` 仍可请求退出，因此建议在多工具共用或需要严格隔离的环境中配置 `NEKO_AUTH_KEY` 或 `NEKO_AUTH_KEY_PATH` 并将 `authMode` 设为 `required`。

---

## 3. 标准状态与请求体规范

### 3.1 `POST /state`
`Content-Type: application/json; charset=utf-8`

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `mode` | string | 是 | 标准状态枚举：`idle`、`reading`、`drawing`、`wait`、`done`，或用户配置的任意 `customModes[].modeKey`；兼容别名 `thinking`（按 `reading` 处理） |
| `source` | string | 否 | 触发来源标识，如 `PreInvocation`、`PreToolUse`、`PostToolUse`、`generic-bridge` |
| `conversationId` | string | 否 | 会话 ID；传入后启用多会话独立追踪，缺省则按单流全局状态处理 |
| `rootConversationId` | string | 否 | 根会话 ID；仅在 `capabilities.subsessionFilter === true` 且与 `conversationId` 不同时触发子会话过滤 |
| `fullyIdle` | boolean | 否 | 传 `false` 表示中间态暂停，忽略本次状态切换 |
| `waitType` | string | 否 | `mode === "wait"` 时的提示类型，如 `question`、`approval` |
| `project` | string | 否 | 确认气泡短暂展示的项目名（不会持久化到历史） |
| `contextUsed` | number | 否 | 可选上下文已用值（与 `contextMax` / `contextPct` 配合展示） |
| `contextMax` | number | 否 | 可选上下文上限 |
| `contextPct` | number | 否 | 可选上下文占用百分比（`0~100`） |

成功响应：`200 {"ok":true,"mode":"<effectiveMode>"}`

### 3.2 `POST /notify`
`Content-Type: application/json; charset=utf-8`

| 字段 | 类型 | 必填 | 说明 |
| :--- | :--- | :--- | :--- |
| `reason` | string | 否 | 结束原因，默认 `NO_TOOL_CALL`；若匹配 `USER_CANCELLED` / `CANCELLED` / `ERROR` / `ABORTED` 等非正常结束枚举则抑制完成提醒 |
| `conversationId` | string | 否 | 会话 ID；用于完成后标记会话结束并恢复其他活跃会话状态 |
| `rootConversationId` | string | 否 | 根会话 ID；`subsessionFilter` 开启时用于过滤子会话完成事件 |
| `fullyIdle` | boolean | 否 | 传 `false` 时抑制提醒 |
| `error` | string/boolean | 否 | 存在非 `"false"` 错误值时抑制提醒 |

成功响应：`200 {"ok":true,"triggered":true|false}`

### 3.3 `POST /quit`
- 查询参数：`?force=1`（强制退出）。
- 行为：当 `capabilities.autoExit === false` 或用户关闭随宿主自动退出且未传 `force=1` 时，返回 `409 {"ok":false,"reason":"auto-exit-disabled"}`。

### 3.4 标准错误码
| HTTP 状态码 | 含义 |
| :--- | :--- |
| `200` | 请求已受理 |
| `400` | JSON 解析失败或请求体格式无效 |
| `403` | 鉴权失败（缺少/错误 `X-Neko-Key` 或携带不允许的 `Origin`） |
| `404` | 未知路径或不支持的 HTTP 方法 |
| `409` | 非强制 `/quit` 被自动退出配置或能力开关拒绝 |
| `413` | 请求体超过大小限制（`> 32KB`） |

---

## 4. 宿主配置优先级与能力降级表

配置解析优先级统一为：**`环境变量 > config.json > Adapter 预设默认值`**（严格区分 `undefined` 与 `false`/`0`/`""`）。

### 4.1 环境变量与配置键对照
| 环境变量 | `config.json` 键 | 说明 |
| :--- | :--- | :--- |
| `NEKO_ADAPTER` | `adapter` | 预设名：`antigravity`（默认，`auto` 等价）或 `generic` |
| `NEKO_PORT` | `port` | 本地监听端口（`1~65535`，默认 `47891`） |
| `NEKO_AUTH_MODE` | `authMode` | `required` / `optional` / `none` |
| `NEKO_AUTH_KEY` | `authKey` | 直接指定共享密钥字符串 |
| `NEKO_AUTH_KEY_PATH` | `authKeyPath` | 密钥文件路径（如 `widget.key`） |
| `NEKO_TARGET_PROCESSES` | `targetProcessNames` | 追踪的宿主进程名（逗号分隔字符串或数组） |
| `NEKO_AUTO_EXIT_MODE` | `autoExitMode` | `process-and-http` / `http-only` / `none` |
| `NEKO_WINDOW_TRACKING` | `windowTrackingEnabled` | 是否启用窗口追踪（进程列表为空时自动降级关闭） |
| `NEKO_AUTO_EXIT_ENABLED` | `autoExitEnabled` | 是否启用自动退出能力 |
| `NEKO_QUOTA_ENABLED` | `quotaMonitorEnabled` | 是否启用宿主额度 CLI 监测 |
| `NEKO_SUBSESSION_FILTER` | `subsessionFilterEnabled` | 是否根据 `rootConversationId` 过滤子会话 |

### 4.2 能力降级表
| 能力项 | `antigravity` 预设 | `generic` 预设 | 关闭/缺失时的降级行为 |
| :--- | :--- | :--- | :--- |
| `windowTracking` | `true`（追踪 `Antigravity`） | `false` | 不启动 `win-tracker.exe`，窗口按工作区定位并降级为**始终置顶**，隐藏菜单/设置中的跟随项 |
| `autoExit` | `true`（`process-and-http`） | `false`（`none`） | 不因宿主进程退出而关闭，非强制 `/quit` 返回 `409` |
| `quotaMonitor` | `true`（`agy usage --json`） | `false` | 不轮询额度、完成时不查额度差值、隐藏额度菜单与设置卡片，IPC 返回禁用提示而不报错 |
| `subsessionFilter` | `true` | `false` | 不检查 `rootConversationId`，所有事件按扁平 `conversationId`（或全局单流）处理 |
| 核心体验（动画/气泡/音效/`customModes`/`POST /state`） | 始终可用 | 始终可用 | 永不降级、不报错 |

---

## 5. 常见 Harness 接入方式映射

| 接入模式 | 适用 Harness 示例 | 推荐映射方式 |
| :--- | :--- | :--- |
| **生命周期 Hook** | Claude Code / Antigravity / Cursor Hooks | 在 `PreToolUse` / `PreInvocation` 调用桥接脚本上报 `reading`/`drawing`/`wait`，在 `Stop` 上报 `notify` |
| **CLI 包装器** | Codex CLI / Gemini CLI / Aider / 自定义脚本 | 执行命令前发送 `mode=reading`，退出码为 `0` 时发送 `notify`，非 `0` 时发送 `mode=idle` |
| **日志 / 事件流监听** | OpenCode / MCP Server / 后台 Agent Daemon | tail JSONL 或 SSE 事件流，将 tool-start 映射为 `reading`/`drawing`，需要人工确认映射为 `wait`，turn-complete 映射为 `notify` |

最小零依赖桥接脚本请参考 [examples/generic-bridge.js](../examples/generic-bridge.js)。
