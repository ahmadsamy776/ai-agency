import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import routes from './routes/index.js';
import { notFound, errorHandler } from './middleware/errors.js';
import { wireAgents } from './agents/index.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

export function createApp() {
  wireAgents();
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));
  app.use('/api', routes);
  app.use('/api', notFound);
  // Office dashboard (static). Phaser is served straight from node_modules: no build step.
  app.use('/vendor/phaser.min.js', express.static(path.join(root, 'node_modules/phaser/dist/phaser.min.js')));
  app.use(express.static(path.join(root, 'public')));
  app.use(errorHandler);
  return app;
}
