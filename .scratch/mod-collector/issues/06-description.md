# 06: 简介清洗与翻译

**What to build:** 生成 mod 中文简介——中文源清洗后直接采用，外文源 LLM 翻译并标注来源。

**Blocked by:** 03

**Status:** ready-for-agent

- [ ] 中文源：去广告/按钮/下载引导文字，保留段落结构
- [ ] 外文源：LLM 完整翻译，写入 `descriptionParagraphs` 与 `descriptionSourceUrl`
- [ ] 页面标注来源 URL，翻译标注「自动翻译」
- [ ] 简介为空或异常超长时进入人工复核，不静默截断
