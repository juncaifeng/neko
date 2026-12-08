# 部署：neko + douyin-publisher（公司 cicdctl 体系）

## 总览

| 组件 | 部署方式 | 说明 |
|---|---|---|
| neko（人工浏览器） | `.cicd/apps/neko.yaml` → cicdctl | 镜像 `images/chromium-cdp`（CDP :9222 + 非默认 profile 目录），HTTP 8080 / CDP 9222 走 ClusterIP，profile PVC 持久化 |
| WebRTC UDP 端口 | `k8s/neko-webrtc-udp.yaml` → 手工 kubectl | **集中模板不支持 UDP**，以此补充单 UDP 52000（UDPMUX） |
| douyin-publisher | `.cicd/apps/douyin-publisher.yaml` → cicdctl | HTTP API + /mcp，Playwright CDP 连 `http://neko:9222`，MinIO 取素材/存截图 |

## 部署顺序

```bash
# 0. 前置: 代码推送到公司 GitLab(source.repo 指向的项目), 镜像名/仓库按需修改
cicdctl validate --app neko
cicdctl validate --app douyin-publisher
cicdctl doctor                     # 首次必跑: runner 授权 + OPENBAO_TOKEN, 按输出修复

# 1. 先起 neko
cicdctl apply --app neko

# 2. 补充 WebRTC UDP Service(一次性; 先核对 selector 与 Pod label 一致)
kubectl -n neko get pods --show-labels
kubectl apply -f k8s/neko-webrtc-udp.yaml
#    把 LB/节点 IP 回填 .cicd/apps/neko.yaml 的 NEKO_WEBRTC_NAT1TO1 后重新 apply

# 3. 起 publisher(先 PUBLISH_DRY_RUN=true 联调)
cicdctl apply --app douyin-publisher
```

## 首次使用

1. 访问 neko（集群内 8080，可自行加 Ingress/端口转发），手机抖音**扫码登录** creator.douyin.com；登录态在 PVC，重启不掉。
2. `PUBLISH_DRY_RUN=true` 跑通发布流程，校准 `publisher/src/douyin.ts` 顶部选择器。
3. 改 `PUBLISH_DRY_RUN=false` 正式启用。

## 敏感配置（OpenBao）

manifest 的 `env` 只放非密配置。以下通过 OpenBao 注入（路径与平台确认后配置 `openBaoPath`）：
- neko: `NEKO_MEMBER_MULTIUSER_USER_PASSWORD` / `NEKO_MEMBER_MULTIUSER_ADMIN_PASSWORD`
- publisher: `MINIO_ACCESS_KEY` / `MINIO_SECRET_KEY`

## 安全注意

- **CDP :9222 无认证**：仅 ClusterIP，供 publisher 使用，禁止 NodePort/Ingress/公网暴露。
- neko 未配置密码前不要对外开放；publisher HTTP/MCP 默认无鉴权，仅限内网，暴露需网关加认证。
