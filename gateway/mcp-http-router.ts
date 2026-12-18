import { Router } from 'express';
import { BrowserWorkerDispatcher } from '../browser-worker/worker-dispatcher.js';
import { JsonRpcRequest, JsonRpcResponse, McpToolName } from '../shared/mcp-protocol-types.js';
import { mcpToolCatalog } from '../shared/tool-input-schemas.js';
import { MetricsRegistry } from './metrics-registry.js';

export function createMcpHttpRouter(dispatcher: BrowserWorkerDispatcher, metrics: MetricsRegistry): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    res.json({
      name: 'lilyai-browser-mcp',
      version: '1.0.0',
      protocolVersion: '2025-03-26',
      transport: 'streamable-http',
      toolsCount: mcpToolCatalog.length,
    });
  });

  router.post('/', async (req, res) => {
    const body = req.body as Partial<JsonRpcRequest> | undefined;
    if (!body || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
      const errResp: JsonRpcResponse = {
        jsonrpc: '2.0',
        id: body?.id ?? null,
        error: { code: -32600, message: 'Invalid JSON-RPC 2.0 request.' },
      };
      res.status(400).json(errResp);
      return;
    }

    const id = body.id ?? null;

    if (body.method === 'initialize') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2025-03-26',
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'lilyai-browser-mcp', version: '1.0.0' },
        },
      });
      return;
    }

    if (body.method === 'notifications/initialized') {
      res.status(204).end();
      return;
    }

    if (body.method === 'ping') {
      res.json({ jsonrpc: '2.0', id, result: {} });
      return;
    }

    if (body.method === 'tools/list') {
      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: mcpToolCatalog.map((tool) => ({
            name: tool.name,
            description: tool.description,
            inputSchema: tool.inputSchema,
          })),
        },
      });
      return;
    }

    if (body.method === 'tools/call') {
      const toolName = body.params?.name as McpToolName | undefined;
      const toolArgs = body.params?.arguments ?? {};
      if (!toolName) {
        res.status(400).json({
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: 'Missing params.name for tools/call.' },
        });
        return;
      }

      const result = await dispatcher.executeTool(toolName, toolArgs);
      metrics.incrementToolCall(result.ok);

      const content: Array<Record<string, unknown>> = [
        { type: 'text', text: JSON.stringify(result.ok ? result.data : { error: result.error }) },
      ];
      if (result.screenshotDataUri) {
        const base64 = result.screenshotDataUri.split(',')[1] ?? '';
        content.push({ type: 'image', data: base64, mimeType: 'image/svg+xml' });
      }

      res.json({
        jsonrpc: '2.0',
        id,
        result: {
          content,
          isError: !result.ok,
          structuredContent: result,
        },
      });
      return;
    }

    res.status(404).json({
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method "${body.method}" not found.` },
    });
  });

  return router;
}
