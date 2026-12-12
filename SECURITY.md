# Security Policy

## Architecture Note

Helm (formerly PoolDeck) is a 100% client-side web application with zero backend database. Optional local tools (`scripts/agy-bridge.mjs` and `scripts/pooldeck-mcp.mjs`) bind strictly to `127.0.0.1` loopback and strip sensitive credentials before writing `~/.pooldeck/live-state.json`.

## Reporting a Vulnerability

If you find a security issue (such as a CORS bypass in `agy-bridge.mjs`, XSS, or credential leak), please report it privately:

- **Email:** [privacy@fulcrumstudios.dev](mailto:privacy@fulcrumstudios.dev)
- **Include:** Affected file/component, reproduction steps, and impact.
