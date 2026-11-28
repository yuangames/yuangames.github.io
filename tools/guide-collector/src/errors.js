// 可识别错误：上层依据 name/code 决定记录与提示。任何一种抛出都意味着「这一轮没有可用成品」，
// 调用方不得把部分结果当作成功发布。
export class GuideFetchError extends Error {
  constructor(message, code = 'guide-fetch', options = {}) {
    super(message, options);
    this.name = new.target.name;
    this.code = code;
  }
}

/** picks 条目既没有 channel，也没有可推断渠道的 sourceUrl。 */
export class UnknownChannelError extends GuideFetchError {
  constructor(message) {
    super(message, 'unknown-channel');
  }
}

/** 渠道已知但缺少入口 URL，无法开始抓取。 */
export class MissingEntryUrlError extends GuideFetchError {
  constructor(message) {
    super(message, 'missing-entry-url');
  }
}

/** 分页结构异常：缺页、跳号、同页多链接、超出页数上限等。 */
export class PaginationError extends GuideFetchError {
  constructor(message) {
    super(message, 'pagination-error');
  }
}

/** 正文容器缺失或清洗后没有任何文字与图片。 */
export class EmptyContentError extends GuideFetchError {
  constructor(message) {
    super(message, 'empty-content');
  }
}

/** 某一页（含入口页）抓取失败。 */
export class PageFetchError extends GuideFetchError {
  constructor(message, options = {}) {
    super(message, 'page-fetch', options);
  }
}

/** 落盘阶段失败：已写的页面会回滚，不留半成品。 */
export class GuideWriteError extends GuideFetchError {
  constructor(message, options = {}) {
    super(message, 'write-error', options);
  }
}

/** 配图失败：封面拿不到。created 记录本轮已落盘的新图，供上层回滚，不留孤儿素材。 */
export class GuideImageError extends GuideFetchError {
  constructor(message, { created = [], ...options } = {}) {
    super(message, 'image-error', options);
    this.created = created;
  }
}
