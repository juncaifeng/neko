# douyin-publisher

抖音发布工具：**HTTP API + MCP**，Playwright 通过 **CDP 连接 neko 里的 Chromium**（共享登录态），
视频来源支持 **MinIO 对象** 或 **直接文件上传**。

## 架构

```
调用方 (HTTP / MCP / AI Agent)
   │
   ▼
douyin-publisher (Express + Playwright + MCP SDK)
   │  1. 取文件: MinIO fGetObject / 本地上传的 fileId
   │  2. 串行化任务 (与人工共用浏览器, 一次只跑一个)
   ▼  CDP :9222
neko Chromium ── 人在 neko 画面里实时观看, 可随时接管 (扫码/滑块验证)
   │
   ▼  发布成功/失败截图
MinIO artifact bucket
```

## 快速开始（本地开发）

```bash
cp .env.example .env        # 按需修改; 默认 PUBLISH_DRY_RUN=false, 建议先设 true
npm install
npm run dev                 # tsx watch, :8000
npm run typecheck
```

前提：neko Chromium 已带 CDP 运行（见 `deploy/images/chromium-cdp`），
本地开发可 `kubectl -n neko port-forward svc/neko 9222:9222`。

## HTTP API

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/v1/publish` | 创建发布任务（异步），返回 `taskId` |
| GET | `/api/v1/tasks/:id` | 任务状态查询 |
| GET | `/api/v1/tasks` | 最近任务列表 |
| POST | `/api/v1/files` | multipart 上传（字段名 `file`），返回 `fileId` |
| GET | `/api/v1/files/minio?bucket=&prefix=&recursive=` | 列出 MinIO 对象（文件选择器用） |
| GET | `/api/v1/login/status` | 抖音登录态检查 |
| GET | `/healthz` | 健康检查 |

发布请求体：

```json
{
  "source": { "type": "minio", "bucket": "videos", "key": "2026/demo.mp4" },
  "title": "标题",
  "description": "正文",
  "tags": ["标签1", "标签2"]
}
```

`source` 也可以是 `{ "type": "file", "fileId": "<上传返回的id>" }`。

任务状态机：
`queued → resolving_source → connecting_browser → uploading → filling_metadata → publishing → success`
异常分支：`failed`（带 error）；**`needs_manual`**（登录失效/风控验证 → 人去 neko 画面处理后可重新提交）。

## MCP（`/mcp`，Streamable HTTP，无状态）

Tools：`publish_douyin_video`、`get_task_status`、`list_tasks`、`list_minio_files`、`check_douyin_login`。

客户端配置示例：

```json
{ "mcpServers": { "douyin": { "url": "http://localhost:8000/mcp" } } }
```

## 重要说明

- **选择器需要校准**：`src/douyin.ts` 顶部的 `S` 集中管理 creator.douyin.com 的选择器，
  抖音前端改版后在这里修；每次失败/成功都有截图存证（本地 + MinIO）。
- **PUBLISH_DRY_RUN=true**：走完整流程但不点最终"发布"按钮，用于联调。
- 单副本：任务与 fileId 注册表在内存中，多副本需先引入 Redis/DB。
- 浏览器串行锁：自动化任务排队执行，避免与人工操作互相干扰。
