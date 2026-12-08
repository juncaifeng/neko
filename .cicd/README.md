# .cicd/ K8s 工作区说明

本目录由 `cicdctl init --target k8s` 生成。应用开发只维护 cicdctl YAML,
底层构建与部署模板集中在 `devops-cicd/k8s-app-templates` 管理。
init 不生成 Dockerfile,应用仓需自备;底层 Terraform/Helm/K8s 资源模板无需应用维护。

## 文件清单

| 文件 | 作用 | 进 git? |
|---|---|---|
| `apps/*.yaml` | 应用 manifest(期望状态),一个应用一个文件 | 必须 |
| `.env` | 非密连接信息,不放密钥 | 已忽略,绝不提交 |
| `.gitignore` | 保证 .env 不入库 | 是 |
| `README.md` | 本文件 | 是 |
| 根目录 `.gitlab-ci.yml` | 引用集中模板的薄 include | 必须 |

`spec.image` 必须使用团队 ACR 仓库并固定为非 latest 版本。
`spec.k8s.env` 只放普通配置;敏感配置通过 OpenBao 注入,demo 不虚构 Secret 路径。
根 `.gitlab-ci.yml` 若已存在,init 会原样保留并打印需要手工合并的 include。

## K8s 部署命令(正式可用)

```bash
cicdctl validate       # 严格校验 manifest,改完必跑
cicdctl render-values  # 校验并预览交给集中部署模板的 values
cicdctl plan           # 只读打印声明式目标,不查询集群、不冒充实时 diff
cicdctl apply          # 校验远端 manifest 与分支 HEAD 后触发 GitLab CI 并等待结果
cicdctl status         # 查看本应用分支最近 3 条流水线/部署结果(非实时 Pod)
cicdctl logs           # 查看最新流水线 deploy job 日志(-t 50 只看尾部)
cicdctl verify         # 仅对显式 NodePort 做本地 TCP 探测
cicdctl init skills    # 可选:安装 agent 操作手册
```

开发流程:修改并推送 cicdctl YAML -> validate -> render-values -> plan -> 用户确认后 apply。
apply 需要 GITLAB_TOKEN,不需要 JENKINS_TOKEN;本地 manifest 必须与 source.repo/source.branch
中的远端文件一致(仅 CRLF/LF 差异会归一化),并使用分支真实 HEAD 防止部署旧提交。
status/logs 只反映流水线,不冒充实时 Pod;destroy 尚不支持 K8s,不会误入 VM 销毁流程。
底层模板升级由平台统一发布;当前 include 固定在 `v1.0.0`(稳定版)。

## 多应用同仓(monorepo:worker + 配置中心这类)

**一个应用一个 manifest**,全放在 `.cicd/apps/` 下,用 `--app` 选择部署:

```text
.cicd/apps/
  worker.yaml          # metadata.name: myproj-worker
  config-center.yaml   # metadata.name: myproj-config-center
```

```bash
cicdctl validate --app config-center
cicdctl apply --app config-center    # 先起被依赖的一方
cicdctl apply --app worker
```

**不带 `--app` 且有多个 manifest 会直接报错**(提示用 `--app <名字>` 或 `-f <路径>`),
不会把多个应用一起部。规则:
- `metadata.name` 必须各不相同:它是 K8s release 名 + 默认 namespace + OpenBao 路径,撞名互相覆盖
- 每个应用各自的 `spec.source.dockerfile`(如 `worker/Dockerfile`)与 `spec.image`
  (镜像名独立、非 latest);根 `.gitlab-ci.yml` 一份薄 include 即可,不用复制
- 首次接入:`bootstrap_k8s_app.py` **每个应用各跑一次**(app 名不同),
  runner 授权是项目级,一次就够
- **push 触发的流水线会校验并构建所有应用的镜像,但不部署**;
  只有 `cicdctl apply`(带 `CICD_MANIFEST` 选中单个 + `CICD_DEPLOY=true`)才部署,
  所以日常 push 不会误发版
- 同 namespace 下 Service 名 = 应用名,worker 可直接用 `http://myproj-config-center:8080` 访问;
  无对外端口的进程 `ports` 可不写

## 首次部署前置(每个新应用只做一次,不做必卡)

新应用第一次 apply 前,先跑 `cicdctl doctor`——它会自动检查下面两项并打印修复命令:

1. **runner 授权**:共享 runner `cicd-runner-01`(ID 2,在 192.168.90.240)按项目授权,
   新仓默认没份。没授权 = validate 永远 pending 无人接。
   修复: `glab api -X POST projects/<项目路径>/runners -f runner_id=2`
   (先 `export GITLAB_HOST=http://192.168.90.95`;项目路径如 devops-cicd/demo,嵌套子组写全)。
2. **OpenBao 接入**:deploy job 用项目级 CI 变量 `OPENBAO_TOKEN` 读部署 kubeconfig,
   没接入 = deploy 阶段 OpenBao 403。
   修复(需 K8s/OpenBao 管理员凭据,在 k3s-lab 仓执行):
   `python tools/bootstrap_k8s_app.py --app <应用名> --namespace <命名空间> --gitlab-project <项目路径> --apply`
   幂等,一次备好 Namespace/双 SA/RBAC/OpenBao 凭据/项目 CI 变量;修好后 retry deploy job 即可。

## 排障速查(K8s)

| 症状 | 根因 | 处理 |
|---|---|---|
| validate 一直 pending | 项目没授权在线 runner | 上面的前置 1;先 `cicdctl doctor` 确认 |
| deploy 报 OpenBao 403 | 项目缺 OPENBAO_TOKEN / 未 bootstrap | 上面的前置 2 |
| pending 的 job retry 报 403 not retryable | pending 不可 retry | `glab api -X POST projects/<P>/pipelines/<ID>/cancel` 再 `.../retry`,同条流水线重排,**不要重复 apply** |
| job 长时间 pending 但 runner 在线 | runner 并发=1,被别的项目 build 占着 | 看 `glab api runners/2/jobs?status=running`,等即可,大镜像导出层十几分钟正常 |
| 不确定现在什么状态 | — | `cicdctl status` / `cicdctl logs -t 50`,别凭感觉重跑 |

**给 AI agent 的硬约定:遇到 pending/403 先跑 `cicdctl doctor` 并按输出修复,
不要盲目重复 `cicdctl apply`(会产生重复流水线)。**
