#!/usr/bin/env bash
set -euo pipefail

# 幂等创建反馈流程所需标签：已存在时用 --force 更新，不报错。
ensure_label() {
  local name="$1" color="$2" description="$3"
  gh label create "$name" --force --color "$color" --description "$description"
}

ensure_label "feedback" "0366d6" "反馈入口提交的反馈条目"
ensure_label "feedback:processing" "fbca04" "反馈处理中"
ensure_label "feedback:queued" "bfdadc" "反馈已排队，等待每日补跑"
ensure_label "feedback:done" "1a7f37" "反馈已处理"
ensure_label "feedback:failed" "d73a4a" "反馈处理失败"
ensure_label "feedback:skipped" "6a737d" "反馈已跳过"
