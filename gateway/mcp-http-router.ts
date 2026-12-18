import crypto from 'node:crypto';
import { Router } from 'express';
import { BrowserWorkerDispatcher } from '../browser-worker/worker-dispatcher.js';
import { JsonRpcRequest, JsonRpcResponse } from '../shared/mcp-protocol-types.js';
import { mcpToolCatalog } from '../shared/tool-input-schemas.js';
import { dispatchJsonRpcMessage } from './mcp-rpc-handler.js';
import { MetricsRegistry } from './metrics-registry.js';

export function createMcpHttpRouter(dispatcher: BrowserWorkerDispatcher, metrics: MetricsRegistry): Router {
  const router = Router();
  const mcpSessions = new Map<string, number>();

  router.get('/', (req, res) => {
    const accept = req.header('accept') || '';
    if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
      res.setHeader('content-type', 'text/event-stream');
      res.setHeader('cache-control', 'no-cache');
      res.setHeader('connection', 'keep-alive');
      res.write(`event: ready\ndata: ${JSON.stringify({ server: 'lilyai-puppeteer-chromium-mcp', protocolVersion: '2025-03-26' })}\n\n`);
      const keepalive = setInterval(() => {
        res.write(': keepalive\n\n');
      }, 20_000);
      req.on('close', () => clearInterval(keepalive));
      return;
    }

    res.json({
      name: 'lilyai-puppeteer-chromium-mcp',
      version: '1.1.0',
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      toolsCount: mcpToolCatalog.length,
      activeMcpSessions: mcpSessions.size,
    });
  });

  router.delete('/', (req, res) => {
    const sessionId = req.header('mcp-session-id');
    if (sessionId) {
      mcpSessions.delete(sessionId);
    }
    res.status(200).json({ closed: true, sessionId: sessionId ?? null });
  });

  router.post('/', async (req, res) => {
    const incomingSessionId = req.header('mcp-session-id');
    if (incomingSessionId && mcpSessions.has(incomingSessionId)) {
      mcpSessions.set(incomingSessionId, Date.now());
    }

    let createdSessionId: string | null = null;
    const ensureSession = () => {
      if (!createdSessionId) {
        createdSessionId = `mcp_${crypto.randomUUID()}`;
        mcpSessions.set(createdSessionId, Date.now());
      }
      return createdSessionId;
    };

    const payload = req.body as Partial<JsonRpcRequest> | Array<Partial<JsonRpcRequest>> | undefined;
    if (!payload || (Array.isArray(payload) && payload.length === 0)) {
      res.status(400).json({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      });
      return;
    }

    if (Array.isArray(payload)) {
      const responses: JsonRpcResponse[] = [];
      for (const item of payload) {
        const out = await dispatchJsonRpcMessage(item, dispatcher, metrics, ensureSession);
        if (out) responses.push(out);
      }
      if (createdSessionId) res.setHeader('Mcp-Session-Id', createdSessionId);
      if (responses.length === 0) {
        res.status(202).end();
        return;
      }
      res.json(responses);
      return;
    }

    const response = await dispatchJsonRpcMessage(payload, dispatcher, metrics, ensureSession);
    if (createdSessionId) res.setHeader('Mcp-Session-Id', createdSessionId);

    if (!response) {
      res.status(202).end();
      return;
    }

    const accept = req.header('accept') || '';
    if (accept.includes('text/event-stream') && !accept.includes('application/json')) {
      res.setHeader('content-type', 'text/event-stream');
      res.setHeader('cache-control', 'no-cache');
      res.write(`event: message\ndata: ${JSON.stringify(response)}\n\n`);
      res.end();
      return;
    }

    const status = response.error?.code === -32601 ? 404 : response.error?.code === -32600 || response.error?.code === -32602 ? 400 : 200;
    res.status(status).json(response);
  });

  return router;
}
