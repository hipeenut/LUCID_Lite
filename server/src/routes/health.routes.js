import { Router } from 'express';

export function createHealthRouter({ db }) {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'lucid-lite',
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/ready', async (_req, res) => {
    try {
      await db.query('SELECT 1 AS ok');
      res.status(200).json({
        status: 'ready',
        service: 'lucid-lite',
        timestamp: new Date().toISOString(),
      });
    } catch {
      res.status(503).json({
        status: 'not_ready',
        service: 'lucid-lite',
        timestamp: new Date().toISOString(),
      });
    }
  });

  return router;
}
