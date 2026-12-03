// src/config.ts — single entry point for site settings. Everything site-specific lives here; never hardcode in components.
import defaultOgImage from './assets/og-default.png';
import wechatQr from './assets/wechat-qr.png';

export const site = {
  name: '游戏源生',
  // 英文副题：站点的主品牌名，印在刊头下方与页脚署名处。
  tagline: 'YuanGames',
  description:
    '游戏资料与实用信息站：收录游戏、配置需求与正版获取途径，辅以攻略与 MOD 指南。',
  url: 'https://yuangames.github.io',
  locale: 'zh-CN', // BCP 47, e.g. 'en', 'ko'
  author: '游戏源生编辑部',
  // 开站日期：关于页数据带的固定事实，不从文章日期推导（最早条目可能是修改器的来源发布日期）。
  foundedAt: '2026-11-28',
  // The share card for pages that carry no photograph of their own (colophon, 404). Swap the
  // import above for your own picture; it is cropped to 1200x630 at build.
  defaultOgImage,
} as const;

export const nav = {
  header: [
    { label: '首页', href: '/' },
    { label: '游戏库', href: '/games/' },
    { label: '攻略', href: '/guides/' },
    { label: 'MOD', href: '/mods/' },
    { label: '修改器', href: '/trainers/' },
    { label: '关于', href: '/colophon/' },
  ],
  footer: [
    {
      title: '更多',
      links: [
        { label: '关于本站', href: '/colophon/' },
        { label: '反馈', href: '/feedback/' },
      ],
    },
  ],
} as const;

// The two ways in to the desk: the account readers follow, and the address that reaches it.
// `qr` is a real import so the build hashes it; keep format="png" wherever it is rendered --
// lossy compression blurs the modules and the code stops scanning.
export const contact = {
  email: 'yuan62387@qq.com',
  wechatLabel: '微信公众号',
  qr: wechatQr,
} as const;

export const seo = {
  titleTemplate: '%s · 游戏源生',
  twitterHandle: '',
  jsonLd: { type: 'Organization' as 'Person' | 'Organization', name: site.name },
};

// The signature. Cover lines are the stacked, labelled teasers set on a cover
// plate: a kicker box, a headline, a short deck, one per entry.
export const coverLines = {
  overlay: true, // false lays them beside the photograph instead of on it
  divider: 'plus' as 'plus' | 'rule' | 'none',
  max: 3, // entries on the home plate
};

export const blog = {
  postsPerPage: 10, // 栏目页每页十条；首页栏目区仍固定四条，不受此值影响
  relatedPosts: 3,
  showReadingTime: true,
};

export const features = {
  darkMode: true,
};

// Nothing is loaded until a provider is named. `id` is the site identifier the provider
// gave you: the domain for Plausible, the measurement id (G-XXXXXXX) for GA4, the website id
// for Umami. `host` is for a self-hosted install -- the origin the script is served from.
export const analytics = {
  provider: null as null | 'plausible' | 'ga4' | 'umami',
  id: '',
  host: '',
};

// 文章评论。giscus 把评论存成 GitHub Discussions；分类必须是 Announcements 类型，
// 读者只能评论、不能自行开串。categoryId 在 giscus.app 配置页取得，为空时评论区不渲染
// （仓库尚未完成 Discussions 与 App 设置）。设置步骤与取舍见 docs/adr/0010。
export const comments = {
  provider: 'giscus' as 'giscus' | null,
  repo: 'yuangames/yuangames.github.io',
  repoId: 'R_kgDOV-z-cg',
  category: 'Comments',
  categoryId: '',
};

// 页脚访问统计。目前只接 Busuanzi（全站累计 PV / 访客数）；provider 为空时不发任何请求。
// 口径见 GLOSSARY.md，取舍见 docs/adr/0011。
export const stats = {
  provider: 'busuanzi' as null | 'busuanzi',
};
