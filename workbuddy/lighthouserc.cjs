// Lighthouse CI. The list filters itself against dist/: a page that has not been built drops out
// instead of failing the run with a confusing 404.
const { existsSync } = require('node:fs');

const DIST = 'dist';

const PAGES = [
  '/index.html',
  '/news/index.html',
  '/news/neon-circuit-reveal/index.html',
  '/reviews/index.html',
  '/reviews/silent-harbor-review/index.html',
  '/esports/index.html',
  '/esports/esports-winter-split-finals/index.html',
  '/colophon/index.html',
];

const file = (p) => `${DIST}${p.endsWith('.html') ? p : p.replace(/\/?$/, '/') + 'index.html'}`;
const built = PAGES.filter((p) => existsSync(file(p)));
// Never hand Lighthouse an empty list; the home page is always there.
const url = (built.length ? built : ['/']).map((p) => `http://localhost${p}`);

module.exports = {
  ci: {
    collect: {
      staticDistDir: DIST,
      url,
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        'categories:performance': [
          'error',
          {
            minScore: 0.95,
          },
        ],
        'categories:accessibility': [
          'error',
          {
            minScore: 0.95,
          },
        ],
        'categories:best-practices': [
          'error',
          {
            minScore: 0.95,
          },
        ],
        'categories:seo': [
          'error',
          {
            minScore: 0.95,
          },
        ],
      },
    },
  },
};
