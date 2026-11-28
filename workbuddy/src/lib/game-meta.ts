interface GameClassificationFields {
  platforms?: string[];
  tags?: string[];
  isConfirmed3A?: boolean;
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
