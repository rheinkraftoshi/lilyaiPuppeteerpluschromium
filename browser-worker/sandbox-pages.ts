export interface SandboxPage {
  url: string;
  title: string;
  html: string;
}

const SANDBOX_PAGES: Record<string, SandboxPage> = {
  'sandbox://welcome': {
    url: 'sandbox://welcome',
    title: 'LilyAi Browser Sandbox — Welcome',
    html: `<!doctype html>
<html lang="en">
  <head><title>LilyAi Browser Sandbox — Welcome</title></head>
  <body>
    <header>
      <h1>LilyAi Browser MCP Sandbox</h1>
      <nav>
        <a id="nav-form" href="sandbox://form-test">Open Form Test</a>
        <a id="nav-dashboard" href="sandbox://dashboard">Open Metrics Test</a>
      </nav>
    </header>
    <main>
      <p class="lead">Isolated browser session ready for navigation, DOM inspection, and form automation.</p>
      <ul id="capabilities">
        <li>SSRF protection active for private IP ranges and metadata endpoints.</li>
        <li>Maximum 3 tabs per session with 5-minute idle cleanup.</li>
        <li>Structured JSON-RPC 2.0 MCP responses over Streamable HTTP.</li>
      </ul>
      <button id="primary-cta" type="button" data-action="acknowledge">Acknowledge Ready</button>
    </main>
  </body>
</html>`,
  },
  'sandbox://form-test': {
    url: 'sandbox://form-test',
    title: 'LilyAi Sandbox — Interactive Form',
    html: `<!doctype html>
<html lang="en">
  <head><title>LilyAi Sandbox — Interactive Form</title></head>
  <body>
    <h1>Automation Form Target</h1>
    <form id="task-form" action="sandbox://dashboard">
      <label for="query-input">Search Query</label>
      <input id="query-input" name="query" type="text" placeholder="Enter automation query" value="" />
      <label for="mode-select">Execution Mode</label>
      <select id="mode-select" name="mode">
        <option value="standard">Standard</option>
        <option value="strict">Strict Verification</option>
        <option value="fast">Fast Extract</option>
      </select>
      <button id="submit-btn" type="submit">Submit Task</button>
    </form>
    <a id="back-home" href="sandbox://welcome">Return to Welcome</a>
  </body>
</html>`,
  },
  'sandbox://dashboard': {
    url: 'sandbox://dashboard',
    title: 'LilyAi Sandbox — Verification Page',
    html: `<!doctype html>
<html lang="en">
  <head><title>LilyAi Sandbox — Verification Page</title></head>
  <body>
    <h1>Execution Verification Target</h1>
    <section id="summary">
      <p>Navigation target verified inside isolated sandbox context.</p>
      <table>
        <thead><tr><th>Check</th><th>Status</th></tr></thead>
        <tbody>
          <tr><td>Session Isolation</td><td>PASS</td></tr>
          <tr><td>SSRF Policy</td><td>ENFORCED</td></tr>
          <tr><td>DOM Parser</td><td>READY</td></tr>
        </tbody>
      </table>
    </section>
    <a id="return-welcome" href="sandbox://welcome">Back to Welcome</a>
  </body>
</html>`,
  },
};

export function resolveSandboxPage(url: string): SandboxPage | null {
  return SANDBOX_PAGES[url] ?? null;
}

export function listSandboxUrls(): string[] {
  return Object.keys(SANDBOX_PAGES);
}

/**
 * Real Chromium cannot load a custom `sandbox://` scheme, so sandbox pages are served from memory
 * (via request interception) under this reserved host and mapped back to `sandbox://` for callers.
 */
export const SANDBOX_HOST = 'sandbox.lilyai.test';

export function toPublicSandboxUrl(url: string): string {
  return url.startsWith('sandbox://') ? `https://${SANDBOX_HOST}/${url.slice('sandbox://'.length)}` : url;
}

export function fromPublicSandboxUrl(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.hostname === SANDBOX_HOST) {
      return `sandbox://${parsed.pathname.replace(/^\//, '')}${parsed.search}`;
    }
  } catch {
    // Not a parseable URL (e.g. about:blank): return unchanged.
  }
  return url;
}

export function rewriteSandboxHtml(html: string): string {
  return html.replaceAll('sandbox://', `https://${SANDBOX_HOST}/`);
}

export function resolveSandboxByPath(pathname: string): SandboxPage | null {
  return resolveSandboxPage(`sandbox://${pathname.replace(/^\//, '')}`);
}
