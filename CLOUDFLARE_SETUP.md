# Cloudflare版（D1を正本にする）設定

## 1. Cloudflareの準備

- [Cloudflare Dashboard](https://dash.cloudflare.com/) にログイン。Workers & Pagesを利用できるアカウントを選択し、workers.devサブドメインを設定（未設定の場合のみ）。
- Account IDを確認。
- [API Tokens](https://dash.cloudflare.com/profile/api-tokens) で対象アカウント限定のカスタムトークンを作成。権限は Account / Workers Scripts / Edit、Account / D1 / Edit。必要に応じて Workers のデプロイに要求される追加権限のみ付与。既存の適切なトークンがあれば再利用可能。
- 家族用アクセスキーをパスワードマネージャーで生成（英数字等のランダムな32〜64文字）。Cloudflare APIトークンとは別物。チャットやリポジトリ本文に貼らない。

## 2. GitHub Actions secrets

[リポジトリのActions secrets](https://github.com/kameusagiyahoo/item-planner/settings/secrets/actions) に次の3つを登録（New repository secret）。

| Name | Secret |
|---|---|
| CLOUDFLARE_ACCOUNT_ID | CloudflareアカウントID |
| CLOUDFLARE_API_TOKEN | Cloudflareのデプロイ用APIトークン |
| FAMILY_ACCESS_KEY | 家族用のランダムなアクセスキー |

既存の同名D1を利用する場合、オプションとしてActions variablesに D1_DATABASE_ID を設定できる。未設定なら item-planner という名前のD1を検索し、なければ作成する。

## 3. 一括公開

[Deploy Cloudflare API](https://github.com/kameusagiyahoo/item-planner/actions/workflows/deploy-cloudflare.yml) → Run workflow → main → Run workflow。

GitHub Actionsがテスト、D1検索・作成、マイグレーション、Worker公開、家族用キー設定を順に実行する。ログに表示される https://item-planner-api.<サブドメイン>.workers.dev を控える。公開URLの /health が {"ok":true,"configured":true} を返すことを確認。台帳APIは認証が必要。

## 4. 既存データ移行と家族の利用

[物品計画台帳](https://kameusagiyahoo.github.io/item-planner/) の「出力・連携」→ Cloudflare 共有台帳 → 接続設定。Worker URLと家族用アクセスキーを入力。最初の端末は先にJSONをバックアップし、正しい台帳であることを確認して「端末データを初期登録」。既存共有データがあれば初期登録では上書きできない。

家族の端末は同じURL・キーで接続し、共有台帳の読み込みを確認する。編集後の約0.9秒の操作間隔を目安に自動保存し、接続中は約20秒ごとに変更を確認。画面表示とネットワーク状況に依存する。認証キーはセッションストレージにのみ保存。端末データは従来通りローカルストレージにも保持する。切断中の変更は接続・同期できるまで端末に残る。

競合時は自動保存を止める。端末JSONを先に保存し、共有データを明示的に読み込み、必要な変更を再入力する。自動マージは未実装。同期前バックアップも1件取得可能。

## 5. Google Drive・AI連携

Cloudflare接続中はDriveを参照専用の出力先に限定する。既存の [DRIVE_SETUP.md](DRIVE_SETUP.md) のGoogle Cloud設定を再利用。「Google Drive参照用出力」で認証、新規JSON作成または既存出力先選択、参照用JSON更新。出力前に共有DBとの同期状況とバージョンを確認する。Driveから台帳への読み込みはCloudflare接続中は禁止。Drive出力は現在手動。AIには最新の出力日時を確認させる。JSON取得可否はエージェント依存。

## 6. 設計上の制約・検証

- 初期版は1家族・1台帳、D1の ledger テーブルに正規化済みの既存 items/plans/periods を含むJSON全体を格納。500KB以内。revision を WHERE 条件にした原子的更新で同じrevisionの保存は片方だけ成功する。
- 家族共通キーによる認証で、ユーザー別権限・ログは未実装。キーを知る人は読み書きできるため非公開で管理する。キー漏えい時はGitHub secretを更新し再デプロイする。公開クライアントコードに秘密情報を含めない。
- WorkerとD1の本番動作・実際のCloudflare認証情報・iPhone実機・Drive OAuthは未検証。Actionsのテストは模擬D1を使用する。
- 定期Drive出力、個別レコードの差分マージ、MCP、ユーザー別認証は今後の拡張。リアルタイムWebSocket同期ではない。
