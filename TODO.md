# 開発・運用 TODO

## 優先：現行版の安定運用
- [ ] 本番の新版デプロイ、既存品目数・補足、共有保存を確認。
- [ ] iPhoneと2端末で連続確認、数量履歴、競合、通信中断、復元を検証。
- [ ] 日次Cronの実行・バックアップの取得と復元を確認。
- [ ] 実際の数量を確認し、必要な仮数量のみ未確認に変更。
- [ ] 独立した非公開R2保存先を必要に応じ設定。保持期間・復旧方法も確認。

## 旧環境の整理
- [x] 現行ソースへの一本化、旧アプリ・旧デプロイ処理削除、現行ドキュメント統一。
- [x] 実行時の旧DB参照を除去（旧テーブルは維持）。
- [ ] GitHub Pages の公開停止、リポジトリ Private 化、不要な統合済み開発ブランチ削除（管理操作）。
- [ ] scripts/check-legacy-retirement.sql で本番の移行状態確認。全件JSON保存とバックアップ後に、旧 household_ledgers と旧トリガー廃止の可否を判断。旧Workerや別の旧D1が存在する場合も個別に確認。無断で削除しない。

## 次期開発
- [ ] スマホ実機に基づくUI改善、PWAインストール・オフライン起動の検討。
- [ ] プッシュ通知、費用管理、購入・消費履歴の改善。
- [ ] より細かい競合解決、保守・セキュリティ検証。
- [ ] Driveの本番OAuth・自動出力動作確認。
- [ ] AI/MCPの直接接続・家計簿連携は保留。ユーザーの指示があるまで拡張しない。

- [x] V4: relational read schema, optional budget/price forecast, compact navigation, public shell caching and automated cost/relational tests.
- [x] V5: relational authoritative writes with atomic history.
- [ ] Actual iPhone/PWA validation and independent R2 still require verification.

- [x] Browser E2E test for mobile review, cost edit, persistence and offline reconnect (CI execution must pass before release).

- [x] V5 relational direct writes, login redesign, actual purchase cost, consumption forecast, deferred redraw in dialogs.
- [ ] Verify production migration + backup and real iPhone, independent R2, deeper UI decomposition and external push. Forecast depends on sufficiently complete consumption records; lead-time planning not yet implemented.

- [x] V6 diagnostics, structured merge UI, unsynced undo, input validation, assessment index and domain load tests.
- [ ] Production integrity and R2 restore verification, real Safari/Google Drive OAuth, full security audit, old table retirement, browser virtualization, capacity beyond 500KB, external notifications.

- [x] V7 passkey registration, usernameless login, management, verification and recovery revocation.
- [ ] Real iPhone Safari/PWA passkey validation and production migration; password change UI and session management remain future work.
