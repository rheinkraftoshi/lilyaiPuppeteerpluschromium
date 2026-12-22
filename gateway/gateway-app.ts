import express, { Express, NextFunction, Request, Response } from 'express';
import { listSandboxUrls } from '../browser-worker/sandbox-pages.js';
import { ChromiumManager } from '../browser-worker/chromium-manager.js';
import { SessionStore } from '../browser-worker/session-store.js';
import { BrowserWorkerDispatcher } from '../browser-worker/worker-dispatcher.js';
import { McpToolName, ServerLimitsSnapshot } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { MCP_PROTOCOL_VERSION, SERVER_NAME, SERVER_VERSION } from '../shared/server-metadata.js';
import { mcpToolCatalog } from '../shared/tool-input-schemas.js';
import { createApiKeyAuthMiddleware } from './api-key-auth.js';
import { createMcpHttpRouter } from './mcp-http-router.js';
import { MetricsRegistry } from './metrics-registry.js';

export interface GatewayContext {
  app: Express;
  dispatcher: BrowserWorkerDispatcher;
  metrics: MetricsRegistry;
  store: SessionStore;
  dispose: () => void;
  pruneIdleMcpSessions: (now?: number) => number;
  getActiveMcpSessionCount: () => number;
}

function buildLimitsSnapshot(config: RuntimeConfig): ServerLimitsSnapshot {
  return {
    maxTabsPerSession: config.maxTabsPerSession,
    sessionIdleTimeoutMs: config.sessionIdleTimeoutMs,
    navigationTimeoutMs: config.navigationTimeoutMs,
    maxConcurrentTasks: config.maxConcurrentTasks,
    maxSessions: config.maxSessions,
    taskQueueTimeoutMs: config.taskQueueTimeoutMs,
    logBufferSize: config.logBufferSize,
    allowLocalSandbox: config.allowLocalSandbox,
    allowUploads: config.allowUploads,
    maxUploadBytes: config.maxUploadBytes,
    allowEvaluate: config.allowEvaluate,
    allowCookieAccess: config.allowCookieAccess,
    chromiumMaxRssMb: config.chromiumMaxRssMb,
    allowedOrigins: config.allowedOrigins,
    defaultLocale: config.defaultLocale,
    blockHeavyResources: config.blockHeavyResources,
    allowPopupsAsTabs: config.allowPopupsAsTabs,
    blockWebSockets: config.blockWebSockets,
    searchProvider: config.searchEndpointUrl ? 'searxng' : 'duckduckgo',
  };
}

/**
 * With ALLOWED_ORIGINS unset the endpoint answers any origin ('*'): requests are authenticated by a
 * bearer key, not by cookies, so a wildcard does not expose ambient credentials. Set
 * ALLOWED_ORIGINS=https://a.example,https://b.example to restrict browser callers instead.
 */
function createMcpCorsMiddleware(allowedOrigins: string[]) {
  const allowAll = allowedOrigins.includes('*');
  return function mcpCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
    const origin = req.headers.origin;
    if (allowAll) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else {
      res.setHeader('Vary', 'Origin');
      const sameOrigin = (() => {
        try {
          return Boolean(origin) && new URL(origin as string).host === req.headers.host;
        } catch {
          return false;
        }
      })();
      if (origin && (sameOrigin || allowedOrigins.includes(origin))) {
        res.setHeader('Access-Control-Allow-Origin', origin);
      } else if (origin) {
        // Browser caller from an origin that is not allowed: refuse before auth and tool execution.
        res.status(403).json({ error: 'Origin not allowed.' });
        return;
      }
    }
    applyCorsHeaders(req, res, next);
  };
}

function applyCorsHeaders(req: Request, res: Response, next: NextFunction): void {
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
  // Bodies are parsed after authentication (below) so unauthenticated callers cannot make us buffer large payloads.
  const jsonBodyLimitBytes = Math.ceil(config.maxUploadBytes * 1.4) + 256 * 1024;
  const parseJson = express.json({ limit: jsonBodyLimitBytes });

  const metrics = new MetricsRegistry();
  const chromium = new ChromiumManager(config);
  const store = new SessionStore(config, chromium, {
    onSubresourceBlocked: () => metrics.incrementSsrfBlocked(),
  });
  const dispatcher = new BrowserWorkerDispatcher(store, config, {
    onSsrfBlocked: () => metrics.incrementSsrfBlocked(),
  });

  const serverMeta = {
    name: SERVER_NAME,
    version: SERVER_VERSION,
    protocolVersion: MCP_PROTOCOL_VERSION,
  };
  const limits = buildLimitsSnapshot(config);
  const corsMode: 'wildcard' | 'restricted' = config.allowedOrigins.includes('*') ? 'wildcard' : 'restricted';

  app.use((_req, _res, next) => {
    metrics.incrementRequests();
    next();
  });

  app.get('/health', (_req, res) => {
    const snap = metrics.snapshot(dispatcher);
    const enabledToolsCount = mcpToolCatalog.filter((tool) => dispatcher.isToolEnabled(tool.name)).length;
    res.json({
      status: 'ok',
      service: SERVER_NAME,
      version: SERVER_VERSION,
      protocolVersion: MCP_PROTOCOL_VERSION,
      worker: snap.workerStatus,
      chromium: snap.chromium,
      chromiumRssMb: snap.chromiumRssMb,
      uptimeSeconds: snap.uptimeSeconds,
      authMode: config.apiKey ? 'api-key-enforced' : 'open-local',
      corsMode,
      enabledToolsCount,
      totalToolsCount: mcpToolCatalog.length,
      mcpEndpoint: '/mcp',
      limits,
    });
  });

  app.get('/metrics', (_req, res) => {
    res.json(metrics.snapshot(dispatcher));
  });

  const authMiddleware = createApiKeyAuthMiddleware({
    apiKey: config.apiKey,
    onAuthFailure: () => metrics.incrementAuthFailure(),
  });

  const mcpRouter = createMcpHttpRouter(dispatcher, metrics, config.sessionIdleTimeoutMs);
  app.use('/mcp', createMcpCorsMiddleware(config.allowedOrigins), authMiddleware, parseJson, mcpRouter.router);

  app.get('/api/overview', (_req, res) => {
    const snap = metrics.snapshot(dispatcher);
    const tools = mcpToolCatalog.map((tool) => ({
      ...tool,
      enabled: dispatcher.isToolEnabled(tool.name),
      gateEnv: dispatcher.getToolGateEnv(tool.name),
    }));
    const enabledToolsCount = tools.filter((tool) => tool.enabled).length;

    res.json({
      server: serverMeta,
      metrics: snap,
      chromium: snap.chromium,
      chromiumRssMb: snap.chromiumRssMb,
      sessions: store.listSessionSummaries(),
      tools,
      enabledToolsCount,
      totalToolsCount: tools.length,
      sandboxUrls: listSandboxUrls(),
      authRequired: Boolean(config.apiKey),
      corsMode,
      mcpEndpointPath: '/mcp',
      limits,
    });
  });

  app.post('/api/tools/execute', authMiddleware, parseJson, async (req, res) => {
    const { tool, arguments: args } = (req.body ?? {}) as { tool?: McpToolName; arguments?: unknown };
    if (!tool) {
      res.status(400).json({ ok: false, error: 'Missing "tool" name in request body.' });
      return;
    }
    const result = await dispatcher.executeTool(tool, args ?? {});
    metrics.incrementToolCall(result.ok);
    res.status(result.ok ? 200 : 400).json(result);
  });

  return {
    app,
    dispatcher,
    metrics,
    store,
    dispose: () => mcpRouter.dispose(),
    pruneIdleMcpSessions: (now?: number) => mcpRouter.pruneIdleSessions(now),
    getActiveMcpSessionCount: () => mcpRouter.getActiveSessionCount(),
  };
}
