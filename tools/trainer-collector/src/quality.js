import { forbiddenReason } from './download.js';

export const REQUIRED_TRAINER_FIELDS = ['title', 'gameName', 'modAuthor', 'sourceName', 'sourceUrl', 'downloadLinks', 'cover', 'publishedAt'];

const present = (value) => {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(String(value ?? '').trim());
};

export function trainerQualityReasons(trainer) {
  const reasons = [];
  for (const field of REQUIRED_TRAINER_FIELDS) {
    if (!present(trainer?.[field])) reasons.push(`missing:${field}`);
  }
  const links = Array.isArray(trainer?.downloadLinks) ? trainer.downloadLinks : [];
  if (links.length === 0 || !links.every((link) => link.type === 'page' && /^https?:\/\//i.test(link.url) && !forbiddenReason(`${link.label} ${link.url}`))) {
    reasons.push('download-links');
  }
  if (forbiddenReason([trainer?.title, ...(trainer?.descriptionParagraphs ?? [])].join(' '))) reasons.push('forbidden-content');
  return reasons;
}
