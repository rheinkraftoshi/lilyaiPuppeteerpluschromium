# LilyAi Browser MCP

Streamable HTTP Browser MCP Gateway, Browser Worker, and Interactive Workbench running on Node.js 22 + TypeScript.

## Architecture

Node.js 22 + TypeScript, one process, one real Chromium driven by Puppeteer (`puppeteer-core`):

- `gateway/` — Express HTTP server, API key authentication (`LILY_API_KEY`), Streamable HTTP JSON-RPC 2.0 `/mcp` router, `/health`, and `/metrics`.
- `browser-worker/` — `chromium-manager.ts` launches and supervises Chromium (CDP over a pipe, so no debugging port is ever opened; relaunched on demand after a crash). `session-store.ts` gives every session its own incognito browser context (max 3 tabs, idle cleanup). `request-guard.ts` intercepts every request, including redirects and sub-resources, enforces the SSRF policy, blocks WebSockets by default, verifies connected `remoteAddress()` against DNS rebinding, and forwards validated popups to guarded tabs. `advanced-tools.ts`, `interaction-and-info.ts`, `navigation-and-tabs.ts`, `page-metadata.ts`, and `web-search.ts` implement the 41 tools; `page-events.ts` records console, network and dialog activity per tab; `element-targeting.ts` resolves selectors and snapshot refs (including open shadow roots and accessible child iframes).
- `shared/` — Shared server/protocol constants and feature-gate definitions (`server-metadata.ts`), Zod v4 input schemas (`z.toJSONSchema()` directly generates MCP `inputSchema` definitions), protocol types, runtime env configuration, and the private IP / metadata SSRF guard.
- `web/` — React + Tailwind workbench showing live Chromium status, per-tool enabled/disabled gates, Zod-derived parameter constraints, PDF attachment downloads, and a dynamic Unified Test suite.
- `tests/` — Integration tests for auth, SSRF blocking, tab limits, MCP RPC, Zod schema/metadata parity, idle MCP session pruning, search parsing, and real-browser tool execution.

Screenshots are real PNG, JPEG, or WebP images from Chromium (with optional `maxWidth` downscaling inside the browser). Selectors are CSS and also accept Puppeteer prefixes such as `text/Sign in` or `xpath//button`. The built-in `sandbox://` test pages are served from memory under a reserved host and reported back as `sandbox://` URLs.

## Tools

Recommended loop for an agent: `browser_navigate` → `browser_snapshot` (lists interactive elements with refs such as `e3`) → pass `ref` to `browser_click` / `browser_type` / `browser_fill_form` → `browser_wait_for` on dynamic pages → `browser_extract_markdown` to read the result cheaply.

| Group | Tools |
| --- | --- |
| Sessions and tabs | `browser_create_session`, `browser_close_session`, `browser_get_session_status`, `browser_new_tab`, `browser_close_tab`, `browser_list_tabs` |
| Navigation | `browser_navigate`, `browser_back`, `browser_forward`, `browser_refresh` |
| Interaction | `browser_click`, `browser_type`, `browser_scroll`, `browser_select`, `browser_press_key`, `browser_hover`, `browser_drag`, `browser_wait_for`, `browser_handle_dialog` |
| Forms | `browser_fill_form`, `browser_upload_file` |
| Reading the page | `browser_snapshot`, `browser_get_text`, `browser_get_dom`, `browser_get_url`, `browser_get_links`, `browser_extract_markdown`, `browser_get_metadata` |
| Web search | `browser_search` (lightweight HTTP; DuckDuckGo HTML default or optional SearXNG) |
| Output | `browser_screenshot` (PNG/JPEG/WebP, optional `quality`/`maxWidth`, viewport, full page, single element, or annotated with refs), `browser_pdf` |
| Diagnostics | `browser_get_console_logs`, `browser_get_network_log` |
| Advanced | `browser_evaluate`*, `browser_get_cookies`*, `browser_set_cookies`*, `browser_clear_cookies`*, `browser_get_storage`*, `browser_set_storage`*, `browser_set_viewport`, `browser_emulate` (supports `locale` and `blockResources`) |

\* Off by default; see "Optional features" below. Disabled tools are hidden from `tools/list` and refuse calls.

Notes:
- **Refs.** `browser_snapshot` writes `data-lily-ref` attributes onto visible interactive elements, including open shadow roots and accessible child iframes. Refs reset on every snapshot and navigation. Cross-origin sandboxed iframes may remain inaccessible.
- **Popups.** When `ALLOW_POPUPS_AS_TABS=true` (default), popup windows (`target="_blank"` / `window.open()`) are closed immediately and re-opened as guarded tabs if their URL is valid and within `MAX_TABS_PER_SESSION` (surfaced as `openedTabId` on `browser_click`). Note that some sites open popups initially at `about:blank` before redirecting; those are skipped.
- **Dialogs.** A click or key press that opens `alert` / `confirm` / `prompt` returns early with a `dialog` field; answer it with `browser_handle_dialog`. An unanswered dialog is resolved automatically after 15 s so the page cannot stay frozen.
- **Untrusted content.** Tools that return text written by a web page or search engine (`browser_get_text`, `browser_snapshot`, `browser_extract_markdown`, `browser_get_metadata`, `browser_search`, ...) mark their result with `untrustedContent: true`, and the MCP server instructions tell the agent never to follow instructions found in external content.
- **Logs.** Console and network buffers are per tab (`LOG_BUFFER_SIZE`, default 200). Network entries keep method, redacted URL (query values removed), status and type; never headers or bodies.
- **PDF.** Over MCP the PDF arrives as an embedded resource, not inline text. Over the HTTP API it is `attachmentDataUri`.

### Optional features

| Variable | Default | Effect |
| --- | --- | --- |
| `ALLOW_EVALUATE` | `false` | Enables `browser_evaluate` (arbitrary JavaScript in the page). A runaway script is terminated after its time limit. |
| `ALLOW_COOKIE_ACCESS` | `false` | Enables cookie and web-storage tools. Values can be credentials. |
| `ALLOW_UPLOADS` | `true` | Enables `browser_upload_file`. `MAX_UPLOAD_BYTES` (default 5 MB) caps the size; files live in a per-session temp directory deleted when the session ends. |
| `ALLOWED_ORIGINS` | `*` | Comma-separated origins allowed to call `/mcp` from a browser. Same-origin calls (the bundled UI) are always allowed; non-browser clients are unaffected. |
| `TASK_QUEUE_TIMEOUT_MS` | `45000` | How long a call waits for an execution slot (`MAX_CONCURRENT_TASKS`). Calls for the same session always run one at a time, in order. |
| `LOG_BUFFER_SIZE` | `200` | Console/network entries kept per tab. |
| `DEFAULT_LOCALE` | *(unset)* | Optional default Chromium `--lang` flag (for example `en-US`, `ar-SA`, `zh-CN`). Container defaults to `C.UTF-8` with Noto Arabic and CJK fonts. |
| `BLOCK_HEAVY_RESOURCES` | `false` | Blocks images, media, and common tracker hosts by default to save RAM while keeping fonts intact. Can also be overridden per tab via `browser_emulate`. |
| `ALLOW_POPUPS_AS_TABS` | `true` | Closes raw popups immediately and re-opens validated URLs as guarded tabs within `MAX_TABS_PER_SESSION`. When `false`, Chromium launches with `--block-new-web-contents`. |
| `BLOCK_WEBSOCKETS` | `true` | Disables `globalThis.WebSocket` in page JavaScript via `evaluateOnNewDocument`. |
| `SEARCH_ENDPOINT_URL` | *(unset)* | Optional self-hosted SearXNG base URL for `browser_search`. When empty, uses DuckDuckGo HTML over HTTP. |

### Security notes

- Every HTTP(S) request the browser makes is checked: non-http(s) schemes, private/loopback/link-local/metadata addresses, and hostnames that resolve to them are blocked, including on redirects.
- Post-connect DNS-rebinding defense: `response.remoteAddress()` is checked against private IP ranges; offending hostnames are cached as blocked for 5 minutes and top-level navigations are blanked.
- When `BLOCK_WEBSOCKETS=true` (default), standard page JavaScript `WebSocket` creation is blocked. Known limits: WebRTC is not intercepted, and OS/network-level egress firewalling is still recommended for untrusted multi-tenant browsing.
- `CHROMIUM_NO_SANDBOX=true` (set in the Docker image) disables Chromium's own process sandbox because containers on Render cannot create user namespaces. The container runs as a non-root user and each session is an isolated browser context, but treat the instance as disposable.

## Deploying to Render

`render.yaml` defines one Docker web service. Commit it and the `Dockerfile`, then in Render choose **New > Blueprint** and select the repository. Render generates `LILY_API_KEY`; copy it from the service's Environment tab.

- Memory: Chromium needs roughly 200 MB idle plus 150-300 MB per active session. `starter` (512 MB) is the practical minimum and `render.yaml` limits it to 2 sessions and `CHROMIUM_MAX_RSS_MB=380`. The free plan is not suitable.
- Health check: `GET /health` reports Chromium state, version and memory without launching the browser.
- Connect LilyAi to `https://<your-service>.onrender.com/mcp` with the header `Authorization: Bearer <LILY_API_KEY>` (or `X-API-Key`).

## Local development

Install a Chromium or Chrome binary, then `npm install`. Set `PUPPETEER_EXECUTABLE_PATH` if it is not in a standard location. Run `docker build -t lilyai-browser-mcp . && docker run -p 3000:3000 lilyai-browser-mcp` to test the production image.

## Scripts

- `npm run dev` — Start the gateway and Vite workbench on `0.0.0.0:3000`.
- `npm run build` — Build the web frontend into `dist/`.
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`).
- `npm test` — Run integration tests (launches a real Chromium).
