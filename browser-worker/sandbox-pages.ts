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
  'sandbox://widgets': {
    url: 'sandbox://widgets',
    title: 'LilyAi Sandbox — Widgets Lab',
    html: `<!doctype html>
<html lang="en">
  <head><title>LilyAi Sandbox — Widgets Lab</title></head>
  <body>
    <main>
      <h1>Widgets Lab</h1>
      <p>Interactive elements for hover, drag, dialogs, uploads, waiting and content extraction.</p>
      <nav>
        <a id="link-welcome" href="sandbox://welcome">Welcome page</a>
        <a id="link-docs" href="https://example.com/docs?token=abc">External docs</a>
      </nav>

      <div id="menu">
        <button id="menu-btn" type="button">Menu</button>
        <ul id="menu-items" hidden><li><a id="menu-dashboard" href="sandbox://dashboard">Dashboard</a></li></ul>
      </div>

      <h2>Drag and drop</h2>
      <div id="drag-src" style="width:90px;height:30px;background:#cde;">Drag me</div>
      <div id="drop-zone" style="width:140px;height:50px;border:1px dashed #666;margin-top:8px;">Drop here</div>

      <h2>Dialogs</h2>
      <button id="alert-btn" type="button">Show alert</button>
      <button id="confirm-btn" type="button">Show confirm</button>
      <p id="dialog-result">no dialog yet</p>

      <h2>Form controls</h2>
      <label><input id="agree" type="checkbox"> I agree</label>
      <label for="color-input">Colour</label><input id="color-input" type="color" value="#000000">
      <label for="upload-input">Upload</label><input id="upload-input" type="file">
      <p id="file-info">no file</p>

      <h2>Content</h2>
      <ul id="features"><li>Alpha</li><li>Beta <strong>bold</strong></li></ul>
      <table id="metrics"><tr><th>Name</th><th>Value</th></tr><tr><td>Sessions</td><td>2</td></tr></table>
      <p id="late" hidden>Loaded later</p>
    </main>
    <script>
      console.log('widgets-ready');
      console.error('widgets-sample-error');
      fetch('/ping').catch(() => {});
      setTimeout(() => { document.getElementById('late').hidden = false; }, 800);
      document.getElementById('menu-btn').addEventListener('mouseenter', () => {
        document.getElementById('menu-items').hidden = false;
      });
      let dragging = false;
      document.getElementById('drag-src').addEventListener('mousedown', () => { dragging = true; });
      document.addEventListener('mouseup', (e) => {
        if (dragging && document.getElementById('drop-zone').contains(e.target)) {
          document.getElementById('drop-zone').textContent = 'Dropped!';
        }
        dragging = false;
      });
      document.getElementById('alert-btn').addEventListener('click', () => {
        alert('Hello from the sandbox');
        document.getElementById('dialog-result').textContent = 'alert closed';
      });
      document.getElementById('confirm-btn').addEventListener('click', () => {
        const ok = confirm('Proceed?');
        document.getElementById('dialog-result').textContent = ok ? 'confirmed' : 'cancelled';
      });
      document.getElementById('upload-input').addEventListener('change', (e) => {
        const f = e.target.files[0];
        document.getElementById('file-info').textContent = f ? f.name + ' (' + f.size + ' bytes)' : 'no file';
      });
    </script>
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
