# douyin-publisher: standalone Playwright Chromium (no dependency on neko CDP).
# Build context = 仓库根目录(cicd 模板: docker build --file "$DOCKERFILE" .):
#   docker build -f publisher/Dockerfile --target production -t <registry>/douyin-publisher:0.1.2 .
FROM node:22-slim AS build
WORKDIR /app
COPY publisher/package.json publisher/package-lock.json* ./
RUN npm config set registry https://registry.npmmirror.com && npm install
COPY publisher/tsconfig.json ./
COPY publisher/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim AS production
WORKDIR /app
ENV NODE_ENV=production     PLAYWRIGHT_BROWSERS_PATH=/ms-playwright     PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=0     HOME=/data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY publisher/package.json ./
COPY publisher/docker-entrypoint.sh /app/docker-entrypoint.sh
# 安装 Playwright Chromium 及系统依赖(独立浏览器, 与 neko 无关)
# cdn.playwright.dev 在公司网络不可达, 走 npmmirror 镜像
ENV PLAYWRIGHT_DOWNLOAD_HOST=https://cdn.npmmirror.com/binaries/playwright
RUN npx playwright install --with-deps chromium && chmod +x /app/docker-entrypoint.sh
EXPOSE 8000
CMD ["node", "dist/index.js"]
