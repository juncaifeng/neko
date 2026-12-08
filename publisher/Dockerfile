# CDP client only: no local Chromium download needed (browser lives in neko).
# Build context = 仓库根目录(cicd 模板: docker build --file "$DOCKERFILE" .):
#   docker build -f publisher/Dockerfile --target production -t <registry>/douyin-publisher:0.1.0 .
FROM node:22-slim AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY publisher/package.json publisher/package-lock.json* ./
RUN npm install
COPY publisher/tsconfig.json ./
COPY publisher/src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim AS production
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY publisher/package.json ./
COPY publisher/docker-entrypoint.sh /app/docker-entrypoint.sh
RUN chmod +x /app/docker-entrypoint.sh
EXPOSE 8000
CMD ["node", "dist/index.js"]
