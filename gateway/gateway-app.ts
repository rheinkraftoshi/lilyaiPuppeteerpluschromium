import express, { Express, NextFunction, Request, Response } from 'express';
import { listSandboxUrls } from '../browser-worker/sandbox-pages.js';
import { ChromiumManager } from '../browser-worker/chromium-manager.js';
import { SessionStore } from '../browser-worker/session-store.js';
import { BrowserWorkerDispatcher } from '../browser-worker/worker-dispatcher.js';
import { McpToolName } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { mcpToolCatalog } from '../shared/tool-input-schemas.js';
import { createApiKeyAuthMiddleware } from './api-key-auth.js';
import { createMcpHttpRouter } from './mcp-http-router.js';
import { MetricsRegistry } from './metrics-registry.js';

export interface GatewayContext {
  app: Express;
  dispatcher: BrowserWorkerDispatcher;
  metrics: MetricsRegistry;
  store: SessionStore;
}

function mcpCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Accept, Authorization, X-API-Key, Mcp-Session-Id, Last-Event-ID',
  );
  res.setHeader('Access-Control-Expose-Headers', 'Mcp-Session-Id');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

export function createGatewayApp(config: RuntimeConfig): GatewayContext {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const metrics = new MetricsRegistry();
  const chromium = new ChromiumManager(config);
  const store = new SessionStore(config, chromium, {
    onSubresourceBlocked: () => metrics.incrementSsrfBlocked(),
  });
  const dispatcher = new BrowserWorkerDispatcher(store, config, {
    onSsrfBlocked: () => metrics.incrementSsrfBlocked(),
  });

  app.use((_req, _res, next) => {
    metrics.incrementRequests();
    next();
  });

  app.get('/health', (_req, res) => {
    const snap = metrics.snapshot(dispatcher);
    res.json({
      status: 'ok',
      service: 'lilyai-puppeteer-chromium-mcp',
      worker: snap.workerStatus,
      chromium: snap.chromium,
      chromiumRssMb: snap.chromiumRssMb,
      uptimeSeconds: snap.uptimeSeconds,
      authMode: config.apiKey ? 'api-key-enforced' : 'open-local',
      mcpEndpoint: '/mcp',
      limits: {
        maxTabsPerSession: config.maxTabsPerSession,
        sessionIdleTimeoutMs: config.sessionIdleTimeoutMs,
        navigationTimeoutMs: config.navigationTimeoutMs,
        maxConcurrentTasks: config.maxConcurrentTasks,
        maxSessions: config.maxSessions,
      },
    });
  });

  app.get('/metrics', (_req, res) => {
    res.json(metrics.snapshot(dispatcher));
  });

  const authMiddleware = createApiKeyAuthMiddleware({
    apiKey: config.apiKey,
    onAuthFailure: () => metrics.incrementAuthFailure(),
  });

  app.use('/mcp', mcpCorsMiddleware, authMiddleware, createMcpHttpRouter(dispatcher, metrics));

  app.get('/api/overview', (_req, res) => {
    res.json({
      metrics: metrics.snapshot(dispatcher),
      sessions: store.listSessionSummaries(),
      tools: mcpToolCatalog,
      sandboxUrls: listSandboxUrls(),
      authRequired: Boolean(config.apiKey),
      mcpEndpointPath: '/mcp',
      limits: {
        maxTabsPerSession: config.maxTabsPerSession,
        sessionIdleTimeoutMs: config.sessionIdleTimeoutMs,
        navigationTimeoutMs: config.navigationTimeoutMs,
        maxConcurrentTasks: config.maxConcurrentTasks,
        maxSessions: config.maxSessions,
      },
    });
  });

  app.post('/api/tools/execute', authMiddleware, async (req, res) => {
    const { tool, arguments: args } = (req.body ?? {}) as { tool?: McpToolName; arguments?: unknown };
    if (!tool) {
      res.status(400).json({ ok: false, error: 'Missing "tool" name in request body.' });
      return;
    }
    const result = await dispatcher.executeTool(tool, args ?? {});
    metrics.incrementToolCall(result.ok);
    res.status(result.ok ? 200 : 400).json(result);
  });

  return { app, dispatcher, metrics, store };
}
