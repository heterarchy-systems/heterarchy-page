# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Primary users are individual developers, founders, researchers, and technical operators directing multi-agent engineering, architecture, and business/strategy work from a desktop or browser console across operating systems (not limited to macOS). They run local workspaces by default and optionally connect a personal or organizational HTTPS Gateway domain and remote OAuth 2.0 MCP clients when operating across machines.

## Product Purpose

Heterarchy is the operational console for directing, inspecting, and auditing multi-polar AI agent workflows—structured multi-party deliberation (with debaters, backstage research scouts, and neutral moderation), autonomous Goal DAG execution, multi-wave DAG orchestration runs, and recurring scheduled runs—against real workspaces. Success means operators can reach grounded decisions and verified code or research outcomes without losing visibility into authority, budgets, or factual evidence.

## Positioning

Unlike single-stream chat wrappers or opaque autonomous loops, Heterarchy separates natural-language role perspective (`.toml` personas and frozen Markdown prompt bundles) from engine-enforced execution authority: bounded scout budgets, confined read-only workspaces, SHA-256 source `evidenceReceipts`, mechanical vs. model-claimed evidence distinction, and independent backend daemon lifecycles that survive closing the GUI.

## Operating Context

- Runs as a cross-platform Electron + React 19 + TypeScript + Vite console (`src/main`, `src/preload`, `src/renderer`, `src/shared`) communicating over HTTP and SSE with external `heterarchy-gateway`, `heterarchy-orchestration`, `heterarchy-forge`, `heterarchy-runner`, and `heterarchy-broker` services.
- Defaults to local loopback (`http://127.0.0.1:7979`) with zero pre-baked personal domains; registering an HTTPS domain in Settings applies uniformly to remote Gateway connectivity and OAuth 2.0 Protected Resource / Streamable HTTP MCP endpoints (`/.well-known/*`, `/mcp`).
- Operators author and validate `.toml` personas (up to 32 KiB, domain-categorized, non-overwriting IDs) in Settings and assign models, reasoning effort, backstage scouts, and skills per participant inside the Discussion Room.
- Excluded external build/cache roots are configured at runtime or via environment variables (`HETERARCHY_EXCLUDED_BUILD_ROOT`) rather than hardcoded host paths.

## Capabilities and Constraints

- **Cross-platform portability:** Product workflows, copy, and path handling must not assume macOS-only usage; platform-specific service helpers (such as `launchd` module restart or `.app` packaging) degrade cleanly with honest status messages on other platforms.
- **GUI–daemon lifecycle independence:** Closing the window or quitting the console never terminates external `gateway`, `orchestration`, `forge`, `runner`, or `broker` processes or active agent runs.
- **Sandboxed boundary & strict wire decoding:** Electron runs with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, and strict CSP; every IPC and HTTP/SSE payload is narrowed from `unknown` through explicit runtime decoders.
- **Language & repository hygiene:** Primary operational UI copy is Korean; technical identifiers, paths, and wire codes remain exact. Source and tests must never hardcode personal domains, usernames, or machine-specific volume paths.
- **Architecture ratchet:** Production modules under `src/` must satisfy `scripts/verify-architecture.mjs` (`0` runtime cycles and bounded file/function/component complexity).

## Brand Commitments

- **Product name:** Heterarchy (`Heterarchy Desktop Console`).
- **Voice:** Direct, precise Korean operational copy—controls name their exact action, badges distinguish verified mechanical facts from model assertions, and error banners state both cause and recovery path.

## Evidence on Hand

- Production Electron/React console implementation under `src/` (`DiscussionRoom`, `PersonaManagementWorkbench`, `SettingsView`, DAG wave canvas, DAG execution studio, scheduled runs, notification center, and runtime environment settings).
- Automated verification suite under `tests/unit/` and `tests/component/` plus mechanical architecture verifier (`scripts/verify-architecture.mjs`).
- External customer testimonials, commercial pricing tiers, SLA guarantees, and multi-tenant cloud claims do not exist and must not be fabricated.

## Product Principles

1. **Enforce authority and evidence in code, not prose:** Keep permissions, budgets, confinement, and citation digests verified by the engine and surfaced honestly in the UI.
2. **Separate reusable perspective from per-run staffing:** Manage viewpoints and domain instructions as portable `.toml` personas; bind models, scouts, and skills at the point of execution.
3. **Preserve daemon autonomy and local-first safety:** Default to zero-config local loopback while applying user-registered HTTPS domains uniformly across Gateway and remote OAuth MCP.
4. **Stay cross-platform and environment-neutral:** Never bake one operator's OS assumptions, personal domains, or local disk layout into shared product surfaces.
