# neko Chromium with CDP enabled for the douyin-publisher service.
#
# Build context = 仓库根目录(与 cicd 集中模板一致):
#   docker build -f deploy/images/chromium-cdp/Dockerfile -t <registry>/neko-chromium-cdp:0.1.0 .
#
# SECURITY: port 9222 (CDP) has NO authentication. Never expose it outside the
# cluster; only the publisher Service should reach it.
# ghcr.io 在 CI 网络下几乎不可达; 走 DaoCloud 的 ghcr 镜像(与 runner 拉 docker.m.daocloud.io 同源)
FROM ghcr.m.daocloud.io/m1k1o/neko/chromium:latest

COPY deploy/images/chromium-cdp/supervisord.conf /etc/neko/supervisord/chromium.conf
