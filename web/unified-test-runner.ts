import { executeWorkerTool, sendMcpRpc } from './workbench-api';

export interface UnifiedTestStepResult {
  id: string;
  label: string;
  passed: boolean;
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

  const record = async (id: string, label: string, fn: () => Promise<string>) => {
    const start = performance.now();
    try {
      const detail = await fn();
      results.push({ id, label, passed: true, detail, durationMs: Math.round(performance.now() - start) });
    } catch (err) {
      results.push({
        id,
        label,
        passed: false,
        detail: err instanceof Error ? err.message : 'Step failed',
        durationMs: Math.round(performance.now() - start),
      });
    }
    onProgress?.([...results]);
  };

  await record('health', 'Gateway & worker health check', async () => {
    const res = await fetch('/health');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { status: string; worker: string };
    return `status=${body.status}, worker=${body.worker}`;
  });

  await record('mcp-list', 'MCP Streamable HTTP tools/list (19 tools)', async () => {
    const rpc = (await sendMcpRpc('tools/list', {}, apiKey)) as { result?: { tools?: unknown[] }; error?: { message: string } };
    if (rpc.error) throw new Error(rpc.error.message);
    const count = rpc.result?.tools?.length ?? 0;
    if (count !== 19) throw new Error(`Expected 19 tools, got ${count}`);
    return `19 tools registered on POST /mcp`;
  });

  await record('create-session', 'Create isolated Chromium context', async () => {
    const res = await executeWorkerTool('browser_create_session', { initialUrl: 'sandbox://welcome' }, apiKey);
    if (!res.ok || !res.sessionId) throw new Error(res.error || 'Failed to create session');
    sessionId = res.sessionId;
    return `session=${sessionId}`;
  });

  if (sessionId) {
    await record('click-nav', 'Click link & navigate to form page', async () => {
      const res = await executeWorkerTool('browser_click', { sessionId, selector: '#nav-form' }, apiKey);
      if (!res.ok) throw new Error(res.error || 'Click failed');
      return `navigatedTo=${String(res.data?.navigatedTo)}`;
    });

    await record('type-select', 'Type input & select dropdown option', async () => {
      const typed = await executeWorkerTool('browser_type', { sessionId, selector: '#query-input', text: 'LilyAi check' }, apiKey);
      if (!typed.ok) throw new Error(typed.error || 'Type failed');
      const selected = await executeWorkerTool('browser_select', { sessionId, selector: '#mode-select', value: 'strict' }, apiKey);
      if (!selected.ok) throw new Error(selected.error || 'Select failed');
      return 'input & select state verified';
    });

    await record('screenshot', 'Extract text & capture Chromium snapshot', async () => {
      const textRes = await executeWorkerTool('browser_get_text', { sessionId }, apiKey);
      if (!textRes.ok) throw new Error(textRes.error || 'Get text failed');
      const shot = await executeWorkerTool('browser_screenshot', { sessionId }, apiKey);
      if (!shot.ok || !shot.screenshotDataUri) throw new Error(shot.error || 'Screenshot failed');
      lastScreenshot = shot.screenshotDataUri;
      return 'snapshot captured';
    });

    await record('ssrf-block', 'SSRF guard blocks cloud metadata target', async () => {
      const blocked = await executeWorkerTool(
        'browser_navigate',
        { sessionId, url: 'http://169.254.169.254/latest/meta-data/' },
        apiKey,
      );
      if (blocked.ok) throw new Error('Expected SSRF target to be blocked');
      return blocked.error || 'Blocked private metadata target';
    });

    await record('cleanup', 'Close isolated Chromium context', async () => {
      const closed = await executeWorkerTool('browser_close_session', { sessionId }, apiKey);
      if (!closed.ok) throw new Error(closed.error || 'Close session failed');
      return `closed ${sessionId}`;
    });
  }

  return { steps: results, lastScreenshot };
}
