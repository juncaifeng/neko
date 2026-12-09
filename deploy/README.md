# 部署：neko + douyin-publisher（公司 cicdctl 体系）

> 最终状态（2026-12-09）。两份交付物：
> 1. **neko 共享浏览器（人工使用）**：http://192.168.90.74:30090 （纯视频模式: ?embed=1）
> 2. **douyin-publisher 发布工具（独立 Playwright 浏览器）**：HTTP API + MCP

## 架构与关键决策

| 组件 | 说明 |
|---|---|
| neko（人工浏览器） | 自定义镜像 `neko-chromium-cdp`（含 chromium-unlock、socat（遗留）、**自定义客户端（分辨率自适应）**）。HTTP NodePort **30090**，WebRTC UDPMUX+NodePort **32000/UDP**（端口必须一致，NAT1TO1=节点 IP） |
| douyin-publisher | **独立 Playwright 浏览器**（不用 neko CDP，Chromium 155 CDP 实测不可用）。HTTP :8000 + /mcp，profile 存 /data PVC，内存 **2Gi**（Chromium 需要） |
| MinIO | `192.168.90.46:9000`，素材浏览/下载，发布截图归档（bucket `douyin-artifacts` 自动创建） |

### 为什么 publisher 独立浏览器（原方案 B 失败记录）
- neko Chromium 155 的 CDP 实测：autoAttach/attachToTarget 无事件、Page 域命令无响应（Playwright/Puppeteer/原生 ws 均失败）
- CDP 只监听 localhost（需 socat 转发）、DevTools 拒绝域名 Host（需 ClusterIP）、视频文件需落到浏览器所在机器
- 独立浏览器规避全部问题，登录态独立（/data PVC），扫码登录用截图方式（见下方 API）

## 访问方式

```text
neko 共享浏览器:      http://192.168.90.74:30090
纯视频(无工具条):     http://192.168.90.74:30090/?embed=1
远程浏览器全屏(F11):   隐藏 tab 栏/地址栏
分辨率:               随窗口大小自适应(自定义客户端), 无需手动设置

publisher(集群内):    http://douyin-publisher:8000
本机访问:             kubectl -n neko port-forward svc/douyin-publisher 8000:8000
```

neko 默认账号：`neko/neko`（普通）、`admin/admin`（管理员）——**生产务必修改**（见"待加固"）。

## publisher API

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | /api/v1/publish | 创建发布任务（source: minio 或 fileId） |
| GET | /api/v1/tasks/{id}、/tasks | 任务状态/列表 |
| POST | /api/v1/files | multipart 上传，返回 fileId |
| GET | /api/v1/files/minio?bucket=&prefix= | MinIO 对象列表（文件选择器） |
| POST | /api/v1/login/start | 打开抖音登录页（保持会话） |
| GET | /api/v1/login/screenshot | 登录二维码截图（手机扫码） |
| GET | /api/v1/login/status | 登录态检查 |
| POST | /api/v1/login/close | 关闭登录会话 |
| GET | /healthz | 健康检查 |
| POST | /mcp | MCP tools: publish_douyin_video, get_task_status, list_tasks, list_minio_files, check_douyin_login |

默认 **PUBLISH_DRY_RUN=true**（走完流程不点发布按钮），校准 `publisher/src/douyin.ts` 顶部选择器后改 false。

## 构建与部署

- **GitHub Actions（镜像构建）**：`build-images.yml` 推送 `ghcr.io/juncaifeng/{neko-chromium-cdp,douyin-publisher}`
- **镜像中转（ghcr→ACR）**：`mirror-neko.yml` + `deploy/scripts/registry-copy.mjs`（ACR_TOKEN 预取注入 secret，token 有效期短，超时需重新预取后重跑，已传层自动跳过）
- **公司部署**：`.cicd/apps/{neko,douyin-publisher}.yaml`，`cicdctl apply --app <name> --yes`
- **WebRTC UDP 补充**：`deploy/k8s/neko-webrtc-udp.yaml`（cicd 模板不支持 UDP，一次性 kubectl apply）

### 发版注意
- **镜像 tag 必须递增**（chart imagePullPolicy=IfNotPresent，同 tag 节点会用旧缓存）
- **SA imagePullSecrets 会被 helm upgrade 覆盖**：apply 后需重新执行
  `kubectl -n neko patch sa <app> -p '{"imagePullSecrets":[{"name":"acr-pull"}]}'`
  （acr-pull secret 由 JS 生成（中文用户名注意 UTF-8，勿用 PowerShell 管道生成）
- npm 构建走 npmmirror（cdn.playwright.dev/npmjs 在公司网络不可达）

## 待加固
- neko 默认弱密码（neko/neko、admin/admin）需更换（K8s secret + env 注入）
- publisher 默认 PUBLISH_DRY_RUN=true，联调通过后改 false
- 对外暴露一律走公司网关+认证；publisher HTTP/MCP 目前无鉴权（内网）
