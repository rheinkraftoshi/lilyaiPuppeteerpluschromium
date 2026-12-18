# LilyAi Browser MCP

Streamable HTTP Browser MCP Gateway, Browser Worker, and Interactive Workbench running on Node.js 22 + TypeScript.

## Architecture

Node.js 22 + TypeScript, one process, one real Chromium driven by Puppeteer (`puppeteer-core`):

- `gateway/` — Express HTTP server, API key authentication (`LILY_API_KEY`), Streamable HTTP JSON-RPC 2.0 `/mcp` router, `/health`, and `/metrics`.
- `browser-worker/` — `chromium-manager.ts` launches and supervises Chromium (CDP over a pipe, so no debugging port is ever opened; relaunched on demand after a crash). `session-store.ts` gives every session its own incognito browser context (max 3 tabs, idle cleanup). `request-guard.ts` intercepts every request, including redirects and sub-resources, and enforces the SSRF policy. The remaining files implement the 19 tools on top of Puppeteer pages.
- `shared/` — Zod input schemas, protocol types, runtime env configuration, and the private IP / metadata SSRF guard.
- `web/` — React + Tailwind workbench for managing sessions and running the tools.
- `tests/` — Integration tests for auth, SSRF blocking, tab limits, MCP RPC, and real-browser tool execution.

Screenshots are real PNGs from Chromium. Selectors are CSS and also accept Puppeteer prefixes such as `text/Sign in` or `xpath//button`. The built-in `sandbox://` test pages are served from memory under a reserved host and reported back as `sandbox://` URLs.

### Security notes

- Every request the browser makes is checked: non-http(s) schemes, private/loopback/link-local/metadata addresses, and hostnames that resolve to them are blocked, including on redirects.
- Known limits: WebSocket traffic is not covered by request interception, and DNS can change between the guard's lookup and Chromium's own (DNS rebinding). Do not rely on this service as the only barrier in front of a sensitive network.
- `CHROMIUM_NO_SANDBOX=true` (set in the Docker image) disables Chromium's own process sandbox because containers on Render cannot create user namespaces. The container runs as a non-root user and each session is an isolated browser context, but treat the instance as disposable.
- `window.open()` popups are disabled (`--block-new-web-contents`).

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
