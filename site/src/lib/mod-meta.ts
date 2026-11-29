import { z } from 'astro/zod';

// 下载信息是白名单式的：每项必须说明它是什么入口，采集器只写这三种，schema 因此把类型钉死。
// 网盘只记链接与提取码，页面是来源站的下载页，赞助是作者页（爱发电），都不是支付入口。
export const modDownloadLinkSchema = z.object({
  type: z.enum(['netdisk', 'page', 'afdian']),
  label: z.string(),
  url: z.url(),
  code: z.string().optional(), // 提取码，仅网盘有意义
  size: z.string().optional(), // 文件大小 / 格式
  version: z.string().optional(),
});

export type ModDownloadLink = z.infer<typeof modDownloadLinkSchema>;

export const MOD_DOWNLOAD_TYPES = ['netdisk', 'page', 'afdian'] as const;
export type ModDownloadType = (typeof MOD_DOWNLOAD_TYPES)[number];

export interface ModDownloadLabels {
  netdisk: string;
  page: string;
  afdian: string;
}

/**
 * 下载信息按类型分组，组序固定为网盘 / 页面 / 赞助，空组不出现。
 * 组内保持 frontmatter 的原始顺序，因为作者把它写下来时就是按来源排的。
 */
export function modDownloadGroups(
  links: ModDownloadLink[] | undefined,
  labels: ModDownloadLabels,
): { type: ModDownloadType; label: string; links: ModDownloadLink[] }[] {
  if (!links?.length) return [];
  return MOD_DOWNLOAD_TYPES.map((type) => ({
    type,
    label: labels[type],
    links: links.filter((link) => link.type === type),
  })).filter((group) => group.links.length > 0);
}
