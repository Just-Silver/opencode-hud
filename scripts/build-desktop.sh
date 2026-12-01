#!/usr/bin/env bash
# 用法: bash scripts/build-desktop.sh <srcPluginDir> <bundleOutputPath>
# 把 <srcPluginDir>/desktop/index.ts 打成宿主可加载的 CJS 单文件。
# 产物只写到调用方指定的路径；源码目录不保留生成文件。
set -euo pipefail

if [ "$#" -ne 2 ]; then
  printf '用法: bash %s <srcPluginDir> <bundleOutputPath>\n' "$0" >&2
  exit 1
fi

SRC="${1%/}"
OUT="$2"
ENTRY="desktop/index.ts"
BUNDLE="gui-experimental.js"

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

[ -d "$SRC" ] || die "源目录不是目录：$SRC"
[ -f "$SRC/$ENTRY" ] || die "源目录缺少桌面入口：$SRC/$ENTRY"
[ "$(basename "$OUT")" = "$BUNDLE" ] || die "产物名必须是 $BUNDLE：$OUT"
command -v bun >/dev/null 2>&1 || die "需要 bun"
command -v node >/dev/null 2>&1 || die "需要 node（产物语法检查）"

TMP="$(mktemp -d)" || die "无法创建临时目录"
cleanup() {
  rm -rf "$TMP" 2>/dev/null || true
}
trap cleanup EXIT

RAW="$TMP/$BUNDLE"

# 固定 cwd 与相对入口：Bun 会把模块路径作为注释写进产物，绝对路径或随机临时目录会让同一提交跨机器不可复现。
# 宿主在窗口与主进程各求值一次同一 bundle，因此这些运行时由宿主提供，必须保持 external。
(
  cd "$SRC" &&
    bun build "./$ENTRY" \
      --target=node \
      --format=cjs \
      --external @opencode/plugin/gui \
      --external @opencode/plugin/gui/main \
      --external @opencode/plugin/rpc \
      --external effect \
      --external solid-js \
      --external solid-js/web \
      --external solid-js/store \
      --external electron \
      --outfile "$RAW"
) 1>&2 || die "桌面入口打包失败：$SRC/$ENTRY"

# Bun 在 Windows 也可能输出 CRLF；归档按字节复现，统一成 LF。sed -i.bak 同时兼容 GNU 与 BSD。
if LC_ALL=C grep -q $'\r' "$RAW"; then
  sed -i.bak 's/\r$//' "$RAW" || die "无法规范化产物换行"
  rm -f "$RAW.bak"
fi

node --check "$RAW" || die "桌面产物语法检查失败：$OUT"

mkdir -p "$(dirname "$OUT")" || die "无法创建产物目录：$(dirname "$OUT")"
mv -f "$RAW" "$OUT" || die "无法写入产物：$OUT"
