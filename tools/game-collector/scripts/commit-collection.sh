#!/usr/bin/env bash
set -euo pipefail

# Validate before any Git operation or local commit; never fall back to GITHUB_TOKEN.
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
mkdir -p site/src/content/articles site/src/assets/games
git add -- site/src/content/articles site/src/assets/games site/src/data/game-index.json \
  tools/game-collector/state.json tools/game-collector/data/name-map.json \
  tools/game-collector/data/game-list.json tools/game-collector/data/coming-soon.json
if git diff --cached --quiet; then
  echo '没有变更，跳过提交'
  exit 0
fi
git commit -m 'collect(games): 自动采集游戏条目'

# Keep credentials out of URLs and logs. A failed PAT push fails the workflow.
AUTH="$(printf 'x-access-token:%s' "${TOKEN}" | base64 | tr -d '\n')"
push_with_pat() {
  git -c "http.extraHeader=Authorization: Basic ${AUTH}" "$@"
}

if ! push_with_pat push origin HEAD:main; then
  echo '远端 main 已前进，先同步再重推' >&2
  if ! push_with_pat fetch --no-tags origin main; then
    echo '::error::PAT 同步远端 main 失败，工作流失败；不会回退 GITHUB_TOKEN' >&2
    exit 1
  fi
  # 冲突时以远端为准：远端通常已包含同源采集结果，保留远端可避免 state 回退与重复发布。
  git rebase -X ours origin/main
  if ! push_with_pat push origin HEAD:main; then
    echo '::error::PAT 同步后重推仍失败，工作流失败；不会回退 GITHUB_TOKEN' >&2
    exit 1
  fi
fi
