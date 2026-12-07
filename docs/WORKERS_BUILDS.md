# Cloudflare Workers Builds 運用手順

## 現行環境
- Worker: item-planner / https://item-planner.nywhatisbudou.workers.dev/
- D1: item-planner-native、binding DB、設定は wrangler.jsonc
- 本番ブランチ: main、ルート: /
- Build command: npm run validate
- Deploy command: npm run deploy:cloudflare
- Node.js 22以降、preview builds 無効（本番DBを共有しない）
- 日次バックアップのCron: 18:00 UTC（03:00 JST）

日常の更新は GitHub main → Workers Builds。既存D1のIDを置き換えたり、初期化したりしない。デプロイ時に未適用マイグレーションのみ順番に適用する。

## 新規環境を構築する場合のみ
1. 専用D1を作り、wrangler.jsonc の database_id を設定する。別アプリのDBを再利用しない。
2. Workers Buildsで上記設定を行い、初回デプロイを完了する。
3. D1 Consoleで scripts/issue-admin-invitation.sql を実行し、1時間有効の管理者招待コードを取得する。既に初期登録済みなら発行されない。SETUP_KEYは不要。
4. アプリで管理者登録、復旧コード保管、必要に応じ家族招待を行う。

## デプロイ後の確認
/api/health の database が ready、appVersion が期待する値であること、ログイン後に品目数と補足、共有保存、複数端末での同期を確認。日次バックアップ実行と復元を検証。既存ユーザーは再登録不要。

## 独立バックアップ
必要に応じて非公開R2バケットを作り、Workerに BACKUPS バインディングを追加する。設定変更を wrangler.jsonc に反映し、バケットのライフサイクルで保持期間を指定する。R2の設定は未実施。アカウント認証情報は台帳JSONバックアップに含まない。

## 旧環境の廃止
旧アプリのコードはmainから除去済み。GitHub Pages、旧Worker・旧D1、GitHubリポジトリ公開設定は管理画面で状態を確認してから変更する。本番D1内の旧テーブルは移行の検証とバックアップを済ませるまで保持する。scripts/check-legacy-retirement.sql は読み取り専用の確認クエリ。旧テーブルの削除は別の承認済みマイグレーションで行う。過去の適用済みSQLは変更しない。

V5診断は schemaVersion=6、appVersion=5.0.0。V5の書き込み後は旧Workerへの単純な巻き戻しを行わない。移行前のJSONバックアップを確認し、旧版テーブルは別の検証済み廃止手順まで保持する。
