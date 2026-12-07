# 物品計画台帳

家族で共有する物品計画・在庫台帳。Cloudflare Worker と D1 を使用する単一の現行アプリです。

- 本番: https://item-planner.nywhatisbudou.workers.dev/
- 健全性確認: https://item-planner.nywhatisbudou.workers.dev/api/health
- 使い方: [操作マニュアル](docs/USAGE.md)
- 運用・初期構築: [Workers Builds](docs/WORKERS_BUILDS.md)
- Google Drive出力: [設定手順](docs/DRIVE_SETUP.md)

## 主な機能
8項目の一覧、検索・絞り込み、項目ごとの補足、時期の手動・自動判定、未確認数量、再利用品と消耗品の必要数、連続確認、目的別の準備状況、数量履歴、複数台帳・複製・テンプレート・保管、アプリ内のお知らせ、CSV/JSON/閲覧用HTML、家族共有、編集履歴、日次バックアップ。

## 開発
Node.js 22以降。npm install で依存関係を導入し、npm run validate でビルド・自動テストを実行。npm run context で引き継ぎ情報を確認。npm run build は dist/ に配布用HTML・アセットを生成する。ローカルD1は npm run db:migrate:local で初期化し、npx wrangler dev で起動する。本番DBに対するコマンドは運用時のみ使用する。

| ディレクトリ | 役割 |
|---|---|
| app/ | 現行UI、セッション、日常操作、Drive出力 |
| worker/ | 認証、API、業務ロジック、定期バックアップ |
| drizzle/ | 適用順のD1スキーマ変更履歴 |
| scripts/ | ビルド、運用補助 |
| tests/ | SQLiteを利用した統合テスト |
| docs/ | 現行仕様・運用 |
| .github/ | 検証ワークフロー |

本番デプロイは Cloudflare Workers Builds のみ。GitHub Pages は使用しない。個人データ、トークン、認証情報はコミットしない。JSONはデータの完全な復元用、CSVは表形式の入出力、HTMLは閲覧用スナップショット。D1が正本で、Driveは出力先。日次バックアップはD1内30日、別保存先はR2の追加設定が必要。AI関連の新規開発は保留中。

## 開発を引き継ぐ場合
[AGENTS.md](AGENTS.md)、[TODO.md](TODO.md)、[SESSION_HANDOFF.md](docs/SESSION_HANDOFF.md) を参照。過去のマイグレーションを改変・削除しない。本番DBの削除や旧版への巻き戻しは行わない。

## 費用とオフライン
設定で費用管理を有効にすると想定単価・全体予算・購入時期／分類／目的別の不足費用を表示。単価不明は合計から除外。PWAは公開アプリシェルのみオフラインキャッシュ。ログイン・初回台帳取得は通信必須。起動済み台帳の未同期編集は端末下書きを保持。

V5は正規化SQLを正本とし、変更行を原子的に更新。JSONは履歴・バックアップ・入出力と一時的な更新コマンドに使用。ログイン画面の整理、購入実績・消耗品在庫予測を追加。

V6: 管理者診断・競合の個別解決・未同期Undo・入力検証強化。旧DB削除と独立R2設定は実施していない。API容量上限500KB。

V7: パスキー認証を追加。パスワードによる登録・解除、メールアドレス不要のパスキーログイン、復旧時の失効。ドメイン固定、既存認証維持。
