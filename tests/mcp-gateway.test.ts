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
    maxConcurrentTasks: 1,
    maxSessions: 5,
    allowLocalSandbox: true,
    chromiumExecutablePath: process.env.PUPPETEER_EXECUTABLE_PATH ?? null,
    chromiumNoSandbox: process.env.CHROMIUM_NO_SANDBOX === 'true',
    chromiumExtraArgs: [],
    chromiumMaxRssMb: 0,
    ...overrides,
  };
}

test('MCP Streamable HTTP protocol, auth, resources, concurrency queue, and browser tools', async () => {
  const { app, store } = createGatewayApp(createTestConfig());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const corsRes = await fetch(`${baseUrl}/mcp`, { method: 'OPTIONS' });
    assert.equal(corsRes.status, 204);
    assert.equal(corsRes.headers.get('access-control-allow-origin'), '*');

    const unauthMcp = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    assert.equal(unauthMcp.status, 401);

    const authHeaders = { 'content-type': 'application/json', authorization: 'Bearer secret-test-key' };

    const initRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'initialize' }),
    });
    assert.equal(initRes.status, 200);
    const mcpSessionId = initRes.headers.get('mcp-session-id');
    assert.ok(mcpSessionId && mcpSessionId.startsWith('mcp_'));

    const batchRes = await fetch(`${baseUrl}/mcp`, {
      method: 'POST',
      headers: { ...authHeaders, 'mcp-session-id': mcpSessionId },
      body: JSON.stringify([
        { jsonrpc: '2.0', id: 3, method: 'tools/list' },
        { jsonrpc: '2.0', id: 4, method: 'resources/list' },
        { jsonrpc: '2.0', id: 5, method: 'resources/read', params: { uri: 'sandbox://welcome' } },
      ]),
    });
    assert.equal(batchRes.status, 200);
    const batchBody = (await batchRes.json()) as Array<{ result: Record<string, unknown> }>;
    assert.equal(batchBody.length, 3);
    assert.equal((batchBody[0].result.tools as unknown[]).length, 19);
    assert.equal((batchBody[1].result.resources as unknown[]).length, 4);
    assert.ok(JSON.stringify(batchBody[2].result).includes('LilyAi Browser MCP Sandbox'));

    const createRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_create_session', arguments: { initialUrl: 'sandbox://welcome' } }),
    });
    const { sessionId } = (await createRes.json()) as { sessionId: string };
    assert.ok(sessionId);

    // Concurrent calls queue smoothly even with maxConcurrentTasks = 1
    const [clickRes, urlRes] = await Promise.all([
      fetch(`${baseUrl}/api/tools/execute`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ tool: 'browser_click', arguments: { sessionId, selector: '#nav-form' } }),
      }),
      fetch(`${baseUrl}/api/tools/execute`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ tool: 'browser_get_url', arguments: { sessionId } }),
      }),
    ]);
    assert.equal(clickRes.status, 200);
    assert.equal(urlRes.status, 200);

    const ssrfRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_navigate', arguments: { sessionId, url: 'http://169.254.169.254/latest/meta-data/' } }),
    });
    assert.equal(ssrfRes.status, 400);

    const delRes = await fetch(`${baseUrl}/mcp`, {
      method: 'DELETE',
      headers: { ...authHeaders, 'mcp-session-id': mcpSessionId },
    });
    assert.equal(delRes.status, 200);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});

test('real Chromium: navigate, type, select, submit, extract, screenshot, SSRF and isolation', async () => {
  const { app, store } = createGatewayApp(createTestConfig());
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = { 'content-type': 'application/json', authorization: 'Bearer secret-test-key' };

  const run = async (tool: string, args: Record<string, unknown>) => {
    const res = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ tool, arguments: args }),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };

  try {
    const a = await run('browser_create_session', { initialUrl: 'sandbox://form-test' });
    const b = await run('browser_create_session', { initialUrl: 'sandbox://welcome' });
    assert.equal(a.status, 200);
    const sessionA = a.body.sessionId as string;
    const sessionB = b.body.sessionId as string;
    assert.notEqual(sessionA, sessionB);

    const typed = await run('browser_type', { sessionId: sessionA, selector: '#query-input', text: 'hello', clearFirst: true });
    assert.equal(typed.body.data.valueLength, 5);
    const selected = await run('browser_select', { sessionId: sessionA, selector: '#mode-select', value: 'strict' });
    assert.equal(selected.status, 200);
    const badOption = await run('browser_select', { sessionId: sessionA, selector: '#mode-select', value: 'nope' });
    assert.equal(badOption.status, 400);

    const submitted = await run('browser_click', { sessionId: sessionA, selector: '#submit-btn' });
    assert.equal(submitted.body.data.navigated, true);
    assert.match(submitted.body.data.url as string, /^sandbox:\/\/dashboard\?/);
    assert.match(submitted.body.data.url as string, /query=hello/);
    assert.match(submitted.body.data.url as string, /mode=strict/);

    const text = await run('browser_get_text', { sessionId: sessionA });
    assert.match(text.body.data.text as string, /Execution Verification Target/);
    const dom = await run('browser_get_dom', { sessionId: sessionA, selector: '#summary' });
    assert.match(dom.body.data.dom as string, /Session Isolation/);

    const back = await run('browser_back', { sessionId: sessionA });
    assert.match(back.body.data.url as string, /^sandbox:\/\/form-test/);

    const shot = await run('browser_screenshot', { sessionId: sessionA });
    assert.equal(shot.body.data.format, 'image/png');
    assert.ok((shot.body.screenshotDataUri as string).startsWith('data:image/png;base64,iVBOR'));

    // Session isolation: session B is still on its own page
    const urlB = await run('browser_get_url', { sessionId: sessionB });
    assert.equal(urlB.body.data.url, 'sandbox://welcome');

    // SSRF: direct navigation and a rejected scheme are both refused
    for (const url of ['http://127.0.0.1:1/', 'http://169.254.169.254/latest/meta-data/', 'file:///etc/passwd']) {
      const blocked = await run('browser_navigate', { sessionId: sessionA, url });
      assert.equal(blocked.status, 400, url);
    }

    // Tab limit
    await run('browser_new_tab', { sessionId: sessionA });
    await run('browser_new_tab', { sessionId: sessionA });
    const overLimit = await run('browser_new_tab', { sessionId: sessionA });
    assert.equal(overLimit.status, 400);

    assert.equal((await run('browser_close_session', { sessionId: sessionA })).status, 200);
    assert.equal((await run('browser_get_url', { sessionId: sessionA })).status, 400);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});
