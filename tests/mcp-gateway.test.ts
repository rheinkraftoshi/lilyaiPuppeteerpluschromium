import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { parseDuckDuckGoHtml } from '../browser-worker/web-search.js';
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
    allowedOrigins: ['*'],
    taskQueueTimeoutMs: 30_000,
    logBufferSize: 200,
    allowUploads: true,
    maxUploadBytes: 5 * 1024 * 1024,
    allowEvaluate: false,
    allowCookieAccess: false,
    defaultLocale: null,
    blockHeavyResources: false,
    allowPopupsAsTabs: true,
    blockWebSockets: true,
    searchEndpointUrl: null,
    ...overrides,
  };
}

test('MCP Streamable HTTP protocol, auth, resources, concurrency queue, and browser tools', async () => {
  const { app, store, dispose } = createGatewayApp(createTestConfig());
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
    const toolNames = (batchBody[0].result.tools as Array<{ name: string }>).map((t) => t.name);
    // 19 original tools + 22 new ones, minus the 6 that are off by default (evaluate, cookies, storage).
    assert.equal(toolNames.length, 35);
    for (const name of ['browser_snapshot', 'browser_wait_for', 'browser_fill_form', 'browser_upload_file', 'browser_pdf', 'browser_get_metadata', 'browser_search']) {
      assert.ok(toolNames.includes(name), `${name} should be listed`);
    }
    for (const name of ['browser_evaluate', 'browser_get_cookies', 'browser_set_cookies', 'browser_clear_cookies', 'browser_get_storage', 'browser_set_storage']) {
      assert.ok(!toolNames.includes(name), `${name} should be hidden while disabled`);
    }
    assert.equal((batchBody[1].result.resources as unknown[]).length, 5);

    const disabledRes = await fetch(`${baseUrl}/api/tools/execute`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ tool: 'browser_evaluate', arguments: { sessionId: 'sess_none', expression: '1+1' } }),
    });
    assert.equal(disabledRes.status, 400);
    assert.match(((await disabledRes.json()) as { error: string }).error, /disabled on this server/);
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
    dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});

test('real Chromium: navigate, type, select, submit, extract, screenshot, SSRF and isolation', async () => {
  const { app, store, dispose } = createGatewayApp(createTestConfig());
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
    dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});

function requestWithOrigin(port: number, method: string, origin: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; allowOrigin: string | undefined }>((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port, path: '/mcp', method, headers: { origin, ...headers } },
      (res) => {
        res.resume();
        res.on('end', () => resolve({ status: res.statusCode ?? 0, allowOrigin: res.headers['access-control-allow-origin'] as string | undefined }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

test('CORS: restricted origins are refused, allowed and wildcard origins work', async () => {
  const restricted = createGatewayApp(createTestConfig({ allowedOrigins: ['https://allowed.example'] }));
  const server = restricted.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const port = (server.address() as { port: number }).port;
  try {
    const allowed = await requestWithOrigin(port, 'OPTIONS', 'https://allowed.example');
    assert.equal(allowed.status, 204);
    assert.equal(allowed.allowOrigin, 'https://allowed.example');

    const refused = await requestWithOrigin(port, 'OPTIONS', 'https://evil.example');
    assert.equal(refused.status, 403);
    assert.equal(refused.allowOrigin, undefined);

    // Same-origin calls (the bundled workbench UI) are always accepted.
    const same = await requestWithOrigin(port, 'OPTIONS', `http://127.0.0.1:${port}`, { host: `127.0.0.1:${port}` });
    assert.equal(same.status, 204);
  } finally {
    restricted.dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await restricted.store.shutdown();
  }

  const open = createGatewayApp(createTestConfig());
  const openServer = open.app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => openServer.once('listening', () => resolve()));
  try {
    const res = await requestWithOrigin((openServer.address() as { port: number }).port, 'OPTIONS', 'https://anything.example');
    assert.equal(res.status, 204);
    assert.equal(res.allowOrigin, '*');
  } finally {
    open.dispose();
    openServer.closeAllConnections();
    await new Promise<void>((resolve) => openServer.close(() => resolve()));
    await open.store.shutdown();
  }
});

test('real Chromium: refs, waiting, forms, pointer, dialogs, uploads, content, diagnostics and advanced tools', async () => {
  const { app, store, dispose } = createGatewayApp(createTestConfig({ allowEvaluate: true, allowCookieAccess: true }));
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const headers = { 'content-type': 'application/json', authorization: 'Bearer secret-test-key' };

  const run = async (tool: string, args: Record<string, unknown>) => {
    const res = await fetch(`${baseUrl}/api/tools/execute`, { method: 'POST', headers, body: JSON.stringify({ tool, arguments: args }) });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };

  try {
    const created = await run('browser_create_session', { initialUrl: 'sandbox://widgets' });
    assert.equal(created.status, 200);
    const sessionId = created.body.sessionId as string;

    // --- snapshot and refs ---
    const snap = await run('browser_snapshot', { sessionId });
    assert.equal(snap.status, 200);
    assert.equal(snap.body.data.untrustedContent, true);
    const elements = snap.body.data.elements as Array<{ ref: string; role: string; name: string }>;
    const byName = (name: string) => elements.find((e) => e.name === name);
    assert.ok(byName('Show alert') && byName('Show confirm') && byName('Menu'), 'buttons should be listed');
    assert.equal(byName('I agree')?.role, 'checkbox');
    assert.equal(byName('Show alert')?.role, 'button');
    assert.equal((await run('browser_click', { sessionId, ref: 'e999' })).status, 400);
    assert.equal((await run('browser_click', { sessionId })).status, 400); // neither selector nor ref

    // --- waiting ---
    assert.equal((await run('browser_wait_for', { sessionId, selector: '#late', timeoutMs: 5000 })).status, 200);
    assert.equal((await run('browser_wait_for', { sessionId, text: 'Loaded later', timeoutMs: 2000 })).status, 200);
    const timedOut = await run('browser_wait_for', { sessionId, text: 'never-appears', timeoutMs: 300 });
    assert.equal(timedOut.status, 400);
    assert.match(timedOut.body.error as string, /Timed out/);
    assert.equal((await run('browser_wait_for', { sessionId })).status, 400); // no condition

    // --- hover (by ref) reveals the menu ---
    const hovered = await run('browser_hover', { sessionId, ref: byName('Menu')!.ref });
    assert.equal(hovered.status, 200);
    assert.equal((await run('browser_wait_for', { sessionId, selector: '#menu-items', timeoutMs: 2000 })).status, 200);

    // --- drag and drop ---
    assert.equal((await run('browser_drag', { sessionId, fromSelector: '#drag-src', toSelector: '#drop-zone' })).status, 200);
    const dropped = await run('browser_get_text', { sessionId, selector: '#drop-zone' });
    assert.equal(dropped.body.data.text, 'Dropped!');

    // --- dialogs: click returns early instead of hanging ---
    const alertClick = await run('browser_click', { sessionId, selector: '#alert-btn' });
    assert.equal(alertClick.status, 200);
    assert.equal(alertClick.body.data.dialog.type, 'alert');
    const alertHandled = await run('browser_handle_dialog', { sessionId, action: 'accept' });
    assert.equal(alertHandled.body.data.handled.resolution, 'accepted');
    assert.equal((await run('browser_get_text', { sessionId, selector: '#dialog-result' })).body.data.text, 'alert closed');

    const confirmClick = await run('browser_click', { sessionId, selector: '#confirm-btn' });
    assert.equal(confirmClick.body.data.dialog.type, 'confirm');
    await run('browser_handle_dialog', { sessionId, action: 'dismiss' });
    assert.equal((await run('browser_get_text', { sessionId, selector: '#dialog-result' })).body.data.text, 'cancelled');
    assert.equal((await run('browser_handle_dialog', { sessionId, action: 'accept' })).status, 400); // nothing open

    // --- forms ---
    const filled = await run('browser_fill_form', {
      sessionId,
      fields: [
        { selector: '#agree', value: true },
        { selector: '#color-input', value: '#ff0000' },
      ],
    });
    assert.equal(filled.status, 200);
    const state = await run('browser_evaluate', {
      sessionId,
      expression: "({ agree: document.getElementById('agree').checked, color: document.getElementById('color-input').value })",
    });
    assert.deepEqual(state.body.data.result, { agree: true, color: '#ff0000' });
    const badField = await run('browser_fill_form', { sessionId, fields: [{ selector: '#drop-zone', value: 'x' }] });
    assert.equal(badField.status, 400);
    assert.match(badField.body.error as string, /Field 1/);

    // --- uploads ---
    const uploaded = await run('browser_upload_file', {
      sessionId,
      selector: '#upload-input',
      fileName: '../evil/hello.txt',
      contentBase64: Buffer.from('hello world').toString('base64'),
    });
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.body.data.fileName, 'hello.txt');
    assert.equal((await run('browser_get_text', { sessionId, selector: '#file-info' })).body.data.text, 'hello.txt (11 bytes)');
    assert.equal((await run('browser_upload_file', { sessionId, selector: '#upload-input', fileName: 'a.txt', contentBase64: '***' })).status, 400);
    assert.equal(
      (await run('browser_upload_file', { sessionId, selector: '#agree', fileName: 'a.txt', contentBase64: 'aGk=' })).status,
      400,
    );

    // --- content ---
    const links = await run('browser_get_links', { sessionId });
    const linkList = links.body.data.links as Array<{ href: string; external: boolean }>;
    assert.ok(linkList.some((l) => l.href === 'sandbox://welcome' && !l.external));
    assert.ok(linkList.some((l) => l.href === 'https://example.com/docs?token=abc' && l.external));

    const md = await run('browser_extract_markdown', { sessionId });
    const markdown = md.body.data.markdown as string;
    assert.match(markdown, /# Widgets Lab/);
    assert.match(markdown, /- Alpha/);
    assert.match(markdown, /Beta \*\*bold\*\*/);
    assert.match(markdown, /\| Name \| Value \|/);
    assert.match(markdown, /\| Sessions \| 2 \|/);
    assert.ok(!markdown.includes('Welcome page'), 'nav is dropped in main-content mode');
    const fullMd = await run('browser_extract_markdown', { sessionId, mainContentOnly: false });
    assert.match(fullMd.body.data.markdown as string, /\[Welcome page\]\(sandbox:\/\/welcome\)/);

    // --- screenshots and PDF ---
    const element = await run('browser_screenshot', { sessionId, selector: '#metrics' });
    assert.ok((element.body.screenshotDataUri as string).startsWith('data:image/png;base64,iVBOR'));
    const annotated = await run('browser_screenshot', { sessionId, annotate: true });
    assert.equal(annotated.body.data.annotated, true);
    assert.ok((annotated.body.data.annotatedElements as unknown[]).length >= 3);
    const pdf = await run('browser_pdf', { sessionId });
    assert.equal(pdf.body.data.format, 'application/pdf');
    assert.ok((pdf.body.attachmentDataUri as string).startsWith('data:application/pdf;base64,JVBER'));

    // --- diagnostics ---
    const logs = await run('browser_get_console_logs', { sessionId });
    const entries = logs.body.data.entries as Array<{ type: string; text: string }>;
    assert.ok(entries.some((e) => e.type === 'log' && e.text === 'widgets-ready'));
    assert.ok(entries.some((e) => e.type === 'error' && e.text === 'widgets-sample-error'));
    assert.equal((logs.body.data.dialogs as unknown[]).length, 2);
    const errorsOnly = await run('browser_get_console_logs', { sessionId, level: 'error', clear: true });
    assert.ok((errorsOnly.body.data.entries as Array<{ type: string }>).every((e) => e.type === 'error' || e.type === 'pageerror'));
    assert.equal((await run('browser_get_console_logs', { sessionId })).body.data.returned, 0);

    const net = await run('browser_get_network_log', { sessionId, urlContains: '/ping' });
    assert.equal((net.body.data.entries as Array<{ status: number }>)[0]?.status, 404);
    const failed = await run('browser_get_network_log', { sessionId, failedOnly: true });
    assert.ok((failed.body.data.entries as Array<{ url: string }>).some((e) => e.url.endsWith('/ping')));

    // --- advanced: evaluate ---
    assert.equal((await run('browser_evaluate', { sessionId, expression: '1 + 1' })).body.data.result, 2);
    const boom = await run('browser_evaluate', { sessionId, expression: 'throw new Error("boom")' });
    assert.equal(boom.status, 400);
    assert.match(boom.body.error as string, /boom/);
    const spin = await run('browser_evaluate', { sessionId, expression: 'while (true) {}', timeoutMs: 300 });
    assert.equal(spin.status, 400);
    assert.match(spin.body.error as string, /terminated/);
    assert.equal((await run('browser_get_url', { sessionId })).status, 200, 'tab must still respond after a terminated script');

    // --- advanced: cookies and storage ---
    assert.equal((await run('browser_set_cookies', { sessionId, cookies: [{ name: 'k', value: 'v' }] })).body.data.set, 1);
    const cookies = await run('browser_get_cookies', { sessionId });
    assert.ok((cookies.body.data.cookies as Array<{ name: string; value: string }>).some((c) => c.name === 'k' && c.value === 'v'));
    assert.equal((await run('browser_clear_cookies', { sessionId, names: ['k'] })).body.data.removed, 1);
    assert.equal((await run('browser_get_cookies', { sessionId })).body.data.count, 0);

    await run('browser_set_storage', { sessionId, key: 'a', value: '1' });
    assert.equal((await run('browser_get_storage', { sessionId, key: 'a' })).body.data.value, '1');
    await run('browser_set_storage', { sessionId, key: 'a' });
    assert.equal((await run('browser_get_storage', { sessionId, key: 'a' })).body.data.value, null);

    // --- advanced: viewport and emulation ---
    await run('browser_set_viewport', { sessionId, width: 500, height: 700 });
    assert.equal((await run('browser_evaluate', { sessionId, expression: 'window.innerWidth' })).body.data.result, 500);
    await run('browser_emulate', { sessionId, colorScheme: 'dark' });
    assert.equal(
      (await run('browser_evaluate', { sessionId, expression: "matchMedia('(prefers-color-scheme: dark)').matches" })).body.data.result,
      true,
    );
    assert.equal((await run('browser_emulate', { sessionId, device: 'iPhone 13' })).status, 200);
    const unknownDevice = await run('browser_emulate', { sessionId, device: 'Nokia 3310' });
    assert.equal(unknownDevice.status, 400);
    assert.match(unknownDevice.body.error as string, /Unknown device/);
    assert.equal((await run('browser_emulate', { sessionId, timezoneId: 'Not/AZone' })).status, 400);
    assert.equal((await run('browser_emulate', { sessionId })).status, 400);

    // --- fill_form with submit navigates ---
    await run('browser_navigate', { sessionId, url: 'sandbox://form-test' });
    const submitted = await run('browser_fill_form', {
      sessionId,
      fields: [
        { selector: '#mode-select', value: 'strict' },
        { selector: '#query-input', value: 'hi' },
      ],
      submit: true,
    });
    assert.equal(submitted.status, 200);
    assert.equal(submitted.body.data.navigated, true);
    assert.match(submitted.body.data.url as string, /^sandbox:\/\/dashboard\?.*query=hi/);
  } finally {
    dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});

test('metadata parity: Zod-generated inputSchemas, version/count sync, gate flags, and MCP session TTL pruning', async () => {
  const { app, store, dispose, pruneIdleMcpSessions, getActiveMcpSessionCount } = createGatewayApp(
    createTestConfig({ sessionIdleTimeoutMs: 1_000, allowedOrigins: ['https://allowed.example'] }),
  );
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', () => resolve()));
  const baseUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const authHeaders = { 'content-type': 'application/json', authorization: 'Bearer secret-test-key' };

  try {
    const health = (await (await fetch(`${baseUrl}/health`)).json()) as Record<string, any>;
    assert.equal(health.version, '1.2.0');
    assert.equal(health.corsMode, 'restricted');
    assert.equal(health.enabledToolsCount, 35);
    assert.equal(health.totalToolsCount, 41);
    assert.equal(health.limits.allowEvaluate, false);
    assert.equal(health.limits.allowCookieAccess, false);
    assert.equal(health.limits.allowUploads, true);
    assert.equal(health.limits.maxUploadBytes, 5 * 1024 * 1024);
    assert.equal(health.limits.defaultLocale, null);
    assert.equal(health.limits.blockHeavyResources, false);
    assert.equal(health.limits.allowPopupsAsTabs, true);
    assert.equal(health.limits.blockWebSockets, true);
    assert.equal(health.limits.searchProvider, 'duckduckgo');

    const overview = (await (await fetch(`${baseUrl}/api/overview`)).json()) as Record<string, any>;
    assert.equal(overview.server.version, '1.2.0');
    assert.equal(overview.enabledToolsCount, 35);
    assert.equal(overview.totalToolsCount, 41);
    assert.equal(overview.corsMode, 'restricted');
    assert.equal(overview.limits.searchProvider, 'duckduckgo');
    assert.ok(overview.chromium && typeof overview.chromium.state === 'string');
    const evalMeta = (overview.tools as Array<Record<string, any>>).find((t) => t.name === 'browser_evaluate');
    assert.equal(evalMeta?.enabled, false);
    assert.equal(evalMeta?.gateEnv, 'ALLOW_EVALUATE');
    const uploadMeta = (overview.tools as Array<Record<string, any>>).find((t) => t.name === 'browser_upload_file');
    assert.equal(uploadMeta?.enabled, true);
    assert.equal(uploadMeta?.gateEnv, 'ALLOW_UPLOADS');

    const mcpMeta = (await (await fetch(`${baseUrl}/mcp`, { headers: { authorization: 'Bearer secret-test-key' } })).json()) as Record<string, any>;
    assert.equal(mcpMeta.version, '1.2.0');
    assert.equal(mcpMeta.toolsCount, 35);
    assert.equal(mcpMeta.totalToolsCount, 41);

    const init = (await (
      await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize' }),
      })
    ).json()) as { result: { serverInfo: { version: string }; protocolVersion: string } };
    assert.equal(init.result.serverInfo.version, mcpMeta.version);
    assert.equal(init.result.protocolVersion, mcpMeta.protocolVersion);
    assert.equal(getActiveMcpSessionCount(), 1);
    assert.equal(pruneIdleMcpSessions(Date.now() + 5_000), 1);
    assert.equal(getActiveMcpSessionCount(), 0);

    const listBody = (await (
      await fetch(`${baseUrl}/mcp`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
      })
    ).json()) as { result: { tools: Array<{ name: string; inputSchema: Record<string, any> }> } };
    const tools = listBody.result.tools;
    assert.equal(tools.length, mcpMeta.toolsCount);

    const clickSchema = tools.find((t) => t.name === 'browser_click')!.inputSchema;
    assert.equal(clickSchema.properties.ref.pattern, '^e\\d{1,5}$');
    assert.equal(clickSchema.properties.selector.maxLength, 300);

    const scrollSchema = tools.find((t) => t.name === 'browser_scroll')!.inputSchema;
    assert.deepEqual(scrollSchema.properties.direction.enum, ['up', 'down', 'top', 'bottom']);
    assert.equal(scrollSchema.properties.direction.default, 'down');
    assert.ok(!scrollSchema.required.includes('direction'), 'io:input keeps defaulted direction optional');

    const fillSchema = tools.find((t) => t.name === 'browser_fill_form')!.inputSchema;
    assert.equal(fillSchema.properties.fields.minItems, 1);
    assert.equal(fillSchema.properties.fields.maxItems, 25);
    assert.ok(Array.isArray(fillSchema.properties.fields.items.properties.value.anyOf));

    const shotSchema = tools.find((t) => t.name === 'browser_screenshot')!.inputSchema;
    assert.deepEqual(shotSchema.properties.format.enum, ['png', 'jpeg', 'webp']);
    assert.equal(shotSchema.properties.quality.minimum, 1);
    assert.equal(shotSchema.properties.quality.maximum, 100);
    assert.equal(shotSchema.properties.maxWidth.minimum, 200);
    assert.equal(shotSchema.properties.maxWidth.maximum, 3840);

    const emulateSchema = tools.find((t) => t.name === 'browser_emulate')!.inputSchema;
    assert.ok(emulateSchema.properties.locale.pattern);
    assert.deepEqual(emulateSchema.properties.blockResources.items.enum, ['image', 'media', 'font', 'stylesheet']);

    assert.ok(tools.find((t) => t.name === 'browser_get_metadata'));
    const searchSchema = tools.find((t) => t.name === 'browser_search')!.inputSchema;
    assert.ok(searchSchema.required.includes('query'));
    assert.deepEqual(searchSchema.properties.safeSearch.enum, ['off', 'moderate', 'strict']);
  } finally {
    dispose();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await store.shutdown();
  }
});

test('web-search: parseDuckDuckGoHtml unwraps uddg redirects, decodes entities, filters SSRF targets, and caps results', () => {
  const sampleHtml = [
    '<div class="result__body"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fdocs%3Fa%3D1%26b%3D2">Example &amp; Docs</a><a class="result__snippet">Read &quot;great&quot; guides &#x27;here&#x27; &#99999999;</a></div></div>',
    '<div class="result__body"><a class="result__a" href="//duckduckgo.com/l/?uddg=http%3A%2F%2F169.254.169.254%2Flatest%2Fmeta-data%2F">Metadata</a><a class="result__snippet">Should be blocked</a></div></div>',
    '<div class="result__body"><a class="result__a" href="https://nodejs.org/en/docs">Node.js Docs</a><div class="result__snippet">Official Node.js reference</div></div></div>',
    '<div class="result__body"><a class="result__a" href="https://example.org/third">Third Result</a><div class="result__snippet">Trimmed by maxResults</div></div></div>',
  ].join('\n');

  const parsed = parseDuckDuckGoHtml(sampleHtml, 2);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].url, 'https://example.com/docs?a=1&b=2');
  assert.equal(parsed[0].title, 'Example & Docs');
  assert.match(parsed[0].snippet, /Read "great" guides 'here'/);
  assert.equal(parsed[0].displayUrl, 'example.com/docs');
  assert.equal(parsed[1].url, 'https://nodejs.org/en/docs');
});
