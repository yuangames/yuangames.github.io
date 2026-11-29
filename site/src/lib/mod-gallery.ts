import { z } from 'astro/zod';
import { chinese, localWebp, namedWebp } from './game-gallery.ts';

/**
 * The screenshot gallery for a mod entry. Same rules as the game six-pack -- in-repo WebP,
 * Chinese alt, shot-N naming -- differing only in count: the cover is required and screenshots
 * run 0-4, so this is a maximum rather than a fixed length.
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
