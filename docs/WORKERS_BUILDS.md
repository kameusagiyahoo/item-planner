# Cloudflare Workers Builds版への移行

## 初期設定（家計簿アプリと同様）
1. 現行のGitHub Pages版で台帳のJSONを保存。新しいURLはブラウザ保存領域が異なるため自動移行しない。
2. Cloudflare DashboardのD1で別データベース item-planner-native を作成（APACを選択できる場合はAPAC）。家計簿DBと以前の item-planner DBは使用しない。Database IDを wrangler.jsonc の REPLACE_WITH_D1_ID に設定してcommit。IDは認証秘密ではない。
3. Workers & Pages → Create application / Import a repository → GitHubの item-planner を選択。Worker名 item-planner、production branch main、root /。Build command: npm run validate、Deploy command: npm run deploy:cloudflare。Node 22以降を使用。ロックファイルがまだないため npm install を利用し、npm ci を強制しない。最初の正常ビルド後にlockfileを作成・commitする。
4. Preview buildsは無効にする（本番DBを共有させない）。Workerのworkers.devを有効化。Cloudflare Accessはアプリ内認証を使うので原則不要。
5. D1 Consoleで scripts/issue-admin-invitation.sql のSQLを実行し、出力されたtokenを控える。SETUP_KEYは不要。コードは1時間有効・1回限り。第三者には共有しない。
6. Worker URLを開く。管理者登録でメール、12文字以上のパスワード、家族名、管理者招待コードを入力。復旧コードを安全に保管。アプリ設定または出力・連携から家族を招待。
7. 旧台帳のJSONを新アプリで読み込み、D1へ保存されたことを確認。新端末から確認してから旧公開を停止し、リポジトリをPrivateへ変更。

## Google Drive
Google CloudのOAuth JavaScript originに実際の https://item-planner.<subdomain>.workers.dev を追加し、APIキーのリファラー制限にも同URLを追加。従来のGoogle Cloudプロジェクトを再利用。Driveは参照用出力のみ、手動更新。エージェントでの取得確認は別途必要。

## 注意
Workerの初回デプロイ、D1 ID設定、管理者招待発行、Private切替はCloudflare/GitHub管理画面で実施。旧GitHub Actions方式はこの版には不要。実際に動作するまでは旧版を保持する。Node 22 SQLite統合テストをビルドで実行するが、本番実行確認前に完了とみなさない。
