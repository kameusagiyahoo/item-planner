# App Bridge v1 — read and approval-based quantity proposals

A transport-independent JSON request envelope: version, requestId (UUID v4), app, operation, arguments. Response echoes correlation ID, app, operation, readOnly, result. No arbitrary SQL, URL, shell command or method from input.

## Public demonstration
Only synthetic fixture data. Workflow is pinned to upgrade/connector-poc and bridge/requests/demo.json changes. It has no secrets and no live adapter invocation. Result appears in Actions logs with BRIDGE_DEMO_RESULT. Never commit personal data, tokens, real search terms or live responses to this repository.

## Private production-read bridge (not deployed)
Create a separate PRIVATE repository, add bridge/protocol.mjs, adapters.mjs, run-private.mjs, tests and install private-workflow.example.yml as .github/workflows/bridge-read.yml. Verify repository access and visibility. Generate an existing 30-day read-only MCP token in Item Planner, save as repository secret ITEM_PLANNER_READ_TOKEN (never paste in chat or source), and use only trusted code/maintainers. Set Actions artifact retention to one day; results are sensitive, so only authorized people should have repo access. The workflow checks private visibility, uses a fixed destination, disallows redirects and accepts only list_ledgers and search_items. No production reads until the private repo and token are configured; actual retrieval of private artifacts by the current chat still requires validation. Do not connect a public repo or add write credentials.

## Expansion
New apps implement their own adapter and explicit operation validators. Keep transport (GitHub, future Site) separate from authorization, business validation and data access. For writes: separate scoped credential, app-side approval, revision compare-and-swap, atomic idempotency record, audit trail and result retention. Not implemented in v1. No actual application data modified.

## Scoped quantity proposal (V7.1)
On a verified private repository use the scoped key issued under 外部連携・変更依頼, stored as ITEM_PLANNER_BRIDGE_TOKEN. Scoped search takes query and exact period; it returns ID/revision/current quantity. propose_set_quantity takes revision,itemId,planId,before,value with the envelope UUID as idempotency key. It only creates a pending proposal. The admin approves in the app; get_request_status takes the proposal's requestId. Never commit real request data to this public repository. No private repository is provisioned, nor has live connectivity been tested. Existing read-only token path remains available. Public demo code stays separate on its original branch; it cannot submit proposals. The scoped key alone cannot update a ledger directly.
