# 開発引き継ぎ

本番 https://item-planner.nywhatisbudou.workers.dev/、GitHub kameusagiyahoo/item-planner、main、Cloudflare Workers Builds、D1 item-planner-native。現行版のソースは app/ と worker/ のみ。npm run context → AGENTS.md / TODO.md / 本ファイル。npm run validate で検証する。

## 現行設計
- app/template.html、ui.js、operations.js、session.js、drive.js を共有モデル・バリデーションと合わせて scripts/build.mjs が dist/ にまとめる。閲覧用HTMLの自己完結性を維持。
- V5の正規化SQL行が正本、planner_ledgers はリビジョン管理、planner_versions は直近100版。通常編集は差分PATCH、復元・置換は厳格な版チェック付きPUT。変更が独立なら3-way merge、競合は停止。未同期下書きはユーザー・家族・台帳ごとのlocalStorageに保持。古いセッション下書きの救済読み込みはデータ保護のため維持。
- planner_movements は共有保存版ごとの所持数変更。個別の理由付き増減は先に共有保存を確認して即時保存。連続確認などでは同一保存中の変更が合算される。作成・削除は数量履歴に含まない。
- 目的グループ、依存関係、複製・テンプレート・保管、日次バックアップ、アプリ内お知らせを実装。バックアップはD1内30日。任意のR2は未設定。通知はプッシュ未対応。
- state.version=1 はJSON互換スキーマ番号でありアプリ版ではない。null数量、kind、periodRanges、groups、archived、movement を許容。日付はJST。数量や期間の自動推定はしない。
- 個別メール認証、家族招待、セッションCookie、初期管理者のD1発行コードを維持。外部連携はDrive参照出力のみ。既存のMCPとAI変更案は維持、新規開発保留。

## マイグレーション
0001〜0004 は履歴として保持。0003は household_ledgers を planner_ledgers にコピーし旧書き込みを引き継ぐトリガーを作成、0004は日次バックアップ・数量履歴を追加。現行APIには旧テーブルへの実行時依存なし。旧テーブルやトリガーの本番廃止は未実施。確認SQLは scripts/check-legacy-retirement.sql。実運用データの確認なしに削除しない。

旧ルートHTML、旧Cloudflareコード、旧ビルドモジュール、旧デプロイワークフローはmainから除去。GitHubの履歴は保持。管理画面側のPages停止、Private化、不要ブランチ削除、本番DB廃止は別途実施。現行版のデプロイ・iPhone実機確認は別途必要。

## V4
0005 adds relational ledger metadata, ordered periods/items/plans/goals and goal membership/dependency relations. Current read API and backup queries use planner_current_state, which reconstructs JSON from relational columns in one statement. V4 historically wrote revision-checked snapshots; V5 supersedes that write path. Existing snapshots/history remain. Fee metadata is optional; old PATCH upserts omitting unitPrice preserve the base value. Budget calculations allocate future shortages by purchase-period order, reusable maximum vs consumable cumulative. Public PWA shell cached network-first; no private API cache or offline authentication.

Browser E2E: npm run test:e2e, Playwright Chromium and isolated in-memory SQLite via local HTTP server using actual Worker code. CI installs Chromium. No production data accessed. iPhone Safari/PWA real-device verification remains separate.

## V5
0006 adds atomic relational write-command trigger; API CAS updates only changed SQL rows, uses relational view for history and backup, clears legacy ledger payload upon first V5 write. Command payload is transient and deleted transactionally. Old migrations and legacy tables preserved. No destructive production reset. Do not roll back old Worker against V5 data without reconciliation. V5 adds actual purchase amount per quantity-increase movement and 30-day consumption forecast. Login layout separated; sequential edits defer full render until dialog closes. Independent R2 still needs configuration; iPhone tests remain. AI/MCP unchanged.

## V6
Admin-only diagnostics compares current relational view and latest history, checks pending commands, legacy objects and latest daily snapshot; optional R2 HEAD only checks existence. No old objects are deleted. Structured conflict resolution compares base/local/latest, couples have+movement, retries if remote revision changes; strict replacement remains manual recovery. Undo limited to last 10 unsynced local operations; cleared at save start/adoption. Autosave delay 2.5 seconds. Request JSON errors 400/413, asset CSP with Google OAuth/Pickers allowlist, Google real integration must be verified. Domain load tests at 100/1000/10000 items; 500k API limit unchanged, not a 10k production claim. AI unchanged.

## V7
0007 adds auth_passkeys and expiring one-use challenges. SimpleWebAuthn server 13.3.3 verifies registration/assertion (UV required, discoverable, ES256/RS256), configured origin/RP ID; native browser serialization. Password reauthentication for registration/removal; session-bound registration, atomic conditional session issuance, membership removal trigger, recovery revocation. No existing ledger data touched. Login uses two deliberate clicks to preserve Safari user activation; real iPhone Safari/PWA still unverified. CI adds Worker dry-run and Chromium virtual authenticator end-to-end.

## V7.1 bridge
0008 adds scoped token hashes and proposal queue. POST /bridge/v1 bearer, rejects Origin, strict operation/arguments, item-planner search_items/propose_set_quantity/get_request_status only. Admin session approval on /api/bridge/approve uses transactional batch + CAS, no external direct ledger write. Same request ID with different arguments rejected, applied replay returns same status. Revocation/recovery prevents pending approval. Production private transport not configured. No personal data in public source or workflow logs; synthetic integration tests only.
