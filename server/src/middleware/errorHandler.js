import multer from 'multer';
import { ZodError } from 'zod';
import { AppError, mapPgError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

function formatZodIssues(err) {
  const issues = Array.isArray(err.issues) ? err.issues : [];
  return issues.map((issue) => ({
    path: Array.isArray(issue.path) ? issue.path.join('.') : '',
    message: issue.message,
  }));
}

export function errorHandler(err, req, res, _next) {
  if (res.headersSent) {
    return;
  }

  if (err instanceof ZodError || (err && err.name === 'ZodError' && Array.isArray(err.issues))) {
    const details = formatZodIssues(err);
    const firstMsg = details[0]?.message || 'Dữ liệu đầu vào không hợp lệ.';
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: firstMsg,
        details,
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        error: {
          code: 'FILE_TOO_LARGE',
          message: 'Kích thước tệp vượt quá giới hạn cho phép (4MB).',
        },
      });
      return;
    }
    res.status(400).json({
      error: {
        code: 'UPLOAD_ERROR',
        message: 'Tệp tải lên không hợp lệ.',
      },
    });
    return;
  }

  if (err?.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
    res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Nội dung JSON không hợp lệ.',
      },
    });
    return;
  }

  if (err?.type === 'entity.too.large') {
    res.status(413).json({
      error: {
        code: 'PAYLOAD_TOO_LARGE',
        message: 'Dữ liệu gửi lên quá lớn.',
      },
    });
    return;
  }

  if (err instanceof AppError) {
    const payload = {
      code: err.code,
      message: err.message,
    };
    if (err.details !== undefined) {
      payload.details = err.details;
    }
    res.status(err.status).json({ error: payload });
    return;
  }

  const mappedPg = mapPgError(err, { method: req.method });
  if (mappedPg) {
    res.status(mappedPg.status).json({
      error: {
        code: mappedPg.code,
        message: mappedPg.message,
      },
    });
    return;
  }

  logger.error('Unhandled request error', {
    method: req.method,
    path: req.originalUrl || req.url,
    error: err,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.',
    },
  });
}
