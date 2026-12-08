# neko Chromium with CDP enabled for the douyin-publisher service.
#
# Build context = 仓库根目录(与 cicd 集中模板一致):
#   docker build -f deploy/images/chromium-cdp/Dockerfile -t <registry>/neko-chromium-cdp:0.1.0 .
#
# SECURITY: port 9222 (CDP) has NO authentication. Never expose it outside the
# cluster; only the publisher Service should reach it.
# ghcr.io 在 CI 网络下几乎不可达; neko 官方同步发布在 Docker Hub(m1k1o/neko:<app>),
# 走 DaoCloud 的 docker hub 镜像加速(runner 已验证可快速拉取)
FROM docker.m.daocloud.io/m1k1o/neko:chromium

COPY deploy/images/chromium-cdp/supervisord.conf /etc/neko/supervisord/chromium.conf
