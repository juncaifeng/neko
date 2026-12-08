#!/bin/sh
# openBao entrypoint wrapper: chart exec "$0" "$@" 不支持带空格的命令,
# 因此用脚本封装真实启动命令(secrets 已由 chart source /secrets/env)
exec node dist/index.js
