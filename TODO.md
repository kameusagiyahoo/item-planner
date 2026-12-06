# TODO
- [x] D1 ID and Worker Builds configured; initial admin registration and Excel/JSON import reported successful by user.
- [x] Native v2 source and non-destructive migration, null quantities, period ranges, consumables, progress, multi-ledger, revision history, merge, persistent dirty drafts, PWA manifest, read-only MCP and active-session Drive auto-export implemented on upgrade branch.
- [ ] Verify native v2 production deployment and migration, same item count/notes after reload, 2 real devices, iPhone, restore, network interruptions.
- [ ] Explicitly convert provisional quantities using review action; user confirms known actual values before conversion.
- [ ] Verify Google OAuth on new origin; actual Drive export and automatic export; unattended Drive export requires a separate server OAuth flow and secure refresh tokens.
- [ ] Test MCP with target external agent. ChatGPT custom app OAuth integration and direct agent writes not implemented; read-only proposal JSON and explicit in-app apply supported.
- [ ] After verifying native production, disable legacy Pages and deployment workflow and change GitHub repository to Private (requires GitHub admin UI).
- [ ] Full row-level authoritative SQL CRUD instead of snapshot-authoritative plus SQL projections (record delta PATCH implemented), independent scheduled off-site backup, richer conflict resolution, multiple households, security review.
- [ ] PWA install and icon behavior on actual iPhone; no service worker/offline app launch implemented. Offline already-open edits persist as scoped drafts.

- [x] V3: sequential review, groups with acyclic prerequisites, stock movement history, archive/copy/template, in-app reminders, daily D1 backups and optional R2 writer.
- [ ] Provision a private R2 bucket and BACKUPS binding if independent backup is desired; set lifecycle retention separately. Confirm scheduled execution and restore in production. External notification channels remain unimplemented.
