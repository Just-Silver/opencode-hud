#!/usr/bin/env bash
# 用途：在「加载本仓库源码」与「加载全局安装」之间切换。
# 源码模式用于开发期实时看 UI；安装模式用于验证自更新的下载与落位。
#
# 用法：
#   bash scripts/dev-mode.sh on [--no-build] [--restart]
#   bash scripts/dev-mode.sh off [--restart]
#   bash scripts/dev-mode.sh status
#
# on：把全局 plugins/opencode-hud 备份到 <配置根>/backups（插件发现目录之外），
#     在全局 opencode.json 的 plugins 追加本仓库绝对路径（幂等，修改前备份配置）。
# off：移除配置项，把最近一次备份移回，并清掉更新检查/待应用/上次结果三个缓存。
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

config_root="$(global_config_dir)"
config="$config_root/opencode.json"
plugins_dir="$config_root/plugins"
target="$plugins_dir/opencode-hud"
backups_dir="$config_root/backups"
state="$backups_dir/opencode-hud-dev.json"
data="$(data_dir)"

# 配置里必须写宿主的原生路径；bash 自己的 /d/... 形式宿主读不懂
if command -v cygpath >/dev/null 2>&1; then
  entry="$(cygpath -m "$plugin")"
else
  entry="$plugin"
fi

die() {
  printf '%s\n' "$*" >&2
  exit 1
}

stamp() { date +%Y%m%d-%H%M%S; }

version_of() {
  sed -n 's/^export const VERSION = "\(.*\)"$/\1/p' "$1" 2>/dev/null | head -n1 || true
}

# 只改全局 opencode.json 的 plugins 数组；不新建、不改 jsonc（会丢注释）
json_edit() {
  node - "$1" "$config" "$entry" <<'NODE'
const fs = require("fs")
const [cmd, configPath, entry] = process.argv.slice(2)
const raw = fs.readFileSync(configPath, "utf8")
let cfg
try {
  cfg = JSON.parse(raw)
} catch (error) {
  console.error("无法解析 " + configPath + "：" + error.message)
  process.exit(3)
}
if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) {
  console.error("配置根不是对象：" + configPath)
  process.exit(3)
}
if (cfg.plugins !== undefined && !Array.isArray(cfg.plugins)) {
  console.error("plugins 不是数组，拒绝改写：" + configPath)
  process.exit(3)
}
const list = Array.isArray(cfg.plugins) ? cfg.plugins : []
const norm = (value) => (typeof value === "string" ? value.replace(/\\/g, "/").replace(/\/+$/, "") : "")
const same = (value) => {
  const a = norm(value)
  const b = norm(entry)
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b
}
const hit = list.some(same)
if (cmd === "has") process.exit(hit ? 0 : 1)
if (cmd === "add" && hit) { console.log("unchanged"); process.exit(0) }
if (cmd === "remove" && !hit) { console.log("unchanged"); process.exit(0) }
if (cmd === "add") {
  list.push(entry)
  cfg.plugins = list
} else if (cmd === "remove") {
  const next = list.filter((value) => !same(value))
  if (next.length > 0) cfg.plugins = next
  else delete cfg.plugins
} else {
  console.error("未知的配置操作：" + cmd)
  process.exit(2)
}
fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + "\n", "utf8")
console.log("changed")
NODE
}

state_backup_path() {
  [ -f "$state" ] || return 0
  node -e 'try{const fs=require("fs");const j=JSON.parse(fs.readFileSync(process.argv[1],"utf8"));process.stdout.write(String(j.backup||""))}catch{}' "$state"
}

# 不依赖 GNU/BSD 差异的 mtime 排序：ls -dt 在两边都可用。
# 跳过 replaced：那是切换时另存的现有安装，不是开发前备份。
latest_backup() {
  [ -d "$backups_dir" ] || return 0
  local path
  while IFS= read -r path; do
    [ -n "$path" ] || continue
    case "$(basename "$path")" in
      opencode-hud-replaced-*) continue ;;
    esac
    printf '%s' "${path%/}"
    return 0
  done <<EOF
$(ls -1dt "$backups_dir"/opencode-hud-*/ 2>/dev/null || true)
EOF
}

# 不用 find：从 pwsh 直接 `bash script` 时 PATH 里可能先命中 Windows 的 find.exe（不支持 -maxdepth）
count_containers() {
  local count=0 dir
  for dir in "$plugins_dir"/.opencode-hud-install-*/; do
    [ -d "$dir" ] && count=$((count + 1))
  done
  printf '%s' "$count"
}

restart_service() {
  if command -v opencode2 >/dev/null 2>&1; then
    echo "重启后台服务（当前会话会短暂断开）"
    opencode2 service restart >/dev/null 2>&1 || echo "警告：服务重启失败，请手工重启 OpenCode"
  else
    echo "警告：找不到 opencode2，请手工重启 OpenCode"
  fi
}

print_verify_hint() {
  echo "核对：bash scripts/dev-mode.sh status"
  echo "TUI / 桌面窗口需重启一次才换源。"
}

ensure_plugin() {
  [ -f "$plugin/tui.tsx" ] || die "仓库插件目录不完整：$plugin/tui.tsx 不存在"
}

build_desktop() {
  command -v bun >/dev/null 2>&1 || die "需要 bun 才能构建桌面 bundle；可加 --no-build 跳过"
  echo "构建桌面 bundle：.opencode/plugins/opencode-hud/gui-experimental.js"
  bash "$root/scripts/build-desktop.sh" "$plugin" "$plugin/gui-experimental.js" >/dev/null
}

cmd_on() {
  local build=1 restart=0
  for arg in "$@"; do
    case "$arg" in
      --no-build) build=0 ;;
      --restart) restart=1 ;;
      *) die "未知参数：$arg" ;;
    esac
  done

  ensure_plugin
  [ -f "$config" ] || die "找不到全局配置：$config（脚本只编辑 opencode.json，不新建；只有 opencode.jsonc 时请手工把 $entry 加进 plugins）"

  # 先构建，失败时还没动全局安装
  if [ "$build" -eq 1 ]; then build_desktop; fi

  mkdir -p "$backups_dir"
  local backup=""
  if [ -f "$state" ]; then
    backup="$(state_backup_path)"
    [ -n "$backup" ] && [ -d "$backup" ] || backup=""
  fi
  # 没有状态记录时沿用已有的同名备份（例如手工切过一次），避免 off 时无可恢复
  if [ -z "$backup" ]; then backup="$(latest_backup)"; fi

  if [ -d "$target" ]; then
    if [ -n "$backup" ]; then
      # 已有开发前备份：这次多出来的安装另存，不能覆盖备份记录
      local replaced="$backups_dir/opencode-hud-replaced-$(stamp)"
      mv "$target" "$replaced"
      echo "现有全局安装已另存：$replaced"
    else
      local version name
      version="$(version_of "$target/update/version.ts")"; version="${version:-unknown}"
      name="opencode-hud-$version-$(stamp)"
      backup="$backups_dir/$name"
      local n=1
      while [ -e "$backup" ]; do backup="$backups_dir/$name-$n"; n=$((n + 1)); done
      mv "$target" "$backup"
      echo "已备份全局安装：$target -> $backup"
    fi
  elif [ -z "$backup" ]; then
    echo "全局插件目录本来就不存在，无备份可做。"
  fi

  if [ -f "$config" ]; then
    if ! json_edit has; then
      cp "$config" "$backups_dir/opencode.json.$(stamp).bak"
      json_edit add >/dev/null
      echo "已在 $config 的 plugins 中加入：$entry"
    else
      echo "配置已经指向本仓库，无需修改：$entry"
    fi
  fi

  node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1], JSON.stringify({backup:process.argv[2],entry:process.argv[3],config:process.argv[4],at:Date.now()},null,2)+"\n")' \
    "$state" "$backup" "$entry" "$config"

  echo "已切到源码模式。"
  echo "提示：源码模式下安装更新不会落位，测更新前先 bash scripts/dev-mode.sh off。"
  print_verify_hint
  if [ "$restart" -eq 1 ]; then restart_service; fi
}

cmd_off() {
  local restart=0
  for arg in "$@"; do
    case "$arg" in
      --restart) restart=1 ;;
      *) die "未知参数：$arg" ;;
    esac
  done

  local backup=""
  backup="$(state_backup_path)"
  if [ -z "$backup" ] || [ ! -d "$backup" ]; then backup="$(latest_backup)"; fi
  mkdir -p "$backups_dir"

  if [ -f "$config" ] && json_edit has; then
    cp "$config" "$backups_dir/opencode.json.$(stamp).bak"
    json_edit remove >/dev/null
    echo "已从 $config 移除仓库路径：$entry"
  else
    echo "配置未指向本仓库，跳过配置修改。"
  fi

  if [ -n "$backup" ] && [ -d "$backup" ]; then
    if [ -e "$target" ]; then
      local replaced="$backups_dir/opencode-hud-replaced-$(stamp)"
      mv "$target" "$replaced"
      echo "现有全局安装已另存：$replaced"
    fi
    mkdir -p "$plugins_dir"
    mv "$backup" "$target"
    echo "已恢复全局安装：$backup -> $target（v$(version_of "$target/update/version.ts")）"
  elif [ -d "$target" ]; then
    echo "没有开发前的备份；全局安装保持现状：$target"
  else
    echo "警告：既没有备份也没有全局安装，宿主会加载不到插件。" >&2
  fi

  rm -f "$state"

  local cleared=0
  for name in update-check.json pending-update.json update-apply.json; do
    if [ -e "$data/$name" ]; then
      rm -f "$data/$name"
      echo "已删除更新状态：$data/$name"
      cleared=1
    fi
  done
  [ "$cleared" -eq 1 ] || echo "更新状态缓存本来就不存在。"

  local containers
  containers="$(count_containers)"
  if [ "$containers" != "0" ]; then
    echo "警告：plugins 下还有 $containers 个安装事务容器（可能含唯一旧版），本脚本不自动删除。"
  fi

  echo "已切回安装模式。下一步可直接测更新：bash scripts/test-desktop-update.sh"
  print_verify_hint
  if [ "$restart" -eq 1 ]; then restart_service; fi
}

cmd_status() {
  echo "仓库插件   : $plugin（v$(version_of "$plugin/update/version.ts")）"
  if [ -f "$config" ] && json_edit has; then
    echo "配置项     : 已指向本仓库"
  else
    echo "配置项     : 未指向本仓库"
  fi
  if [ -d "$target" ]; then
    echo "全局安装   : $target（v$(version_of "$target/update/version.ts")）"
  else
    echo "全局安装   : 无"
  fi
  local backup
  backup="$(state_backup_path)"
  if [ -z "$backup" ]; then backup="$(latest_backup)"; fi
  if [ -n "$backup" ]; then echo "开发前备份 : $backup"; else echo "开发前备份 : 无（或不在 dev 状态）"; fi
  echo "更新状态   :"
  local found=0
  for name in update-check.json pending-update.json update-apply.json; do
    if [ -e "$data/$name" ]; then echo "  $data/$name"; found=1; fi
  done
  [ "$found" -eq 0 ] && echo "  （无）"
  local containers
  containers="$(count_containers)"
  echo "事务容器   : $containers"

  if command -v opencode2 >/dev/null 2>&1; then
    echo "服务报告   :"
    # Git Bash 会把 /api/plugin 当成路径改写，必须关掉参数转换
    MSYS_NO_PATHCONV=1 opencode2 api GET /api/plugin 2>/dev/null | node -e '
let s = ""
process.stdin.on("data", (d) => { s += d }).on("end", () => {
  try {
    const list = (JSON.parse(s).data || []).filter((p) => p.id === "opencode-hud")
    if (list.length === 0) { console.log("  （未报告 opencode-hud）"); return }
    for (const p of list) {
      const src = p.source || {}
      console.log("  " + (p.state && p.state.status) + "  " + (src.path || src.target || src.type))
    }
  } catch { console.log("  （无法解析 /api/plugin）") }
})' || true
  fi
}

case "${1:-}" in
  on) shift; cmd_on "$@" ;;
  off) shift; cmd_off "$@" ;;
  status) cmd_status ;;
  *)
    echo "用法：" >&2
    echo "  bash scripts/dev-mode.sh on [--no-build] [--restart]" >&2
    echo "  bash scripts/dev-mode.sh off [--restart]" >&2
    echo "  bash scripts/dev-mode.sh status" >&2
    exit 2
    ;;
esac
