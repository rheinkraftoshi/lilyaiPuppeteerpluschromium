import {
  executeWorkerTool,
  fetchHealth,
  fetchMcpMetadata,
  fetchOverview,
  OverviewResponse,
  sendMcpRpc,
} from './workbench-api';

export type UnifiedTestStepStatus = 'passed' | 'failed' | 'skipped';
export type UnifiedTestGroup = 'Gateway & Protocol' | 'Resources & Gates' | 'Live Chromium';

export interface UnifiedTestStepResult {
  id: string;
  group: UnifiedTestGroup;
  label: string;
  status: UnifiedTestStepStatus;
  detail: string;
  durationMs: number;
}

export async function runUnifiedVerificationSuite(
  apiKey?: string,
  onProgress?: (steps: UnifiedTestStepResult[]) => void,
): Promise<{ steps: UnifiedTestStepResult[]; lastScreenshot: string | null }> {
  const results: UnifiedTestStepResult[] = [];
  let lastScreenshot: string | null = null;
  let sessionId = '';
  let overview: OverviewResponse | null = null;
  let mcpVersion = '';
  let chromiumAvailable = true;

  const record = async (
    id: string,
    group: UnifiedTestGroup,
    label: string,
    fn: () => Promise<string | { status: UnifiedTestStepStatus; detail: string }>,
  ) => {
    const start = performance.now();
    try {
      const outcome = await fn();
      const status = typeof outcome === 'string' ? 'passed' : outcome.status;
      const detail = typeof outcome === 'string' ? outcome : outcome.detail;
      results.push({ id, group, label, status, detail, durationMs: Math.round(performance.now() - start) });
    } catch (err) {
      results.push({
        id,
        group,
        label,
        status: 'failed',
        detail: err instanceof Error ? err.message : 'Step failed',
        durationMs: Math.round(performance.now() - start),
      });
    }
    onProgress?.([...results]);
  };

  await record('health', 'Gateway & Protocol', 'Gateway health, limits & Chromium status', async () => {
    const body = await fetchHealth();
    const rss = body.chromiumRssMb !== null ? `, rss=${body.chromiumRssMb}MB` : '';
    const ver = body.chromium.version ? `, v=${body.chromium.version}` : '';
    return `worker=${body.worker}, chromium=${body.chromium.state}${ver}${rss}, tools=${body.enabledToolsCount}/${body.totalToolsCount}`;
  });

  await record('overview', 'Gateway & Protocol', 'Overview catalog & live gate flags', async () => {
    overview = await fetchOverview();
    const missingGateMeta = overview.tools.filter((t) => typeof t.enabled !== 'boolean');
    if (missingGateMeta.length > 0) throw new Error(`${missingGateMeta.length} tools missing enabled metadata`);
    return `v${overview.server.version}, ${overview.enabledToolsCount}/${overview.totalToolsCount} enabled, CORS ${overview.corsMode}`;
  });

  await record('mcp-init', 'Gateway & Protocol', 'MCP GET /mcp & initialize version parity', async () => {
    const meta = (await fetchMcpMetadata(apiKey)) as { version?: string; protocolVersion?: string; toolsCount?: number };
    const init = (await sendMcpRpc('initialize', {}, apiKey)) as {
      result?: { protocolVersion?: string; serverInfo?: { version?: string } };
      error?: { message: string };
    };
    if (init.error) throw new Error(init.error.message);
    mcpVersion = init.result?.serverInfo?.version ?? '';
    if (!mcpVersion || meta.version !== mcpVersion) {
      throw new Error(`Version mismatch: GET /mcp=${meta.version}, initialize=${mcpVersion}`);
    }
    if (overview && meta.toolsCount !== overview.enabledToolsCount) {
      throw new Error(`toolsCount mismatch: GET /mcp=${meta.toolsCount}, overview=${overview.enabledToolsCount}`);
    }
    return `v${mcpVersion}, MCP ${init.result?.protocolVersion}, toolsCount=${meta.toolsCount}`;
  });

  await record('mcp-tools', 'Gateway & Protocol', 'MCP tools/list count & Zod schema validation', async () => {
    const rpc = (await sendMcpRpc('tools/list', {}, apiKey)) as {
      result?: { tools?: Array<{ name: string; inputSchema?: Record<string, unknown> }> };
      error?: { message: string };
    };
    if (rpc.error) throw new Error(rpc.error.message);
    const listed = rpc.result?.tools ?? [];
    if (overview && listed.length !== overview.enabledToolsCount) {
      throw new Error(`Expected ${overview.enabledToolsCount} enabled tools, got ${listed.length}`);
    }
    const disabledNames = new Set((overview?.tools ?? []).filter((t) => t.enabled === false).map((t) => t.name));
    const leaked = listed.filter((t) => disabledNames.has(t.name as never));
    if (leaked.length > 0) throw new Error(`Disabled tools leaked in tools/list: ${leaked.map((t) => t.name).join(', ')}`);
    const invalidSchemas = listed.filter((t) => t.inputSchema?.type !== 'object' || !t.inputSchema?.properties);
    if (invalidSchemas.length > 0) throw new Error(`${invalidSchemas.length} tools missing object inputSchema`);
    const scroll = listed.find((t) => t.name === 'browser_scroll');
    const dirProp = (scroll?.inputSchema?.properties as Record<string, Record<string, unknown>> | undefined)?.direction;
    if (!Array.isArray(dirProp?.enum) || dirProp?.default !== 'down') {
      throw new Error('Zod enum/default constraint missing on browser_scroll.direction');
    }
    return `${listed.length} enabled tools verified with Zod JSON Schemas`;
  });

  await record('resources', 'Resources & Gates', 'MCP resources/list & sandbox/metrics read', async () => {
    const list = (await sendMcpRpc('resources/list', {}, apiKey)) as { result?: { resources?: Array<{ uri: string }> }; error?: { message: string } };
    if (list.error) throw new Error(list.error.message);
    const uris = (list.result?.resources ?? []).map((r) => r.uri);
    if (!uris.includes('sandbox://welcome') || !uris.includes('mcp://lilyai/metrics')) {
      throw new Error('Expected sandbox://welcome and mcp://lilyai/metrics resources');
    }
    const read = (await sendMcpRpc('resources/read', { uri: 'sandbox://welcome' }, apiKey)) as {
      result?: { contents?: Array<{ text?: string }> };
      error?: { message: string };
    };
    if (read.error || !read.result?.contents?.[0]?.text?.includes('LilyAi Browser MCP Sandbox')) {
      throw new Error(read.error?.message || 'sandbox://welcome content mismatch');
    }
    return `${uris.length} resources readable`;
  });

  await record('gate-enforce', 'Resources & Gates', 'Disabled feature-gate refusal check', async () => {
    const disabled = (overview?.tools ?? []).find((t) => t.enabled === false);
    if (!disabled) {
      return { status: 'skipped', detail: 'All optional tool gates are currently enabled on this server' };
    }
    const res = await executeWorkerTool(disabled.name, { sessionId: 'sess_gate_check' }, apiKey);
    if (res.ok || !res.error?.includes('disabled on this server')) {
      throw new Error(`Expected disabled refusal for ${disabled.name}, got: ${res.error || 'ok'}`);
    }
    return `${disabled.name} refused (${disabled.gateEnv}=false)`;
  });

  await record('create-session', 'Live Chromium', 'Launch isolated Chromium context', async () => {
    const res = await executeWorkerTool('browser_create_session', { initialUrl: 'sandbox://welcome' }, apiKey);
    if (!res.ok || !res.sessionId) {
      if (res.error && /chromium|chrome|executable|not found|failed to launch/i.test(res.error)) {
        chromiumAvailable = false;
        return { status: 'skipped', detail: `Chromium unavailable: ${res.error}` };
      }
      throw new Error(res.error || 'Failed to create session');
    }
    sessionId = res.sessionId;
    return `session=${sessionId}`;
  });

  if (!chromiumAvailable || !sessionId) {
    await record('chromium-skipped', 'Live Chromium', 'Browser navigation, snapshot, extraction & SSRF checks', async () => ({
      status: 'skipped',
      detail: 'Skipped because no Chromium browser binary is available in this runtime',
    }));
    return { steps: results, lastScreenshot };
  }

  await record('click-nav', 'Live Chromium', 'Click link & verify navigated/url fields', async () => {
    const res = await executeWorkerTool('browser_click', { sessionId, selector: '#nav-form' }, apiKey);
    if (!res.ok) throw new Error(res.error || 'Click failed');
    if (res.data?.navigated !== true) throw new Error(`Expected navigated=true, got ${String(res.data?.navigated)}`);
    return `navigated=${String(res.data?.navigated)}, url=${String(res.data?.url)}`;
  });

  await record('snapshot-interact', 'Live Chromium', 'Snapshot refs, type & select dropdown', async () => {
    const snap = await executeWorkerTool('browser_snapshot', { sessionId }, apiKey);
    if (!snap.ok) throw new Error(snap.error || 'Snapshot failed');
    const elements = (snap.data?.elements as Array<{ ref: string }>) ?? [];
    if (elements.length === 0) throw new Error('Snapshot returned no interactive elements');
    const typed = await executeWorkerTool('browser_type', { sessionId, selector: '#query-input', text: 'LilyAi check' }, apiKey);
    if (!typed.ok) throw new Error(typed.error || 'Type failed');
    const selected = await executeWorkerTool('browser_select', { sessionId, selector: '#mode-select', value: 'strict' }, apiKey);
    if (!selected.ok) throw new Error(selected.error || 'Select failed');
    return `${elements.length} refs captured, input & select verified`;
  });

  await record('extract-content', 'Live Chromium', 'Extract text, links & markdown', async () => {
    const textRes = await executeWorkerTool('browser_get_text', { sessionId }, apiKey);
    if (!textRes.ok || textRes.data?.untrustedContent !== true) throw new Error(textRes.error || 'Get text failed');
    const linksRes = await executeWorkerTool('browser_get_links', { sessionId }, apiKey);
    if (!linksRes.ok) throw new Error(linksRes.error || 'Get links failed');
    const mdRes = await executeWorkerTool('browser_extract_markdown', { sessionId }, apiKey);
    if (!mdRes.ok) throw new Error(mdRes.error || 'Extract markdown failed');
    return `text, ${String(linksRes.data?.total ?? 0)} links & markdown verified`;
  });

  await record('screenshot', 'Live Chromium', 'Capture real PNG Chromium screenshot', async () => {
    const shot = await executeWorkerTool('browser_screenshot', { sessionId }, apiKey);
    if (!shot.ok || !shot.screenshotDataUri?.startsWith('data:image/png;base64,')) {
      throw new Error(shot.error || 'PNG screenshot failed');
    }
    lastScreenshot = shot.screenshotDataUri;
    return 'PNG snapshot captured';
  });

  await record('ssrf-block', 'Live Chromium', 'SSRF guard blocks cloud metadata target', async () => {
    const blocked = await executeWorkerTool(
      'browser_navigate',
      { sessionId, url: 'http://169.254.169.254/latest/meta-data/' },
      apiKey,
    );
    if (blocked.ok) throw new Error('Expected SSRF target to be blocked');
    return blocked.error || 'Blocked private metadata target';
  });

  await record('cleanup', 'Live Chromium', 'Close isolated Chromium context', async () => {
    const closed = await executeWorkerTool('browser_close_session', { sessionId }, apiKey);
    if (!closed.ok) throw new Error(closed.error || 'Close session failed');
    return `closed ${sessionId}`;
  });

  return { steps: results, lastScreenshot };
}
