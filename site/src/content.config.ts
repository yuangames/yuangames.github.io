import { defineCollection, reference } from 'astro:content';
import { file, glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { gameGallerySchema } from './lib/game-gallery';
import { modGallerySchema } from './lib/mod-gallery';
import { modDownloadLinkSchema } from './lib/mod-meta';

// One row per desk. The id in desks.json IS the route segment (/world) and the value articles
// put in `desk`, so there is no second slug field to fall out of sync with it.
const desks = defineCollection({
  loader: file('./src/content/desks.json'),
  schema: z.object({
    name: z.string(), // printed on the desk bar and, by default, in the kicker box
    blurb: z.string().optional(), // absent: the desk front opens straight into the list
    order: z.number().int().positive(), // navigation and home order
  }),
});

// One file per article. The filename is the slug: /<desk>/<filename>.
const articles = defineCollection({
  loader: glob({ base: './src/content/articles', pattern: '**/*.{md,mdx}' }),
  schema: ({ image }) =>
    z.object({
      title: z.string(),
      deck: z.string(), // two or three lines. Carries the cover line and the desk list
      standfirst: z.string().optional(), // the lead paragraph under the headline; falls back to deck
      desk: reference('desks'),
      kicker: z.string().optional(), // label box; falls back to the desk name
      byline: z.array(reference('authors')).nonempty(),
      date: z.coerce.date(),
      // The picture leads here, so it is not optional, and neither is its alt text.
      hero: image(),
      heroAlt: z.string(),
      heroCaption: z.string().optional(),
      heroCredit: z.string(), // a photograph that ships without its source is a liability
      // Where the plate crops when the cover lines sit over the picture.
      heroFocus: z.enum(['left', 'center', 'right']).default('center'),
      // 新游戏必须六图齐全；mod 条目用同一 images 字段装 0–4 张截图（见 docs/mods-template.md）。
      // 旧文章不填则继续使用原有封面布局。
      images: z.union([gameGallerySchema(image()), modGallerySchema(image())]).optional(),
      format: z.enum(['report', 'photoessay', 'brief']).default('report'),
      featured: z.boolean().default(false), // candidate for the home plate's cover lines
      // The article rail. `kind` is the discriminator: new rail blocks are added to this union
      // rather than to a second field, so the order on the page stays the author's.
      rail: z
        .array(
          z.discriminatedUnion('kind', [
            z.object({
              kind: z.literal('stat'),
              value: z.string(), // set in tnum figures, so keep it short
              label: z.string(),
              source: z.string().optional(),
            }),
          ]),
        )
        .optional(),
      // Subjects. There is no tag index here; what they do is weight the related reading at
      // the foot of a piece, so two pieces that share one are offered for each other.
      tags: z.array(z.string()).optional(),
      draft: z.boolean().default(false),
      // The structured half of a game entry. All of it is optional because the rest of the
      // collection -- news, reviews, esports -- has none of it, and GameMeta prints only what
      // is present.
      subtitle: z.string().optional(), // the original English name, under the Chinese title
      developer: z.string().optional(),
      publisher: z.string().optional(),
      criticRating: z.number().int().min(1).max(100).nullable().optional(),
      steamRating: z.number().positive().max(100).optional(),
      steamReviewCount: z.number().int().positive().optional(),
      languages: z.object({
        interface: z.array(z.string()).optional(),
        audio: z.array(z.string()).optional(),
        subtitles: z.array(z.string()).optional(),
        interfaceSource: z.enum(['steam', 'byrutgame']).optional(),
        audioSource: z.enum(['steam', 'byrutgame']).optional(),
        subtitlesSource: z.enum(['steam', 'byrutgame']).optional(),
      }).optional(),
      releaseDate: z.coerce.date().optional(),
      genres: z.array(z.string()).optional(),
      platforms: z.array(z.string()).optional(),
      storeLinks: z.array(z.object({ label: z.string(), href: z.url() })).optional(),
      pcMinimum: z.union([
        z.array(z.string()),
        z.object({
          os: z.string().optional(), processor: z.string().optional(), memory: z.string().optional(),
          graphics: z.string().optional(), storage: z.string().optional(), directx: z.string().optional(),
          notes: z.string().optional(), source: z.enum(['steam', 'byrutgame']).optional(),
        }),
      ]).optional(),
      pcRecommended: z.union([
        z.array(z.string()),
        z.object({
          os: z.string().optional(), processor: z.string().optional(), memory: z.string().optional(),
          graphics: z.string().optional(), storage: z.string().optional(), directx: z.string().optional(),
          notes: z.string().optional(), source: z.enum(['steam', 'byrutgame']).optional(),
        }),
      ]).optional(),
      sourceName: z.string().optional(), // who published the fact sheet being reported
      sourceUrl: z.url().optional(),
      // 跨源合并（工单 06）：同一 mod 的多个来源站；sourceName/sourceUrl 始终是主来源。
      sources: z.array(z.object({ name: z.string(), url: z.url() })).optional(),
      descriptionParagraphs: z.array(z.string().trim().min(1)).min(1).optional(),
      // 游戏简介的译文只来自 byrutgame；mods 栏目是 ADR-0006 的明示例外，来源可以是任何站点。
      // 这条边界因此在文章级 superRefine 里按 desk 判断，而不是写死在字段上。
      descriptionSourceUrl: z.url().optional(),
      version: z.string().optional(), // raw version string from the source page
      sourceUpdatedAt: z.string().optional(), // source page's game-version update time
      contentUpdatedAt: z.string().optional(), // collector's internal content refresh date
      isConfirmed3A: z.boolean().optional(), // absent on articles collected before classification
      developerSource: z.enum(['steam', 'byrutgame']).optional(),
      publisherSource: z.enum(['steam', 'byrutgame']).optional(),
      // 模组条目的结构化一半，字段口径见 docs/mods-template.md。与游戏条目一样全部可选：
      // 新闻、评测、攻略都没有这些字段，ModMeta 只渲染存在的内容。
      // `game` 存游戏条目的 slug 文本，采集器负责校验它存在；渲染时按 slug 反查并链接。
      game: z.string().optional(),
      modAuthor: z.string().optional(),
      modVersion: z.string().optional(), // 来源页的原始版本字符串
      downloadLinks: z.array(modDownloadLinkSchema).optional(),
      // A guide series files one game's walkthrough across several pages, so a desk list would
      // otherwise print N cards that all open the same story. Absent means single-page, which
      // is every article written before the field existed.
      // It also doubles as the route segment and the filename prefix, so anything but a
      // lowercase kebab slug would break both -- hence the regex, not just "a string".
      series: z
        .string()
        .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'series 必须是小写 kebab-case')
        .refine((value) => !/^guide-/.test(value), 'series 不再加 guide- 前缀')
        .optional(),
      page: z.coerce.number().int().positive().optional(), // its place in the series, from 1
      // The grey line at the foot of the page: plain text, never a link, because it credits
      // the source rather than sending readers off-site.
      sourceLine: z
        .string()
        .refine((value) => !/https?:\/\//i.test(value), 'sourceLine 不能含链接')
        .optional(),
    }).superRefine((article, context) => {
      // ADR-0001 的边界不因 mods 例外放宽：游戏简介的中文译文仍然只能来自 byrutgame，
      // 而模组条目的简介可以来自任何来源站（ADR-0006）。
      if (article.desk.id !== 'mods' && article.descriptionSourceUrl) {
        const host = new URL(article.descriptionSourceUrl).hostname.toLowerCase();
        if (host !== 'byrutgame.org' && !host.endsWith('.byrutgame.org')) {
          context.addIssue({
            code: 'custom',
            path: ['descriptionSourceUrl'],
            message: 'descriptionSourceUrl 必须来自 byrutgame',
          });
        }
      }
      if (!article.images) return;
      const src = typeof article.hero === 'string' ? article.hero : (article.hero as { src?: string })?.src;
      if (!src?.endsWith('/cover.webp')) {
        context.addIssue({ code: 'custom', path: ['hero'], message: '六图画廊的封面必须为仓库内 cover.webp' });
      }
    }),
});

// Bylines. An entry's id is the value articles use in `byline`.
const authors = defineCollection({
  loader: file('./src/content/authors.json'),
  schema: ({ image }) =>
    z.object({
      name: z.string(),
      role: z.string().optional(), // printed in the colophon masthead
      // Masthead order. `getCollection` returns authors by id, which is alphabetical and not
      // an order any masthead was ever set in, so the running order is a field like desks'.
      order: z.number().int().positive().default(99),
      bio: z.string().optional(), // printed under the article
      portrait: image().optional(),
      links: z.array(z.object({ label: z.string(), href: z.url() })).optional(),
    }),
});

export const collections = { desks, articles, authors };
