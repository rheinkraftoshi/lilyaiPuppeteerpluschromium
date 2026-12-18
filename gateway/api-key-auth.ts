import crypto from 'node:crypto';
import { NextFunction, Request, Response } from 'express';

export interface AuthMiddlewareOptions {
  apiKey: string | null;
  onAuthFailure?: () => void;
}

function timingSafeMatch(expected: string, provided: string): boolean {
  const expectedBuf = Buffer.from(expected, 'utf-8');
  const providedBuf = Buffer.from(provided, 'utf-8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

export function extractBearerOrHeaderKey(req: Request): string | null {
  const headerKey = req.header('x-api-key');
  if (headerKey) return headerKey.trim();

  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

export function createApiKeyAuthMiddleware(options: AuthMiddlewareOptions) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!options.apiKey) {
      next();
      return;
    }

    const provided = extractBearerOrHeaderKey(req);
    if (!provided || !timingSafeMatch(options.apiKey, provided)) {
      options.onAuthFailure?.();
      res.status(401).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32001, message: 'Unauthorized: valid API key required.' },
      });
      return;
    }

    next();
  };
}
