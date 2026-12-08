# 部署：neko + douyin-publisher（公司 cicdctl 体系）

> 本文记录 2026-12-08 首次实际部署的最终状态与运维方式。

## 总览

| 组件 | 部署方式 | 说明 |
|---|---|---|
| neko（人工浏览器） | `.cicd/apps/neko.yaml` → cicdctl | 镜像 `neko-chromium-cdp:0.1.0`（CDP :9222 + 非默认 profile 目录），http 8080 / cdp 9222 ClusterIP，profile PVC(local-path 10Gi) |
| WebRTC UDP | `k8s/neko-webrtc-udp.yaml`（已 kubectl apply） | NodePort **32000/UDP** → 52000(UDPMUX)，NAT1TO1=192.168.90.74 |
| douyin-publisher | `.cicd/apps/douyin-publisher.yaml` → cicdctl | HTTP :8000 + /mcp，CDP 连 `http://neko:9222`，MinIO 取素材/存截图 |

## 实际环境参数

- GitLab 项目：`devops-cicd/neko`（ID 139，main 为保护分支，推送用 Maintainer+ PAT）
- MinIO：`192.168.90.46:9000`（与 xiaohongshu-mcp 同实例）；artifact bucket `douyin-artifacts` 由服务自动创建
- OpenBao：
  - `cicd/data/douyin-publisher/minio`：MINIO_ACCESS_KEY / MINIO_SECRET_KEY（publisher 经 chart openBao initContainer 注入，entrypoint `node dist/index.js`）
  - `cicd/data/k8s/deployers/{neko,douyin-publisher}`：bootstrap 生成的部署 kubeconfig
  - 项目 CI 变量 `OPENBAO_TOKEN`：policy `neko-project-deployer`（可读两个 deployer 路径；**同仓多应用共用一个 token，新增应用时需把新 deployer 路径加进该 policy**）
- neko 未启用 openBaoPath：chart 会强制 runAsUser=1000 并包装 entrypoint，与 neko 的 root/supervisord 模型冲突

## 部署/发版

```bash
git push company master:main        # 需要 Maintainer+ 权限的 PAT
cicdctl apply --app neko --yes
cicdctl apply --app douyin-publisher --yes
cicdctl status / cicdctl logs -t 50  # 排障; pending/403 先 cicdctl doctor
```

## 访问

```bash
# neko 浏览器界面(ClusterIP, 先 port-forward; 未设密码, 不要直接暴露)
kubectl -n neko port-forward svc/neko 8080:8080
# 打开 http://localhost:8080, 手机抖音扫码登录 creator.douyin.com

# publisher HTTP/MCP
kubectl -n neko port-forward svc/douyin-publisher 8000:8000
curl localhost:8000/healthz
```

WebRTC 媒体走 `udp://192.168.90.74:32000`（与 port-forward 的 8080 页面配合即可出画面）。

## 后续加固（待做）

- neko 访问认证：chart env 不支持 secretKeyRef，可 `kubectl patch deploy/neko` 注入
  `NEKO_MEMBER_MULTIUSER_USER_PASSWORD/ADMIN_PASSWORD`（helm upgrade 会覆盖，需重打），
  或自定义镜像内置 members 文件 + 公司 SSO 网关
- publisher 默认 PUBLISH_DRY_RUN=true：联调通过、校准 `publisher/src/douyin.ts` 选择器后改 false 重新 apply
- 对外暴露一律走公司网关 + 认证；CDP 9222 永不对外
