# 04 GitHub Actions 定时工作流

Status: resolved

Type: task

## 内容

- 新增 `.github/workflows/collect.yml`：每日定时 + `workflow_dispatch`；检出 → 装依赖 → 采集 → 有变更则提交推送 → 复用 `deploy.yml`。
- `permissions: contents: write`，`concurrency` 防并发，失败输出诊断。

## 验收

- 手动触发跑通；无变更时不产生空提交。
