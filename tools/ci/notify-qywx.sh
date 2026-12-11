#!/usr/bin/env bash
set -euo pipefail

# 企业微信群机器人通知：两行纯文本，传输失败只影响本步，不影响工作流结论。
# 用法：notify-qywx.sh collect | deploy
# 有产出的采集由 deploy 统一汇报数据量与部署结果；无变更与失败由采集器自报。

MODE="${1:-}"
WEBHOOK="$(printf '%s' "${QYWX_WEBHOOK_URL:-}" | tr -d '[:space:]')"
BASE_URL="${GITHUB_SERVER_URL:-https://github.com}/${GITHUB_REPOSITORY:-}"
RUN_URL="${BASE_URL}/actions/runs/${GITHUB_RUN_ID:-}"

# 1. 未配置密钥时只警告不失败，避免还没接通知的仓库每次运行都红叉。
if [[ -z "${WEBHOOK}" ]]; then
  echo '::warning::QYWX_WEBHOOK_URL 未配置，跳过推送'
  exit 0
fi

# 2. jq 负责组装 JSON 与校验响应，缺失时报错而不是静默跳过，避免通知悄悄停摆。
if ! command -v jq >/dev/null 2>&1; then
  echo '::error::缺少 jq，无法组装请求' >&2
  exit 1
fi

send() {
  local content="$1" payload response code body errcode
  # 1. 用 jq 组装 JSON，避免手工拼接换行与引号。
  payload="$(jq -cn --arg content "${content}" '{msgtype:"text",text:{content:$content}}')"
  # 2. 丢弃 curl 的 stderr：报错文本可能带完整 URL，而 URL 里含机器人密钥。
  response="$(curl -sS -X POST -H 'Content-Type: application/json' \
    --data-binary "${payload}" -w $'\n%{http_code}' "${WEBHOOK}" 2>/dev/null || true)"
  if [[ "${response}" != *$'\n'* ]]; then
    echo '::error::企业微信推送失败：无法连接 webhook' >&2
    return 1
  fi
  code="${response##*$'\n'}"
  body="${response%$'\n'*}"
  if [[ "${code}" != "200" ]]; then
    echo "::error::企业微信推送失败：HTTP ${code}" >&2
    return 1
  fi
  # 3. 企业微信以 errcode 表达业务失败，HTTP 200 不代表推送成功。
  errcode="$(printf '%s' "${body}" | jq -r '.errcode // empty' 2>/dev/null || true)"
  if [[ "${errcode}" != "0" ]]; then
    echo "::error::企业微信推送被拒绝：${body:0:120}" >&2
    return 1
  fi
  echo '企业微信推送成功'
}

# 步骤没有 id 就不会出现在 steps 上下文，失败步骤名只能问 API 要。
failing_step() {
  local payload name
  payload="$(gh api "repos/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}/jobs" 2>/dev/null)" || true
  # 1. gh 失败时可能把错误体写到 stdout，交给 jq 解析自然落空。
  name="$(printf '%s' "${payload}" | jq -r '[.jobs[].steps[] | select(.conclusion == "failure") | .name][0] // "未知步骤"' 2>/dev/null)" || true
  printf '%s' "${name:-未知步骤}"
}

case "${MODE}" in
  collect)
    # 1. 演练不落盘，不产生数据，保持安静。
    if [[ "${DRY_RUN:-}" == "true" ]]; then
      echo '演练模式，跳过推送'
      exit 0
    fi
    if [[ -z "${LABEL:-}" ]]; then
      echo '::warning::缺少 LABEL，跳过推送'
      exit 0
    fi
    if [[ "${JOB_STATUS:-}" == "success" ]]; then
      # 2. HEAD 没变说明本轮没有提交；连续空闲轮次单独说明原因，普通无变更保持安静文案。
      if [[ "$(git rev-parse HEAD)" == "${HEAD_BEFORE:-}" ]]; then
        if [[ "${IDLE_STREAK:-0}" =~ ^[1-9][0-9]*$ ]]; then
          send "${LABEL}：连续 ${IDLE_STREAK} 轮无产出，选品池缺来源"$'\n'"$(date -u -d '+8 hours' +'%Y-%m-%d %H:%M')" || true
        else
          send "${LABEL}：无变更，未推送"$'\n'"$(date -u -d '+8 hours' +'%Y-%m-%d %H:%M')" || true
        fi
      fi
      exit 0
    fi
    # 3. 失败一律播报，否则从群里看不出是没跑还是跑挂了。
    send "${LABEL}：失败于 $(failing_step)"$'\n'"${RUN_URL}" || true
    ;;

  deploy)
    # 1. 非采集提交（如反馈流程的状态提交）不进通知链路。
    COMMIT_MESSAGE="${COMMIT_MESSAGE:-}"
    case "${COMMIT_MESSAGE}" in
      "collect(games)"*) LABEL='游戏采集' ;;
      "collect(mods)"*) LABEL='MOD 采集' ;;
      "collect(modifiers)"*) LABEL='修改器采集' ;;
      "collect(guides)"*) LABEL='攻略采集' ;;
      *) echo '非采集提交，跳过推送'; exit 0 ;;
    esac
    ADDED="${ADDED:-0}"
    UPDATED="${UPDATED:-0}"
    # 2. 构建失败时部署作业被跳过，页面没有更新，只说构建。
    if [[ "${BUILD_RESULT:-}" != "success" ]]; then
      send "${LABEL}：构建失败"$'\n'"${RUN_URL}" || true
      exit 0
    fi
    if [[ "${DEPLOY_RESULT:-}" == "success" && -n "${PAGE_URL:-}" ]]; then
      send "${LABEL}：新增 ${ADDED}，更新 ${UPDATED}，部署成功"$'\n'"${PAGE_URL}" || true
      exit 0
    fi
    send "${LABEL}：新增 ${ADDED}，更新 ${UPDATED}，部署失败"$'\n'"${RUN_URL}" || true
    ;;

  *)
    echo '::error::用法：notify-qywx.sh collect|deploy' >&2
    exit 1
    ;;
esac
