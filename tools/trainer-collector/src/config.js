import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..', '..');

export const config = {
  sourceBase: process.env.COLLECTOR_TRAINER_BASE ?? 'https://flingtrainer.com',
  listPages: Number.parseInt(process.env.COLLECTOR_TRAINER_LIST_PAGES ?? '10', 10),
  limit: Number.parseInt(process.env.COLLECTOR_LIMIT ?? '10', 10),
  paths: {
    root,
    articles: path.join(root, 'site/src/content/articles'),
    assets: path.join(root, 'site/src/assets/trainers'),
    stateFile: path.join(root, 'tools/trainer-collector/state.json'),
    gameListFile: path.join(root, 'tools/game-collector/data/game-list.json'),
    publishedStateFile: path.join(root, 'tools/game-collector/state.json'),
  },
};
