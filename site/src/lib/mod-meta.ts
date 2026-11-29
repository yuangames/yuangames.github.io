import { z } from 'astro/zod';

// Downloads are allowlisted: every item must say what kind of entry it is, the collector only
// writes these three, so the schema pins the type. A netdisk records just the link and code, a
// page is the source site's download page, and support is the author page (afdian) -- none of
// them is a payment entry.
// The one download-type list: the schema and the grouping both read it.
export const MOD_DOWNLOAD_TYPES = ['netdisk', 'page', 'afdian'] as const;
export type ModDownloadType = (typeof MOD_DOWNLOAD_TYPES)[number];

export const modDownloadLinkSchema = z.object({
  type: z.enum(MOD_DOWNLOAD_TYPES),
  label: z.string(),
  url: z.url(),
  code: z.string().optional(), // extraction code, only meaningful for a netdisk
  size: z.string().optional(), // file size / format
  version: z.string().optional(),
});

export type ModDownloadLink = z.infer<typeof modDownloadLinkSchema>;

export interface ModDownloadLabels {
  netdisk: string;
  page: string;
  afdian: string;
}

/**
 * Group downloads by type in the fixed order netdisk / page / support; empty groups drop out.
 * Within a group the frontmatter order is kept, because that is how the author filed them.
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
