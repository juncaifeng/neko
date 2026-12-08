# neko Chromium with CDP enabled for the douyin-publisher service.
#
# Build context = 仓库根目录(与 cicd 集中模板一致):
#   docker build -f deploy/images/chromium-cdp/Dockerfile -t <registry>/neko-chromium-cdp:0.1.0 .
#
# SECURITY: port 9222 (CDP) has NO authentication. Never expose it outside the
# cluster; only the publisher Service should reach it.
# 基础镜像按环境切换:
# - 公司 CI(默认): ACR 中的 neko-chromium(由 mirror workflow + registry-copy 中转)
# - GitHub Actions: 传入 --build-arg BASE_IMAGE=ghcr.io/m1k1o/neko/chromium:latest
ARG BASE_IMAGE=registry.cn-shanghai.aliyuncs.com/big_star/neko-chromium:latest
FROM ${BASE_IMAGE}

# socat: expose localhost-only CDP to the pod network (publisher connects to :9222)
RUN set -eux; apt-get update; apt-get install -y --no-install-recommends socat; rm -rf /var/lib/apt/lists/*

COPY deploy/images/chromium-cdp/supervisord.conf /etc/neko/supervisord/chromium.conf

# 部分 base 镜像未包含 chromium-unlock(清理持久化 profile 的 SingletonLock),
# 显式补入, 保证容器重建后浏览器可启动
COPY runtime/chromium-unlock /usr/bin/chromium-unlock
RUN chmod +x /usr/bin/chromium-unlock
