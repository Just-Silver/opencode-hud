#!/usr/bin/env bash
# 用途：在真实 Windows Desktop 上演练一次自更新（HUD 点「更新」→「重启」）。
#
# 为什么需要「降一个补丁号」：更新提示来自「本机版本 < 最新 Release」，下载地址必须是
# 真实存在的 tag。想在不发新版的前提下测完整 UI 路径，只能让本机安装的*版本号*落后一格，
# 内容仍是当前 HEAD（含修复）。脚本自动完成这一步，你只负责在 HUD 里点。
#
# 用法：
#   bash scripts/test-desktop-update.sh            # 准备测试环境（装 5.4.6 号、内容=当前 HEAD）
#   bash scripts/test-desktop-update.sh --verify   # 更新完成后核对结果
#   bash scripts/test-desktop-update.sh --restore  # 把全局安装恢复成最新 Release
#
# 跑完准备后：HUD 出现「发现新版本 vX.Y.Z」→ 点它 →「更新」→「重启」。
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
plugin="$root/.opencode/plugins/opencode-hud"

global_config_dir() {
  if [[ -n "${OPENCODE_CONFIG_DIR:-}" ]]; then printf '%s' "$OPENCODE_CONFIG_DIR"; return; fi
  if [[ -n "${XDG_CONFIG_HOME:-}" ]]; then printf '%s/opencode' "$XDG_CONFIG_HOME"; return; fi
  printf '%s/.config/opencode' "$HOME"
}

data_dir() {
  case "$(uname -s)" in
    MINGW*|MSYS*|CYGWIN*) printf '%s/opencode-hud' "${LOCALAPPDATA:?LOCALAPPDATA 未设置}" ;;
    Darwin) printf '%s/Library/Application Support/opencode-hud' "$HOME" ;;
    *) printf '%s/opencode-hud' "${XDG_DATA_HOME:-$HOME/.local/share}" ;;
  esac
}

plugins_dir="$(global_config_dir)/plugins"
target="$plugins_dir/opencode-hud"
cache="$(data_dir)/update-check.json"
apply_result="$(data_dir)/update-apply.json"

version_of() { sed -n 's/^export const VERSION = "\(.*\)"$/\1/p' "$1"; }

latest_tag() {
  local tag
  tag="$(curl -sI -m 20 https://github.com/Just-Silver/opencode-hud/releases/latest | tr -d '\r' | sed -n 's/^[Ll]ocation:.*\/tag\/\(v[0-9.]*\)$/\1/p')"
  [[ -n "$tag" ]] || { echo "无法读取最新 Release（网络或跳转格式变了）" >&2; exit 1; }
  printf '%s' "$tag"
}

case "${1:-prepare}" in
  prepare)
    version="$(version_of "$plugin/update/version.ts")"
    latest="$(latest_tag)"; latest="${latest#v}"
    IFS=. read -r major minor patch <<<"$version"
    behind="$major.$minor.$((patch > 0 ? patch - 1 : 0))"
    echo "当前 HEAD 版本 $version；最新 Release $latest；测试安装将标记为 $behind"

    restore_version() { git -C "$root" checkout -- .opencode/plugins/opencode-hud/update/version.ts; }
    trap restore_version EXIT

    sed -i.bak "s/^export const VERSION = \"$version\"$/export const VERSION = \"$behind\"/" "$plugin/update/version.ts"
    rm -f "$plugin/update/version.ts.bak"
    bash "$root/scripts/build-desktop.sh" "$plugin" "$plugin/gui-experimental.js" >/dev/null

    mkdir -p "$target"
    cp -R "$plugin/." "$target/"
    restore_version
    trap - EXIT
    bash "$root/scripts/build-desktop.sh" "$plugin" "$plugin/gui-experimental.js" >/dev/null
    rm -f "$cache" "$apply_result"

    echo "已安装 $behind（内容 = 当前 HEAD）。"
    echo "下一步：HUD 出现「发现新版本 v$latest」后点它 →「更新」→「重启」。"
    echo "完成后运行：bash scripts/test-desktop-update.sh --verify"
    ;;

  --verify)
    latest="$(latest_tag)"; latest="${latest#v}"
    installed="$(version_of "$target/update/version.ts" 2>/dev/null || true)"
    echo "最新 Release : $latest"
    echo "已安装版本   : ${installed:-<缺失>}"
    echo "更新结果文件 : $(cat "$apply_result" 2>/dev/null || echo '<无>')"
    echo "事务容器     : $(find "$plugins_dir" -maxdepth 1 -type d -name '.opencode-hud-install-*' 2>/dev/null | wc -l | tr -d ' ')"
    echo "目录锁       : $([[ -d "$plugins_dir/.opencode-hud.lock" ]] && echo 存在 || echo 无)"
    if [[ "$installed" != "$latest" ]]; then
      echo "结论：尚未完成更新（安装仍是 $installed）。" >&2
      exit 1
    fi
    echo "结论：已到 $latest。"
    ;;

  --restore)
    latest="$(latest_tag)"; tmp="$(mktemp -d)"
    trap 'rm -rf "$tmp"' EXIT
    gh release download "$latest" --pattern "opencode-hud-$latest.tar.gz" --dir "$tmp" --clobber
    tar -xzf "$tmp/opencode-hud-$latest.tar.gz" -C "$tmp"
    mkdir -p "$target"
    cp -R "$tmp/opencode-hud/." "$target/"
    rm -f "$cache"
    echo "已恢复为 Release $latest。"
    ;;

  *)
    echo "未知参数：$1（可用 prepare / --verify / --restore）" >&2
    exit 2
    ;;
esac
