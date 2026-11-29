import { z } from 'astro/zod';

/** 中文 alt、仓库内 WebP 与固定文件名三条规则由游戏六图与 mod 截图画廊共用。 */
export const chinese = (value: string) => /[一-鿿]/.test(value);
export const localWebp = (value: unknown) => {
  const src = typeof value === 'string' ? value : (value as { src?: unknown })?.src;
  return typeof src === 'string' && !/^https?:\/\//i.test(src) && /\.webp$/i.test(src);
};
export const namedWebp = (name: string) => (value: unknown) => localWebp(value) && String(
  typeof value === 'string' ? value : (value as { src: string }).src,
).endsWith(`/${name}.webp`);

/** Optional on articles for backwards compatibility; once present, the gallery is all-or-nothing. */
export const gameGallerySchema = <T extends z.ZodType>(image: T) => z.object({
  logo: image.refine(namedWebp('logo'), 'Logo 必须是仓库内 logo.webp'),
  screenshots: z.array(image.refine(localWebp, '截图必须是仓库内 WebP')).length(4, '必须提供四张截图'),
  logoAlt: z.string().refine(chinese, 'Logo 必须提供中文 alt'),
  screenshotAlts: z.array(z.string().refine(chinese, '截图必须提供中文 alt')).length(4, '四张截图都必须提供中文 alt'),
}).superRefine((gallery, context) => {
  gallery.screenshots.forEach((screenshot, index) => {
    if (!namedWebp(`shot-${index + 1}`)(screenshot)) {
      context.addIssue({ code: 'custom', path: ['screenshots', index], message: `截图顺序必须为 shot-${index + 1}.webp` });
    }
  });
});
