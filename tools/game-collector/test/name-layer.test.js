import test from 'node:test';
import assert from 'node:assert/strict';
import { chineseName, pickMappingName } from '../src/index.js';

const mappingEntry = (overrides = {}) => ({
  appid: '1',
  nameEn: 'Example',
  nameCn: '映射名',
  nameCnSource: 'steam',
  delisted: false,
  ...overrides,
});

const mapping = (games) => ({ updatedAt: '2026-11-30', games });

const emptyDeps = {
  lookupWiki: async () => '',
  llmCandidates: async () => [],
  translateName: async () => '',
};

const never = (label) => () => {
  throw new Error(`不应到达 ${label}`);
};

test('Steam 官方名优先于任何映射', async () => {
  const result = await chineseName(
    { nameCn: '官方中文名', nameEn: 'Example' },
    {},
    undefined,
    mapping([mappingEntry()]),
    { lookupWiki: never('wiki'), llmCandidates: never('llm'), translateName: never('translator') },
  );
  assert.equal(result.nameCn, '官方中文名');
  assert.equal(result.source, 'steam');
});

test('无官方名时命中映射可信名', async () => {
  const result = await chineseName(
    { nameCn: 'Example', nameEn: 'Example' },
    {},
    undefined,
    mapping([mappingEntry({ nameCn: '映射中文名', nameCnSource: 'steam' })]),
    emptyDeps,
  );
  assert.equal(result.nameCn, '映射中文名');
  assert.equal(result.source, 'steam');
});

test('已有条目名优先于映射里的游民名', async () => {
  const result = await chineseName(
    { nameCn: 'Example', nameEn: 'Example' },
    {},
    '既有中文名',
    mapping([mappingEntry({ nameCn: '游民译名', nameCnSource: 'gamersky' })]),
    emptyDeps,
  );
  assert.equal(result.nameCn, '既有中文名');
  assert.equal(result.source, 'existing-article');
});

test('映射游民名排在维基之前，且只带待核对来源', async () => {
  const result = await chineseName(
    { nameCn: 'Example', nameEn: 'Example' },
    {},
    undefined,
    mapping([mappingEntry({ nameCn: '游民译名', nameCnSource: 'gamersky' })]),
    { lookupWiki: never('wiki'), llmCandidates: never('llm'), translateName: never('translator') },
  );
  assert.equal(result.nameCn, '游民译名');
  assert.equal(result.source, 'gamersky');
});

test('映射无命中时依次降级到维基、模型与翻译', async () => {
  const wiki = await chineseName({ nameCn: 'Example', nameEn: 'Example' }, {}, undefined, mapping([]), {
    ...emptyDeps,
    lookupWiki: async () => '维基译名',
  });
  assert.equal(wiki.source, 'wiki');

  const llm = await chineseName({ nameCn: 'Example', nameEn: 'Example' }, {}, undefined, mapping([]), {
    ...emptyDeps,
    llmCandidates: async () => ['模型译名'],
  });
  assert.equal(llm.source, 'llm');
  assert.equal(llm.nameCn, '模型译名');

  const translated = await chineseName({ nameCn: 'Example', nameEn: 'Example' }, {}, undefined, mapping([]), {
    ...emptyDeps,
    translateName: async () => '翻译译名',
  });
  assert.equal(translated.source, 'translator');
});

test('映射内同名多译名视为歧义，跳到下一层而不是乱选', async () => {
  const result = await chineseName(
    { nameCn: 'Example', nameEn: 'Example' },
    {},
    undefined,
    mapping([
      mappingEntry({ appid: '1', nameCn: '译名甲', nameCnSource: 'steam' }),
      mappingEntry({ appid: '2', nameCn: '译名乙', nameCnSource: 'steam' }),
    ]),
    { ...emptyDeps, lookupWiki: async () => '维基裁决名' },
  );
  assert.equal(result.nameCn, '维基裁决名');
  assert.equal(result.source, 'wiki');
});

test('下架条目不参与译名解析', async () => {
  const picked = pickMappingName(
    mapping([mappingEntry({ nameCn: '下架译名', delisted: true })]),
    'Example',
  );
  assert.equal(picked, undefined);
});

test('五种来源全部失败时返回 null，不改用英文占位', async () => {
  const result = await chineseName({ nameCn: 'Example', nameEn: 'Example' }, {}, undefined, mapping([]), emptyDeps);
  assert.equal(result, null);
});