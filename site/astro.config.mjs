// @ts-check
import { defineConfig, fontProviders } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import icon from 'astro-icon';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { site } from './src/config.ts';

// 构建期算出「还没有任何非草稿文章」的栏目：这些栏目页暂不进 sitemap（页面本身仍可访问）。
const contentDir = fileURLToPath(new URL('./src/content/', import.meta.url));
const withArticles = new Set();
try {
  for (const file of readdirSync(path.join(contentDir, 'articles'))) {
    if (!/\.(md|mdx)$/.test(file)) continue;
    const text = readFileSync(path.join(contentDir, 'articles', file), 'utf8');
    if (/^draft:\s*true\b/m.test(text)) continue;
    const desk = /^desk:\s*['"]?([a-z0-9-]+)['"]?/m.exec(text)?.[1];
    if (desk) withArticles.add(desk);
  }
} catch {}
const emptyDesks = new Set();
try {
  const desks = JSON.parse(readFileSync(path.join(contentDir, 'desks.json'), 'utf8'));
  for (const desk of desks) if (!withArticles.has(desk.id)) emptyDesks.add(desk.id);
} catch {}

// https://astro.build/config
export default defineConfig({
  // SITE_URL overrides config.ts at build time (used by demo deploys).
  site: process.env.SITE_URL ?? site.url,
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => {
        const segments = new URL(page).pathname.split('/').filter(Boolean);
        if (segments[0] === 'styleguide') return false;
        // 空栏目在出现首篇内容前不进 sitemap；续页则全部收录。
        if (segments.length === 1 && emptyDesks.has(segments[0])) return false;
        return true;
      },
    }),
    icon(),
    {
      name: 'theme-styleguide',
      hooks: {
        'astro:config:setup': ({ command, injectRoute }) => {
          // Dev only: the styleguide is a design tool, not a page buyers ship.
          if (command === 'dev')
            injectRoute({ pattern: '/styleguide', entrypoint: './src/pages/_styleguide.astro' });
        },
      },
    },
  ],
  // Webfonts. Schibsted Grotesk carries headlines, the wordmark and UI; Spectral
  // carries the body; IBM Plex Mono carries kickers, folios and photo credits.
  fonts: [
    {
      provider: fontProviders.fontsource(),
      name: 'Spectral',
      cssVariable: '--font-body',
      weights: [400, 600],
      styles: ['normal', 'italic'],
      subsets: ['latin'],
      fallbacks: ['Georgia', '"Songti SC"', '"Noto Serif CJK SC"', '"Source Han Serif SC"', 'SimSun', 'serif'],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'Schibsted Grotesk',
      cssVariable: '--font-heading',
      weights: [400, 500, 700, 800, 900],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: [
        '"Helvetica Neue"',
        '"PingFang SC"',
        '"Hiragino Sans GB"',
        '"Microsoft YaHei"',
        '"Noto Sans CJK SC"',
        'sans-serif',
      ],
    },
    {
      provider: fontProviders.fontsource(),
      name: 'IBM Plex Mono',
      cssVariable: '--font-mono',
      weights: [400, 600],
      styles: ['normal'],
      subsets: ['latin'],
      fallbacks: ['SF Mono', 'Menlo', 'monospace'],
    },
  ],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // Keep light-dark() native. Vite's default target makes Lightning CSS lower it to
      // prefers-color-scheme blocks, which the theme switcher then cannot override.
      // Older browsers fall back to the light values in tokens.css.
      cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'],
    },
  },
});
