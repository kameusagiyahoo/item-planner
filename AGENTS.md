# AGENTS.md
- Canonical repository kameusagiyahoo/item-planner; main branch. Use Japanese in product copy and documentation.
- Preserve the approved compact mobile/PC UI, the 8 columns, per-cell notes, period definitions, grouping, timeline and CSV/HTML/JSON I/O.
- Canonical target: Cloudflare Workers Builds, same-origin Worker + static assets, D1, native email/password accounts and invite-based family sharing. Do not reuse the kakeibo D1 or its secrets.
- Legacy root index.html is the source UI and existing GitHub Pages fallback. scripts/build.mjs generates dist/index.html using scripts/native-client.mjs; do not edit generated dist. When changing source markers, update transform and validate.
- Never commit credentials, live ledger content, administrator invitation codes, recovery codes, OAuth client secrets, cookies or tokens. Keep private data out of GitHub. Do not print secrets.
- D1 is the only authoritative source in native mode. Google Drive is export-only in native mode. Do not implement bidirectional synchronization.
- Every shared API checks authenticated household membership and admin-only mutations. Never trust client-supplied household IDs. Maintain atomic revision checks. No automatic overwrite of conflicting changes.
- Run npm run context, npm run validate, and where available local D1 tests before deploy. Use sequential migrations, never reset a live D1. Report unverified external settings in TODO.md.
- No destructive removal of legacy deployment until user confirms the replacement works. No claiming deployment success without verification.
