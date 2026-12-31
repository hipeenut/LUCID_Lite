import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getConfig } from './config/env.js';
import { createDbAdapter } from './db/pool.js';
import { csrfProtection } from './middleware/csrf.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAdminRouter } from './routes/admin.routes.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createCatalogRouter } from './routes/catalog.routes.js';
import { createCustomerRouter } from './routes/customer.routes.js';
import { createHealthRouter } from './routes/health.routes.js';
import { defaultR2Service } from './services/r2.service.js';
import { AppError } from './utils/errors.js';

export function createApp({ db = null, r2 = null, disableRateLimit = false } = {}) {
  const cfg = getConfig();
  const dbAdapter = createDbAdapter(db);
  const r2Service = r2 || defaultR2Service;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );

  const allowedOriginSet = new Set(cfg.appOrigins.map((o) => o.toLowerCase()));
  app.use(
    cors({
      credentials: true,
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (allowedOriginSet.has(origin.toLowerCase())) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '256kb' }));

  app.use('/api', csrfProtection({ allowedOrigins: cfg.appOrigins }));

  app.use('/api', createHealthRouter({ db: dbAdapter }));
  app.use('/api/auth', createAuthRouter({ db: dbAdapter, disableRateLimit }));
  app.use('/api', createCatalogRouter({ db: dbAdapter, r2: r2Service }));
  app.use('/api', createCustomerRouter({ db: dbAdapter, r2: r2Service }));
  app.use('/api/admin', createAdminRouter({ db: dbAdapter, r2: r2Service }));

  // Express 5 safe 404 fallback for unmatched /api paths
  app.use('/api', (_req, _res, next) => {
    next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy endpoint API yêu cầu.'));
  });

  app.use(errorHandler);

  return app;
}
