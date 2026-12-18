Project: LilyAi Browser MCP

Implementation Instructions — Rust + TypeScript + Chromium + Puppeteer

You are a senior software architect and full-stack engineer. Build a modular, production-oriented browser automation MCP service for LilyAi.

Your objective is to create an independent browser automation backend that LilyAi can connect to remotely.

Do not build a mock implementation. Implement working functionality, tests, deployment configuration, and documentation.

1. Technology Stack

- Rust: MCP gateway, authentication, process supervision, session management, resource monitoring.
- TypeScript: Browser automation worker and Puppeteer integration.
- Chromium: Headless browser engine.
- Puppeteer: Browser control through Chrome DevTools Protocol (CDP).
- Docker: Application packaging.
- Render: Cloud deployment.
- MCP: Streamable HTTP transport for remote LilyAi integration.

2. Architecture

Create two independent application modules:

A. Rust Gateway

Responsibilities:

- Authenticate LilyAi requests using API keys.
- Route MCP requests to the TypeScript worker.
- Manage browser sessions.
- Monitor worker health.
- Manage browser process lifecycle.
- Enforce resource and concurrency limits.
- Handle worker failures and restarts.
- Provide health and metrics endpoints.

B. TypeScript Browser Worker

Responsibilities:

- Launch and control Chromium through Puppeteer.
- Manage browser contexts and pages.
- Execute browser automation tools.
- Extract website content.
- Capture screenshots.
- Handle navigation errors and timeouts.
- Return structured results to the Rust gateway.

Puppeteer must own the CDP connection. Rust should supervise browser processes without competing for control of the same browser.

3. Browser MCP Tools

Implement these tools:

Navigation

- browser_navigate
- browser_back
- browser_forward
- browser_refresh

Interaction

- browser_click
- browser_type
- browser_scroll
- browser_select
- browser_press_key

Information

- browser_get_text
- browser_get_dom
- browser_get_url
- browser_screenshot

Tab Management

- browser_new_tab
- browser_close_tab
- browser_list_tabs

Session Management

- browser_create_session
- browser_close_session
- browser_get_session_status

Every tool must have:

- Input validation.
- Structured output.
- Error handling.
- Execution timeout.
- Session authorization.

4. Repository Structure

Use this monorepo structure:

lily-browser/
├── apps/
│   ├── gateway-rust/
│   │   ├── src/
│   │   │   ├── main.rs
│   │   │   ├── auth/
│   │   │   ├── router/
│   │   │   ├── sessions/
│   │   │   ├── supervisor/
│   │   │   ├── metrics/
│   │   │   └── config/
│   │   └── Cargo.toml
│   │
│   └── browser-worker/
│       ├── src/
│       │   ├── index.ts
│       │   ├── mcp/
│       │   ├── chromium/
│       │   ├── puppeteer/
│       │   ├── tools/
│       │   ├── sessions/
│       │   ├── security/
│       │   └── config/
│       ├── package.json
│       └── tsconfig.json
│
├── shared/
│   ├── protocol/
│   ├── schemas/
│   └── types/
│
├── deployment/
│   ├── Dockerfile
│   ├── start.sh
│   └── render.yaml
│
├── tests/
│   ├── integration/
│   ├── browser/
│   └── security/
│
├── docs/
│   ├── architecture.md
│   ├── tools.md
│   ├── deployment.md
│   └── security.md
│
└── README.md

IMPORTANT: All files must be created inside the correct directories. Never dump implementation files into the repository root unless they belong there.

5. Communication Protocol

Implement private internal communication between Rust and TypeScript.

Requirements:

- Use localhost HTTP or Unix sockets.
- Define shared request and response schemas.
- Validate every request.
- Use structured JSON responses.
- Handle worker disconnections.
- Never expose Chromium's CDP debugging port publicly.

The Rust gateway should expose the MCP Streamable HTTP endpoint to LilyAi.

6. Chromium Resource Management

Implement configurable resource limits.

Initial configuration:

- One Chromium instance.
- One concurrent browser task.
- Maximum three tabs per session.
- Five-minute idle session timeout.
- Thirty-second navigation timeout.
- Headless mode enabled.
- Automatic cleanup of abandoned sessions.

Make all limits configurable through environment variables.

Do not assume Rust eliminates Chromium's memory consumption. Measure actual usage and implement safeguards.

7. Security

Implement:

- API-key authentication.
- Session isolation.
- Request validation.
- SSRF protection.
- Private IP and cloud metadata endpoint blocking.
- Navigation restrictions.
- Browser execution timeouts.
- Safe cookie and credential handling.
- Approval requirements for sensitive actions.

Never allow arbitrary shell execution through browser tools.

8. Render Deployment

Use Docker-based deployment.

Requirements:

- Install Chromium and required system dependencies.
- Build Rust in release mode.
- Build TypeScript.
- Configure Puppeteer to use the installed Chromium executable.
- Start the TypeScript worker.
- Wait for worker readiness.
- Start the Rust gateway.
- Expose the Render-assigned PORT.
- Implement /health.
- Handle graceful shutdown.
- Provide render.yaml.

Start with a single Render Web Service containing both processes.

Do not assume the free tier can keep the browser service continuously online. Document memory requirements and deployment limitations.

9. Testing

Create tests for:

1. Chromium startup.
2. Browser navigation.
3. Website interaction.
4. DOM extraction.
5. Screenshot generation.
6. Multiple tab handling.
7. Session isolation.
8. Invalid authentication.
9. Invalid navigation targets.
10. Worker failure recovery.
11. MCP tool invocation.
12. Render health endpoint.

Use local test pages where possible rather than depending entirely on external websites.

10. Documentation

Create a complete README explaining:

- Project architecture.
- Rust and TypeScript responsibilities.
- Installation.
- Local development.
- Environment variables.
- MCP tool descriptions.
- API authentication.
- Docker deployment.
- Render deployment.
- LilyAi connection instructions.
- Troubleshooting.

Include example MCP requests and responses.

11. Development Rules

Follow these rules throughout development:

1. Inspect the existing repository before making changes.
2. Never overwrite existing work without checking its purpose.
3. Implement one module at a time.
4. Maintain strict directory boundaries.
5. Use modular, maintainable code.
6. Avoid unnecessary dependencies.
7. Do not leave placeholder implementations for required features.
8. Do not claim a feature works until it has been tested.
9. Run builds and tests after each major implementation stage.
10. Keep documentation synchronized with the actual implementation.

If a requirement is technically impossible or incompatible with the selected dependencies, explain the issue and propose a practical solution rather than silently skipping it.

12. Completion Criteria

The project is complete only when:

- Rust gateway builds successfully.
- TypeScript worker builds successfully.
- Chromium launches successfully.
- Puppeteer can control Chromium.
- MCP tools work through the gateway.
- Authentication and session isolation work.
- Docker image builds.
- Health checks work.
- Integration tests pass.
- Render deployment instructions are complete.

Final Objective

Deliver a working, independently deployable LilyAi Browser MCP.

LilyAi should be able to remotely instruct the browser to navigate websites, interact with pages, extract information, capture screenshots, and manage browser sessions.

Keep the architecture extensible so future browser engines, Playwright workers, and additional automation capabilities can be added without rewriting the Rust gateway.
