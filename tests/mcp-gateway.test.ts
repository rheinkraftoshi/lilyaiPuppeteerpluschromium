import assert from 'node:assert/strict';
import test from 'node:test';
import { createGatewayApp } from '../gateway/gateway-app.js';
import { RuntimeConfig } from '../shared/runtime-config.js';

function createTestConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    port: 0,
    host: '127.0.0.1',
    apiKey: 'secret-test-key',
    maxTabsPerSession: 3,
    sessionIdleTimeoutMs: 300_000,
    navigationTimeoutMs: 5_000,
    maxConcurrentTasks: 2,
    maxSessions: 5,
    allowLocalSandbox: true,
    ...overrides,
  };
}

test('health, auth enforcement, MCP handshake, and all core tool flows', async () => {
  const { app } = createGatewayApp(createTestConfig());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = (await healthRes.json()) as Record<string, unknown>;
    assert.equal(healthBody.status, 'ok');

    const unauthMcp = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauthMcp.status, 401);

    const authHeaders = {
      'content-type': 'application/json',
      authorization: 'Bearer secret-test-key',
    };

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize' }),
    });
    assert.equal(initRes.status, 200);

    const listRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }),
    });
    const listBody = (await listRes.json()) as { result: { tools: unknown[] } };
    assert.equal(listBody.result.tools.length, 19);

    const createRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_create_session', arguments: { initialUrl: 'sandbox://welcome' } }),
    });
    const createBody = (await createRes.json()) as { ok: boolean; sessionId: string; tabId: string };
    assert.equal(createBody.ok, true);
    const sessionId = createBody.sessionId;

    const ssrfRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        tool: 'browser_navigate',
        arguments: { sessionId, url: 'http://169.254.169.254/latest/meta-data/' },
      }),
    });
    assert.equal(ssrfRes.status, 400);

    const clickNav = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_click', arguments: { sessionId, selector: '#nav-form' } }),
    });
    const clickBody = (await clickNav.json()) as { ok: boolean; data: { navigatedTo: string } };
    assert.equal(clickBody.ok, true);
    assert.equal(clickBody.data.navigatedTo, 'sandbox://form-test');

    const typeRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        tool: 'browser_type',
        arguments: { sessionId, selector: '#query-input', text: 'hello' },
      }),
    });
    assert.equal(typeRes.status, 200);

    const selectRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        tool: 'browser_select',
        arguments: { sessionId, selector: '#mode-select', value: 'strict' },
      }),
    });
    assert.equal(selectRes.status, 200);

    const shotRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_screenshot', arguments: { sessionId } }),
    });
    const shotBody = (await shotRes.json()) as { ok: boolean; screenshotDataUri: string };
    assert.equal(shotBody.ok, true);
    assert.ok(shotBody.screenshotDataUri.startsWith('data:image/svg+xml;base64,'));

    for (let i = 0; i < 2; i += 1) {
      const tabRes = await fetch(`${baseUrl}/api/tools/execute`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ tool: 'browser_new_tab', arguments: { sessionId } }),
      });
      assert.equal(tabRes.status, 200);
    }

    const overLimitTab = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_new_tab', arguments: { sessionId } }),
    });
    assert.equal(overLimitTab.status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
