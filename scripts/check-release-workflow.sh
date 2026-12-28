#!/usr/bin/env bash
set -euo pipefail

# 静态检查 release.yml：服务端矩阵与产物上传保持完整，且不包含桌面端构建。

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
wf="$root/.github/workflows/release.yml"

if [[ ! -f "$wf" ]]; then
  echo "缺少 $wf" >&2
  exit 1
fi

python3 - "$wf" <<'PY'
import re
import sys
from pathlib import Path

path = Path(sys.argv[1])
text = path.read_text()

required = [
    ("服务端 linux 矩阵", r"goos:\s*\[linux,\s*windows,\s*darwin\]"),
    ("服务端 arch 矩阵", r"goarch:\s*\[amd64,\s*arm64\]"),
    ("Release 上传", r"softprops/action-gh-release"),
    ("服务端 ldflags 版本", r"appmeta\.Version"),
    ("静态检查 job", r"lint-workflow:"),
    ("发版依赖构建 job", r"needs:\s*build"),
    ("后端模块路径", r"go-version-file:\s*backend/go\.mod"),
    ("前端目录", r"cd frontend &&")
]

forbidden = [
    ("桌面 job", r"build-desktop:"),
    ("Wails CLI", r"github\.com/wailsapp/wails"),
    ("桌面产物", r"my-bulker-desktop-"),
    ("桌面脚本", r"inject-desktop-version\.py|build-desktop\.sh|package-desktop\.py"),
]

failed = False
for name, pattern in required:
    if re.search(pattern, text) is None:
        print(f"MISSING: {name} ({pattern})")
        failed = True

for name, pattern in forbidden:
    if re.search(pattern, text) is not None:
        print(f"UNEXPECTED: {name} ({pattern})")
        failed = True

if "CGO_ENABLED=0" not in text:
    print("MISSING: 服务端仍应 CGO_ENABLED=0")
    failed = True

if failed:
    sys.exit(1)

print("release.yml static checks passed")
PY
