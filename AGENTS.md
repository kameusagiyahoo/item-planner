# AGENTS.md

- Canonical repository: kameusagiyahoo/item-planner, main. Use a staging branch and pass npm run validate before updating main. Japanese UI/docs.
- Only current runtime sources: app/ (template.html, ui.js, operations.js, session.js, drive.js) and worker/ (index.mjs, planner-api.mjs, operations.mjs, model.mjs, validation.mjs). Build with scripts/build.mjs. Do not reintroduce a second frontend, GitHub Pages app, or alternative deploy workflow.
- Deployment: Cloudflare Workers Builds, npm run validate, npm run deploy:cloudflare. D1 DB binding; never reset production, reuse another app's DB, or edit applied migrations. Preserve existing data and backups; any destructive migration requires explicit verification and approval.
- Preserve eight-column ledger, per-cell notes, quantity null/zero distinction, timelines, purpose groups, daily operations, CSV/JSON/HTML exports. No silent inference of quantities or dates.
- The V5 relational tables are authoritative; planner_ledgers stores revision metadata. Legacy projections are not runtime dependencies. Preserve atomic revision checks, independent-change merge, conflict rejection, history and strict replacement. Keep dirty drafts and daily backups intact.
- Authenticate and authorize every private API by household membership. No credentials or private records in Git. Preserve one-time administrator invitations, secure session cookies and family account management.
- AI/MCP development is paused. Preserve existing read-only tools and confirmed proposal mechanism, but prioritize standalone ledger features. Drive is an optional output, not the database.
- Read README.md, TODO.md, docs/SESSION_HANDOFF.md and docs/USAGE.md. Verify actual device/deployment behavior before claiming success.

- V5 uses the revision-checked relational writer and history trigger; do not bypass it. Cost forecast must not double-count reusable items; unknown prices/quantities are explicit. Service worker caches only public shell assets, never private API responses.

- V5: use worker/repository.mjs and atomic planner_write_commands trigger. Relational rows are authoritative; JSON snapshots only history/backup/export and transient write command. Never directly modify production rows outside validated transactions. Do not drop historical migration tables without verified backup.

- V6: use structured merge details/keys; preserve coupled stock/movement. Undo is unsynced only. Admin diagnostic is read-only, scoped to household; no private data or secrets in public health endpoint. Keep 500KB limit and do not claim 10k production support from domain benchmark.
