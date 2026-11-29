import type { ImageMetadata } from 'astro';

// The `images` field is a union of two shapes: a game six-pack carries a logo, a mod
// screenshot gallery does not. The discriminator is `'logo' in images`, shared here so the
// article view and both galleries cannot drift apart.
export interface GameGalleryImages {
  logo: ImageMetadata;
  logoAlt: string;
  screenshots: ImageMetadata[];
  screenshotAlts: string[];
}

export interface ModGalleryImages {
  screenshots: ImageMetadata[];
  screenshotAlts: string[];
}

export const isGameGallery = (images: unknown): images is GameGalleryImages =>
  !!images && typeof images === 'object' && 'logo' in images;

export const isModGallery = (images: unknown): images is ModGalleryImages =>
  !!images && typeof images === 'object' && !('logo' in images);
