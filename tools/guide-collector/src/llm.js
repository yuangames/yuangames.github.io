// LLM 元数据：只生成 deck / tags / heroAlt 与分节标题规范化，绝不改写正文句子。
// 密钥缺失或调用失败一律回退模板文本，采集流程不中断。
import { config } from './config.js';

const SYSTEM = [
  '你是中文游戏站的攻略编辑。只输出 JSON，不要输出解释文字。',
  '根据游戏资料与既有分页章节标题，生成：deck（1-2 句中文导语）、tags（3-6 个标签）、heroAlt（封面图替代文本）、headings（逐条规范化后的分页章节标题数组）。',
  '硬性要求：不得改写、扩写或翻译正文句子；headings 数量必须与输入的 titles 数量一致，按原顺序一一对应，只做去站名、去标点、去多余空白这类规范化。',
].join('\n');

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
      temperature: 0.4,
      max_tokens: 800,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: SYSTEM },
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

/** 从模型回复里抠出 JSON：容忍 ```json 包裹与前后废话。 */
function parseJsonReply(text) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('返回里没有 JSON 对象');
  return JSON.parse(candidate.slice(start, end + 1));
}

const asString = (value) => (typeof value === 'string' ? value.trim() : '');
const asList = (value) =>
  [...new Set((Array.isArray(value) ? value : []).map(asString).filter(Boolean))].slice(0, 8);

/** 确定性的标题规范化兜底：去站名水印、折叠空白、去首尾装饰标点。 */
export function normalizeHeading(title) {
  return String(title ?? '')
    .replace(/^#{1,6}\s+/, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .trim()
    .replace(/[：:。\-–—]+$/, '')
    .trim();
}

const fallbackMeta = ({ title, meta }) => ({
  deck: `${title}全流程图文攻略：按关卡顺序整理的路线、解谜与 Build 要点，配图为 Steam 官方实机素材。`,
  tags: [...new Set([...(meta.genres ?? []).slice(0, 3), '攻略', '全流程攻略'])],
  heroAlt: `${title} Steam 官方封面素材`,
  headings: [],
});

/**
 * 生成系列元数据。任何异常都落回模板。
 * @param {{title:string, meta?:object, headings?:string[]}} params
 * @param {Function} [deps.chat] 可注入的对话函数，便于离线测试。
 */
export async function generateMeta({ title, meta = {}, headings = [] }, deps = {}) {
  const fallback = () => {
    console.warn('[llm] 未配置 COLLECTOR_LLM_* 或调用失败，元数据回退模板');
    return fallbackMeta({ title, meta });
  };

  const talk = deps.chat ?? (llmAvailable() ? chat : null);
  if (!talk) return fallback();
  try {
    const facts = [
      `游戏：${title}`,
      meta.nameEn ? `英文名：${meta.nameEn}` : '',
      meta.developer ? `开发商：${meta.developer}` : '',
      meta.publisher ? `发行商：${meta.publisher}` : '',
      meta.releaseDate ? `发售：${meta.releaseDate}` : '',
      (meta.genres ?? []).length ? `类型：${meta.genres.join(' / ')}` : '',
      headings.length ? `既有分页章节标题（按顺序，共 ${headings.length} 条）：\n${headings.map((h, i) => `${i + 1}. ${h}`).join('\n')}` : '',
    ]
      .filter(Boolean)
      .join('\n');
    const reply = await talk(facts);
    const parsed = parseJsonReply(reply);
    const normalizedHeadings = asList(parsed.headings);
    return {
      deck: asString(parsed.deck) || fallbackMeta({ title, meta }).deck,
      tags: asList(parsed.tags).length ? asList(parsed.tags) : fallbackMeta({ title, meta }).tags,
      heroAlt: asString(parsed.heroAlt) || fallbackMeta({ title, meta }).heroAlt,
      // 数量对不上就整体丢弃，避免错位替换正文标题。
      headings:
        normalizedHeadings.length === headings.length ? normalizedHeadings : headings.map(normalizeHeading),
    };
  } catch (error) {
    console.warn(`[llm] 元数据生成失败，回退模板：${error.message}`);
    return fallback();
  }
}
