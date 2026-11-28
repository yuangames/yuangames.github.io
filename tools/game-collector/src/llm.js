// 正文撰写：OpenAI 兼容的 chat/completions。没配密钥或调用失败时退回模板，不中断整轮采集。
import { config, fallbackBody } from './config.js';
import { sanitizeText, hasForbidden } from './sanitize.js';

const system = [
  '你是中文游戏资讯站的编辑。根据给定的结构化资料写一篇中文游戏条目正文。',
  '要求：全部使用简体中文；标题层级从 ## 开始；不要写下载链接、种子、破解或绕过 DRM 的内容；',
  '不要逐字翻译外文简介；不要编造未提供的评测结论；可以基于事实做客观介绍与购买建议。',
  '只写一句话概览、这是什么游戏、配置需求三个小节，不要写获取方式或购买途径。',
  '禁止出现 emoji 表情，禁止使用「」『』等书名号；标点只用中文顿号、逗号、句号、冒号与破折号。',
  '长度控制在 300-600 个汉字。只输出正文 Markdown，不要 frontmatter。',
].join('');

export function llmAvailable() {
  return Boolean(config.llm.baseUrl && config.llm.apiKey && config.llm.model);
}

async function chat(prompt) {
  const base = config.llm.baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.llm.apiKey}`,
    },
    body: JSON.stringify({
      model: config.llm.model,
      temperature: 0.7,
      max_tokens: 1200,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(config.llm.timeoutMs),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== 'string') throw new Error('返回为空');
  return text.trim();
}

/** 生成正文；任何异常都落到模板，保证采集流程不因文案失败而中断。 */
export async function writeBody(game) {
  if (!llmAvailable()) {
    console.warn('[llm] 未配置 COLLECTOR_LLM_*，使用模板正文');
    return fallbackBody(game);
  }
  try {
    const facts = [
      `中文名：${game.nameCn}`,
      `英文名：${game.nameEn}`,
      `开发商：${game.developer || '未知'}`,
      `发行商：${game.publisher || '未知'}`,
      `发售：${game.releaseText || game.releaseYear || '未知'}`,
      `类型：${(game.genres ?? []).join(' / ') || '未知'}`,
      `平台：${(game.platforms ?? []).join(' / ') || 'PC'}`,
      game.pcRecommended?.length ? `推荐配置：${game.pcRecommended.join('；')}` : '',
      game.shortDescription ? `官方简介摘要：${game.shortDescription}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const draft = await chat(`游戏资料如下：\n${facts}`);
    // 提示词约束之外再机械清洗一次，双保险。
    return hasForbidden(draft) ? sanitizeText(draft) : draft;
  } catch (error) {
    console.warn(`[llm] 正文生成失败，退回模板：${error.message}`);
    return fallbackBody(game);
  }
}
