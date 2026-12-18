# LilyAi Browser MCP

Streamable HTTP Browser MCP Gateway, Browser Worker, and Interactive Workbench running on Node.js 22 + TypeScript.

## Migrated Architecture

The original repository contained only `plan.md` specifying a Rust gateway + TypeScript/Puppeteer/Chromium service. Because the AI Studio runtime provides Node.js 22 without Rust or a native Chromium binary, this applet implements the full MCP gateway, session/tab isolation, SSRF protection, metrics, all 19 MCP tools, and an interactive web workbench directly in Node.js + TypeScript on port `3000`:

- `gateway/` — Express HTTP server, API key authentication (`LILY_API_KEY`), Streamable HTTP JSON-RPC 2.0 `/mcp` router, `/health`, and `/metrics`.
- `browser-worker/` — Isolated session and tab store (max 3 tabs/session, 5-minute idle cleanup), SSRF-safe HTTP page fetcher, Cheerio DOM interaction engine, SVG viewport screenshot renderer, and deterministic `sandbox://` test pages.
- `shared/` — Zod input validation schemas, protocol types, runtime env configuration, and private IP / metadata SSRF guard.
- `web/` — React + Tailwind interactive MCP workbench for managing sessions, tabs, and executing all 19 browser tools.
- `tests/` — End-to-end integration tests for auth, SSRF blocking, tab limits, MCP RPC, and tool execution.

## Scripts

- `npm run dev` — Start the gateway and Vite workbench on `0.0.0.0:3000`.
- `npm run build` — Build the web frontend into `dist/`.
- `npm run lint` — Run TypeScript typechecking (`tsc --noEmit`).
- `npm test` — Run integration tests.
