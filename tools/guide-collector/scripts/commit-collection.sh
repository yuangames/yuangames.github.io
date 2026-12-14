#!/usr/bin/env bash
set -euo pipefail

# 与游戏采集脚本同构：先校验令牌，再做任何 Git 操作或本地提交；绝不回退 GITHUB_TOKEN。
TOKEN="$(printf '%s' "${PUSH_TOKEN:-}" | tr -d '[:space:]')"
if [[ -z "${TOKEN}" ]]; then
  echo '::error::COLLECTOR_PUSH_TOKEN 缺失，无法推送并触发部署' >&2
  exit 1
fi
if [[ ! "${TOKEN}" =~ ^(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})$ ]]; then
  echo '::error::COLLECTOR_PUSH_TOKEN 格式非法，应为 ghp_ 或 github_pat_ PAT' >&2
  exit 1
fi

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
# 首次运行时素材目录还不存在，pathspec 会致命退出；先确保目录存在。
mkdir -p site/src/content/articles site/src/assets/guides
# -- 之后是路径而非选项，避免与分支名或未来 git 选项混淆。
git add -- site/src/content/articles site/src/assets/guides \
  tools/guide-collector/state.json tools/guide-collector/data/picks.json
if git diff --cached --quiet; then
  echo '没有变更，跳过提交'
  exit 0
fi
git commit -m 'collect(guides): 自动采集攻略'

# 用 Authorization 头而非把令牌拼进 URL：彻底绕开 URL 解析，且不落盘任何凭据文件。
AUTH="$(printf 'x-access-token:%s' "${TOKEN}" | base64 | tr -d '\n')"
push_with_pat() {
  git -c "http.extraHeader=Authorization: Basic ${AUTH}" "$@"
}

# 并发采集器可能已先推：先直推，被拒则同步远端后重推，避免整轮采集白跑。
if ! push_with_pat push origin HEAD:main; then
  echo '远端 main 已前进，先同步再重推' >&2
  if ! push_with_pat fetch --no-tags origin main; then
    echo '::error::PAT 同步远端 main 失败：本轮攻略未发布' >&2
    exit 1
  fi
  # rebase 语境下 --ours 指被同步进来的 origin/main：冲突保留远端，避免 state 回退与重复发布。
  if ! git rebase -X ours origin/main; then
    echo '::error::rebase 冲突无法自动解决：本轮攻略未发布' >&2
    exit 1
  fi
  if ! push_with_pat push origin HEAD:main; then
    echo '::error::PAT 同步后重推仍失败：本轮攻略未发布' >&2
    exit 1
  fi
fi
