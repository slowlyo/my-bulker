#!/bin/sh
set -e

# 一键更新后的二进制保存在数据卷内，重启容器时优先使用
if [ -x /app/data/bin/my-bulker ]; then
  exec /app/data/bin/my-bulker "$@"
fi

exec /app/my-bulker "$@"
