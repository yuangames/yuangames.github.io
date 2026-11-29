import { z } from 'astro/zod';
import { chinese, localWebp, namedWebp } from './game-gallery.ts';

/**
 * mod 条目的截图画廊。与游戏六图同一套规则——仓库内 WebP、中文 alt、shot-N 命名——
 * 差别只在数量：封面必填，截图 0–4 张，所以这里是上限而不是定长。
 */
export const modGallerySchema = <T extends z.ZodType>(image: T) =>
  z
    .object({
      screenshots: z.array(image.refine(localWebp, '截图必须是仓库内 WebP')).max(4, '截图最多四张'),
      screenshotAlts: z.array(z.string().refine(chinese, '截图必须提供中文 alt')).max(4, '截图最多四张'),
    })
    .superRefine((gallery, context) => {
      if (gallery.screenshotAlts.length !== gallery.screenshots.length) {
        context.addIssue({ code: 'custom', path: ['screenshotAlts'], message: '截图与 alt 数量必须一致' });
      }
      gallery.screenshots.forEach((screenshot, index) => {
        if (!namedWebp(`shot-${index + 1}`)(screenshot)) {
          context.addIssue({
            code: 'custom',
            path: ['screenshots', index],
            message: `截图顺序必须为 shot-${index + 1}.webp`,
          });
        }
      });
    });
