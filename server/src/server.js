import { createApp } from './app.js';
import { getConfig, validateRuntimeEnv } from './config/env.js';
import { closePool } from './db/pool.js';
import { logger } from './utils/logger.js';

function startServer() {
  validateRuntimeEnv({ requireDb: true, requireAuth: true, requireR2: false });
  const cfg = getConfig();
  const app = createApp();

  const server = app.listen(cfg.port, () => {
    logger.info('LUCID_Lite API server listening', {
      port: cfg.port,
      nodeEnv: cfg.nodeEnv,
    });
  });

  let shuttingDown = false;
  async function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('Shutting down server gracefully', { signal });

    server.close(async () => {
      try {
        await closePool();
      } catch (err) {
        logger.error('Error closing PostgreSQL pool during shutdown', { error: err });
      }
      process.exit(0);
    });

    setTimeout(() => {
      logger.error('Forced server exit after shutdown timeout');
      process.exit(1);
    }, 10000).unref();
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer();
