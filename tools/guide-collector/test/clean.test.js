// 清洗测试：原句保留、站名/链接/水印剥离、结构转换，全部离线。
import test from 'node:test';
import assert from 'node:assert/strict';

import { cleanHtmlToMarkdown, countChars, countH2, extractH2Titles } from '../src/clean.js';
import { stripNoiseText, findResidualNoise } from '../src/filters.js';

test('清洗保留原文句子措辞，只删标记', () => {
  const out = cleanHtmlToMarkdown('<p>玩家需要在宁姆格福收集地图碎片，然后挑战城寨的骑士。</p>');
  assert.equal(out.markdown, '玩家需要在宁姆格福收集地图碎片，然后挑战城寨的骑士。');
});

test('剥离六种渠道站名及其变体（含大小写）', () => {
  const html =
    '<p>本文转载自游民星空，原载于 gamersky，另见 GAMERSKY、3DMGAME、3dmgame、游侠网、ali213、17173、电玩巴士、tgbus、TapTap社区、taptap。</p>';
  const out = cleanHtmlToMarkdown(html);
  for (const name of ['游民星空', 'gamersky', '3DMGAME', '3dmgame', '游侠网', 'ali213', '17173', '电玩巴士', 'tgbus', 'TapTap']) {
    assert.ok(!out.markdown.toLowerCase().includes(name.toLowerCase()), `仍残留 ${name}`);
  }
  assert.deepEqual(findResidualNoise(out.markdown), []);
});

test('所有 <a> 链接被解包成纯文字，href 不残留', () => {
  const out = cleanHtmlToMarkdown(
    '<p>卡关时查看<a href="https://www.gamersky.com/x">关卡难点</a>与<a href="https://3dmgame.com/y">Boss 打法</a>。</p>',
  );
  assert.match(out.markdown, /关卡难点/);
  assert.match(out.markdown, /Boss 打法/);
  assert.ok(!/https?:\/\/|gamersky|3dmgame/.test(out.markdown));
});

test('水印文本与版权角标整段删除', () => {
  const html = [
    '<p>正文第一句保留。</p>',
    '<p>本文版权归游民星空所有，未经许可禁止转载。责任编辑：张三。原标题：某攻略。来源：3DMGAME。</p>',
    '<p>© 2026 游侠网</p>',
  ].join('');
  const out = cleanHtmlToMarkdown(html);
  assert.match(out.markdown, /正文第一句保留。/);
  assert.ok(!/版权|责任编辑|原标题|©|copyright/i.test(out.markdown));
});

test('源站图片一律丢弃（配图走 Steam 官方素材）', () => {
  const out = cleanHtmlToMarkdown('<p>截图：</p><img src="https://img.gamersky.com/a.jpg" alt="x"><p>后续。</p>');
  assert.ok(!/img\.gamersky|\[.*\]\(/.test(out.markdown));
  assert.match(out.markdown, /后续。/);
});

test('结构转换：h2/h3、列表、粗体、引用、分隔线', () => {
  const html = [
    '<h2>第一章 开局</h2>',
    '<ul><li>先拿地图</li><li>再打 Boss</li></ul>',
    '<ol><li>第一步</li></ol>',
    '<p><strong>重点</strong>与<em>提示</em></p>',
    '<blockquote>引用一句话</blockquote>',
    '<hr>',
  ].join('');
  const out = cleanHtmlToMarkdown(html);
  assert.match(out.markdown, /^## 第一章 开局$/m);
  assert.match(out.markdown, /^- 先拿地图$/m);
  assert.match(out.markdown, /^1\. 第一步$/m);
  assert.match(out.markdown, /\*\*重点\*\*/);
  assert.match(out.markdown, /\*提示\*/);
  assert.match(out.markdown, /^> 引用一句话$/m);
  assert.match(out.markdown, /^---$/m);
});

test('countH2 / extractH2Titles / countChars 行为稳定', () => {
  const md = '## 甲\n\n正文\n\n### 子节\n\n## 乙';
  assert.equal(countH2(md), 2);
  assert.deepEqual(extractH2Titles(md), ['甲', '乙']);
  // countChars 去掉 Markdown 标记，但保留标题文字。
  assert.equal(countChars('## 标题\n\n你好'), 4);
  assert.equal(countChars('你好'), 2);
});

test('过滤词表可配置：调用方自带站名同样剥离', () => {
  const out = cleanHtmlToMarkdown('<p>本文来自测试站点，转载请注明出处。</p>', {
    siteNames: ['测试站点'],
    watermarks: [],
  });
  assert.ok(!out.markdown.includes('测试站点'));
  assert.match(out.markdown, /本文来自/);
});

test('stripNoiseText 对空输入安全', () => {
  assert.equal(stripNoiseText(null), '');
  assert.equal(stripNoiseText(undefined), '');
  assert.equal(stripNoiseText('正常句子'), '正常句子');
});
