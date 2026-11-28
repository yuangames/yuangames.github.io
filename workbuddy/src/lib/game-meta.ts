interface GameRatingFields {
  criticRating?: number | null;
  steamRating?: number;
  steamReviewCount?: number;
}

interface GameLanguageFields {
  interface?: string[];
  audio?: string[];
  subtitles?: string[];
  interfaceSource?: 'steam' | 'byrutgame';
  audioSource?: 'steam' | 'byrutgame';
  subtitlesSource?: 'steam' | 'byrutgame';
}

interface GameRequirements {
  os?: string;
  processor?: string;
  memory?: string;
  graphics?: string;
  storage?: string;
  directx?: string;
  notes?: string;
  source?: 'steam' | 'byrutgame';
}

type RatingLabels = { metacritic: string; steamRating: string; steamReviewCount: string; reviews: (count: number) => string; unavailable: string };
type LanguageLabels = { interface: string; audio: string; subtitles: string; noAudio: string };
type SpecLabels = { os: string; processor: string; memory: string; graphics: string; storage: string; directx: string; notes: string };

const SPEC_KEYS: (keyof Omit<GameRequirements, 'source'>)[] = [
  'os', 'processor', 'memory', 'graphics', 'storage', 'directx', 'notes',
];

/** Explicitly null marks a newly collected game with no Metacritic score; absent means an old article. */
export function gameRatingRows(
  { criticRating, steamRating, steamReviewCount }: GameRatingFields,
  labels: RatingLabels,
) {
  const rows = [];
  if (criticRating !== undefined) rows.push({ label: labels.metacritic, value: criticRating ?? labels.unavailable });
  if (criticRating) rows[0].value = `${criticRating} / 100`;
  if (steamRating) rows.push({ label: labels.steamRating, value: `${steamRating}%` });
  if (steamReviewCount) rows.push({ label: labels.steamReviewCount, value: labels.reviews(steamReviewCount) });
  return rows;
}

/** Object groups share one field order; legacy article arrays remain untouched. */
export function gameSpecRows(group: GameRequirements | string[] | undefined, labels: SpecLabels): { label?: string; value: string }[] {
  if (!group) return [];
  if (Array.isArray(group)) return group.map((value) => ({ value }));
  return SPEC_KEYS.filter((key) => group[key]).map((key) => ({ label: labels[key], value: group[key]! }));
}

export function gameLanguageRows(languages: GameLanguageFields | undefined, labels: LanguageLabels) {
  if (!languages) return [];
  return (['interface', 'audio', 'subtitles'] as const)
    .filter((kind) => kind === 'audio' ? Array.isArray(languages[kind]) : languages[kind]?.length)
    .map((kind) => ({
      label: labels[kind],
      value: languages[kind]!.length ? languages[kind]!.join(' / ') : kind === 'audio' ? labels.noAudio : '',
      fallback: languages[`${kind}Source`] === 'byrutgame',
    }));
}

interface GameClassificationFields {
  platforms?: string[];
  tags?: string[];
  isConfirmed3A?: boolean;
}

interface GameDescriptionFields {
  descriptionParagraphs?: string[];
  descriptionSourceUrl?: string;
  sourceUrl?: string;
}

/** A translated description is only attributable when its paragraphs and source are present. */
export function gameDescriptionAttribution({
  descriptionParagraphs,
  descriptionSourceUrl,
  sourceUrl,
}: GameDescriptionFields): { sourceUrl: string } | null {
  if (!descriptionParagraphs?.length) return null;
  const href = descriptionSourceUrl || sourceUrl;
  if (!href) return null;
  try {
    const host = new URL(href).hostname.toLowerCase();
    if (host !== 'byrutgame.org' && !host.endsWith('.byrutgame.org')) return null;
  } catch {
    return null;
  }
  return { sourceUrl: href };
}

/** Keep the explicit classification authoritative, while older articles only have tags. */
export function gameClassification({
  platforms,
  tags,
  isConfirmed3A,
}: GameClassificationFields): 'PC · 3A' | 'PC · 3A 候选' | undefined {
  if (!platforms?.includes('PC')) return undefined;
  if (typeof isConfirmed3A === 'boolean') {
    return isConfirmed3A ? 'PC · 3A' : 'PC · 3A 候选';
  }
  if (tags?.includes('3A')) return 'PC · 3A';
  if (tags?.includes('3A 候选')) return 'PC · 3A 候选';
  return undefined;
}
