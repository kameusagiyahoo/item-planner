# Google Drive参照用JSON出力

D1が正本。Driveは閲覧・外部参照用の出力先であり、Driveから台帳を直接上書きする機能はない。

## Google Cloudの設定
1. Google Cloud Consoleでプロジェクトを選択または作成。
2. Google Drive API と Google Picker API を有効にする。
3. OAuthの同意画面を設定し、テスト運用の場合は利用者をテストユーザーに登録。スコープは https://www.googleapis.com/auth/drive.file。
4. ウェブアプリ用OAuthクライアントの承認済みJavaScript生成元に https://item-planner.nywhatisbudou.workers.dev を追加。
5. ブラウザーAPIキーのウェブサイト制限に https://item-planner.nywhatisbudou.workers.dev/*、API制限にPicker等の必要なAPIを設定。
6. OAuthクライアントID、制限付きAPIキー、数値のプロジェクト番号を控える。クライアントシークレットは不要。

## アプリの設定と操作
出力・連携 → Google Drive参照用出力 → 連携設定。上記3項目を入力後、Google認証を行い、新規共有ファイルを作成するか既存の台帳JSONを出力先として選択する。共有権限はGoogle Drive側で個別に設定する。選択だけではD1を変更しない。

参照用JSONを更新する際は先にD1の共有保存を完了する。外部変更を検出した場合は出力を中断し、出力先の内容を確認して選択し直す。自動出力は初期OFF。アプリを開いていてOAuthトークンが有効な間に限る。アプリを閉じている間の同期は行わない。

設定はユーザー・台帳ごとに保存。アクセストークンはメモリのみ。Drive上のファイルを台帳に戻したい場合はJSONをダウンロードし、アプリの明示的なJSON取り込みを利用する。本番OAuthと実機の動作は別途検証する。
