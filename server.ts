import express from 'express';
import path from 'node:path';
import { createGatewayApp } from './gateway/gateway-app.js';
import { loadRuntimeConfig } from './shared/runtime-config.js';

async function bootstrap(): Promise<void> {
  const config = loadRuntimeConfig();
  const { app, store, dispose } = createGatewayApp(config);

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    // Express 5 (path-to-regexp 8) rejects a bare '*' route, so use a catch-all middleware for the SPA.
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') return next();
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const cleanupTimer = setInterval(() => {
    store.cleanupExpiredSessions();
  }, 30_000);
  cleanupTimer.unref();

  const server = app.listen(config.port, config.host, () => {
    console.log(`[LilyAi Browser MCP] Listening on http://${config.host}:${config.port}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[LilyAi Browser MCP] Received ${signal}, shutting down gracefully...`);
    clearInterval(cleanupTimer);
    dispose();
    const forceExit = setTimeout(() => process.exit(1), 10_000);
    forceExit.unref();
    server.close();
    server.closeAllConnections();
    store
      .shutdown()
      .catch((err) => console.error('[LilyAi Browser MCP] Error while closing Chromium:', err))
      .finally(() => process.exit(0));
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[LilyAi Browser MCP] Fatal startup error:', err);
  process.exit(1);
});
