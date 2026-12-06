# Google Drive共有（試験版）の設定

この機能は Google Drive API と Google Picker API を使用するブラウザー側の手動同期です。台帳データは GitHub に書き込みません。既存のローカル保存・CSV・HTML・JSON機能はそのまま利用できます。

## 1. Google Cloud の初期設定（管理者が一度実施）

1. [Google Cloud Console](https://console.cloud.google.com/) でプロジェクト（例: Item Planner）を作成。
2. [API ライブラリ](https://console.cloud.google.com/apis/library) で Google Drive API と Google Picker API を有効化。
3. [Google Auth Platform](https://console.cloud.google.com/auth/overview) で Branding・Audience を設定。個人のGoogleアカウントの場合は External を選び、テスト運用では利用する家族全員をテストユーザーに追加。
4. Data Access で `https://www.googleapis.com/auth/drive.file` を設定。
5. Clients で OAuth クライアント（ウェブ アプリケーション）を作成。承認済みの JavaScript 生成元は `https://kameusagiyahoo.github.io`。この方式ではリダイレクト URI やクライアントシークレットの入力は不要。
6. [認証情報](https://console.cloud.google.com/apis/credentials) でブラウザーAPIキーを作成。ウェブサイト制限に `https://kameusagiyahoo.github.io/*`、API 制限に Google Picker API（必要に応じて Google Drive API）を設定。
7. プロジェクトの概要画面にある数値の「プロジェクト番号」を控える。

公式: [OAuth token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)、[Google Picker](https://developers.google.com/workspace/drive/picker/guides/web-picker)、[Drive API](https://developers.google.com/workspace/drive/api/reference/rest/v3/files/update)。

## 2. アプリ内設定

[物品計画台帳](https://kameusagiyahoo.github.io/item-planner/) の「出力・連携」→「Google Drive共有」→「連携設定」に、同一プロジェクトの OAuth クライアント ID、制限付きブラウザー API キー、プロジェクト番号を入力。
これらは端末に保存される。秘密鍵やクライアントシークレットは不要。アクセストークンはメモリだけに保持し、ページ再読み込み・期限切れ後は再認証する。

## 3. 最初の端末と家族の端末

- 最初の端末で Google 認証し、「新規共有ファイル」を押す。現在の全台帳が JSON で Drive に作成される。
- 「Driveで開く」から、そのファイルを家族のGoogleアカウントに編集者として共有する。リンクを知る全員への公開は不要。
- 家族は同じ Cloud 設定を入力し、自分の Google アカウントで認証。「共有ファイルを選択」から該当 JSON を選ぶ。置換確認をすると端末の台帳に反映される。
- 運用中は編集前に「読み込む」、編集後に「保存する」。同時に保存しないこと。

## 4. 競合・データ保護

保存前に Drive のバージョンと最後に取得した台帳内容を照合し、変更があれば中止。保存直前のバージョン再確認、取得できる場合の If-Match、保存後の再取得・照合も実施。ただし Drive のメディア更新における原子的な比較交換の保証は確認できておらず、完全な同時更新防止ではない。
競合時は端末 JSON を出力して退避し、共有データを読み込んだ後、必要な変更を再入力する。自動マージは未実装。置換・保存前のバックアップを端末に1件保持し、「同期前バックアップを出力」から取得可能。
端末データ・共有先の関連付けは別々に管理し、連携解除で Drive のファイルは削除しない。

## 5. AIエージェント利用

Drive 上の JSON は、台帳データ本体と日本語項目名の rows、補足コメント、出力時刻を含む。既存のエージェントで、共有ファイル名を指定して取得・質問する。エージェントが JSON の本文を取得できない場合は JSON を手動添付する。Drive検索のインデックス遅延・対応形式はエージェントに依存するため、更新時刻を確認する。

質問例：「Google Drive の物品計画台帳の JSON を読み込み、現在の時期に購入予定で不足している物を、必要数・所持数・補足とともに教えて。未登録の情報は推測しないで。」

## 6. 未検証・今後の課題

実際の OAuth 認証・Picker 選択・Drive への読み書き・iPhone実機の確認には Cloud 設定とテストユーザーが必要。リアルタイム同期、確実な原子的同時編集、差分マージは未実装。実運用前にサンプルデータで2端末テストを行うこと。
