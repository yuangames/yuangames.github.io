#!/usr/bin/env bash
set -euo pipefail

# 用显式 PAT 把反馈流程产物推上 main。凭据只走 Authorization 头，不进 URL、不进日志。
# 用法：push-files.sh <文件>...
TOKEN="$(printf '%s' "${PUSH_TOKEN:-}" | tr -d '[:space:]')"
if [[ -z "${TOKEN}" ]]; then
  echo '::error::PUSH_TOKEN 缺失，无法推送反馈流程产物' >&2
  exit 1
fi
if [[ ! "${TOKEN}" =~ ^(ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{82})$ ]]; then
  echo '::error::PUSH_TOKEN 格式非法，应为 ghp_ 或 github_pat_ PAT' >&2
  exit 1
fi
if [[ "$#" -eq 0 ]]; then
  echo '::error::未指定要推送的文件' >&2
  exit 1
fi

git config user.name 'github-actions[bot]'
git config user.email '41898282+github-actions[bot]@users.noreply.github.com'
git add -- "$@"
if git diff --cached --quiet; then
  echo '没有变更，跳过提交'
  exit 0
fi
git commit -m 'feedback: 更新反馈处理状态'

AUTH="$(printf 'x-access-token:%s' "${TOKEN}" | base64 | tr -d '\n')"
push_with_pat() {
  git -c "http.extraHeader=Authorization: Basic ${AUTH}" "$@"
}

if ! push_with_pat push origin HEAD:main; then
  echo '远端 main 已前进，先同步再重推' >&2
  if ! push_with_pat fetch --no-tags origin main; then
    echo '::error::PAT 同步远端 main 失败，工作流失败' >&2
    exit 1
  fi
  git rebase origin/main
  if ! push_with_pat push origin HEAD:main; then
    echo '::error::PAT 同步后重推仍失败，工作流失败' >&2
    exit 1
  fi
fi
