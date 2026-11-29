import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDescription } from '../src/description.js';

test('Markdown 标题、列表与链接被清洗成中文段落', () => {
  const source = [
    '# 影之刃零 BOSS挑战与60场连战',
    '',
    '通关之后还想挑战 Boss，又不想重新跑一遍剧情？这个模组可以让你通过铃铛进入挑战场地。',
    '',
    '## 模组功能',
    '',
    '- **剧情 Boss 连战**：按顺序挑战60场 Boss。',
    '- **随机 Boss 连战**：从60场战斗中随机抽取。',
    '',
    '来源：[NexusMods](https://www.nexusmods.com/) | 作者：A100N',
  ].join('\n');
  const { paragraphs, error } = cleanDescription(source);
  assert.equal(error, '');
  assert.ok(paragraphs.length >= 4);
  assert.ok(paragraphs.some((paragraph) => paragraph.includes('通关之后还想挑战 Boss')));
  assert.ok(paragraphs.some((paragraph) => paragraph.includes('剧情 Boss 连战：按顺序挑战60场 Boss')));
  assert.ok(!paragraphs.some((paragraph) => paragraph.startsWith('#')));
  assert.ok(!paragraphs.some((paragraph) => paragraph.includes('**')));
  assert.ok(!paragraphs.some((paragraph) => paragraph.includes('http')));
});

test('HTML 内容按块级标签分段并去除标签', () => {
  const { paragraphs, error } = cleanDescription(
    '<div><p>第一段：调整任务奖励。</p><p>第二段：支持游戏内设置。</p></div><script>alert(1)</script>',
  );
  assert.equal(error, '');
  assert.deepEqual(paragraphs, ['第一段：调整任务奖励。', '第二段：支持游戏内设置。']);
});

test('下载地址与下载引导段落被清理', () => {
  const source = [
    '本模组修改所有任务的奖励数值。',
    '',
    '### 原址：https://www.nexusmods.com/witcher3/mods/7268',
    '',
    '下载地址：https://pan.baidu.com/s/abc',
    '',
    '欢迎购买赞助。',
  ].join('\n');
  const { paragraphs, error } = cleanDescription(source);
  assert.equal(error, '');
  assert.deepEqual(paragraphs, ['本模组修改所有任务的奖励数值。']);
});

test('空白内容返回 empty 错误', () => {
  assert.equal(cleanDescription('').error, 'empty');
  assert.equal(cleanDescription('   \n\n  ').error, 'empty');
});

test('纯 URL 段落不算简介', () => {
  const { paragraphs, error } = cleanDescription('https://example.com/mod\nhttps://example.com/other');
  assert.equal(error, 'empty');
  assert.deepEqual(paragraphs, []);
});
