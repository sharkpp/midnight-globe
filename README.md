# MIDNIGHT GLOBE — 世界の0時カウントダウン

地球をゆっくり回しながら、世界中のタイムゾーンの「0時（真夜中）」を
カウントダウンするダーク＆サイバーなウェブアプリです。

公開版: [sharkpp.github.io/midnight-globe](https://sharkpp.github.io/midnight-globe/)
（Canary = `main` の最新。`main` へのpushで GitHub Actions が自動デプロイします）

バージョン一覧（[一覧ページ](https://sharkpp.github.io/midnight-globe/versions.html)）:

<!-- versions:start -->
| バージョン | リリース日 | 公開URL |
|---|---|---|
| Canary | main の最新（随時更新） | [開く](https://sharkpp.github.io/midnight-globe/canary/) |
| latest（v1.6.0） | 2026-12-28 | [開く](https://sharkpp.github.io/midnight-globe/latest/) |
| v1.6.0 | 2026-12-28 | [開く](https://sharkpp.github.io/midnight-globe/v1.6.0/) |
| v1.5.0 | 2026-12-14 | [開く](https://sharkpp.github.io/midnight-globe/v1.5.0/) |
<!-- versions:end -->

`index.html` をブラウザで開くだけでも動きます（単一ファイル、ビルド不要、
外部依存は時刻補正APIのみ）。

## 紹介動画

[media/midnight-globe-intro.mp4](media/midnight-globe-intro.mp4)（31秒、音声付き）

動画は本物のアプリ画面を撮影して生成しています。再生成は:

```sh
npm i -D puppeteer-core   # 初回のみ (.npmrc で Takumi Guard 経由)
node tools/make-intro-video.mjs
```

`MG_RECORD=1` でビルドすると録画用フック（`window.__mgRecord`:
表示時刻・地球の向き・ズーム・設定・フォーカスの制御）が有効になり、
生成プログラムがヘッドレスChromeでアプリを台本どおりに動かしながら
撮影します（通常ビルドではフックは無効で、公開版には含まれません）。
映像は仮想時計を1フレームずつ進める決定的ステップ撮影で滑らかな30fpsにし、
音声は別パスで実時間再生してアプリ本物の音（BGM・カウントダウン音・チャイム）を
録音して合成します。キャプションだけオーバーレイで追加します。
必要なもの: Node.js、Chrome（`CHROME_PATH` で指定可）、ffmpeg。

## 機能

- **地球表示**: ドットマトリクス風の地球がゆっくり回転。緯度経度線、
  昼夜の境目（太陽方向による明暗）、大気のグロー、軌道リング付き。
- **タイムゾーンごとの現在時刻**: 代表都市約100を、現在のUTCオフセット
  （夏時間対応、`Intl` で判定）でグループ化。地球儀上の各タイムゾーン
  エリアから**引出線**を出して、UTCオフセット・現在時刻・都市名の
  ラベルを表示します（密度は設定で変更可）。配置は「地球の周囲」
  （引出線で外へ）と「地球に重ねる」（アンカー位置に直接表示、
  重なるラベルは間引き）から選べます。引出線は
  「同じ時刻でまとめる／まとめない（地域ごと）」も選べます。地域ごとの
  場合は重なるラベルを間引き、拡大・回転で見えるようになります。
  ラベルをダブルクリック（スマホはダブルタップ）するとその時間帯へ
  地球が向いてフォーカスします。一覧パネルと同じ時間帯の地域の
  分割カードも併用できます。
- **手動回転・拡大縮小**: 地球をドラッグ／スワイプで回せます（慣性付き）。
  拡大縮小はホイール、ピンチ、画面左の＋／−ボタン、設定スライダー、
  `+`/`-` キーのいずれでも。縮尺リセットは「リセット」ボタン、地球の
  ダブルクリック／ダブルタップ、`0` キー。操作後は設定した時間
  （既定8秒、3秒〜1分／戻らない）だけ自動回転・自動フォーカスが
  止まります。スマホ／PCは自動判別して、操作方法の
  ヒントとボタンサイズを切り替えます。
- **縦横レイアウト**: 横向きは次の0時パネルを左・一覧を右に、縦向きは
  地球を上・次の0時パネルを下に自動で配置し直します。
- **次の0時へのフォーカス**: 0時が近づくと（既定2分前、設定可）地球が
  回転して該当地域を正面に向け、時間帯の帯と都市マーカーを強調表示。
  一覧の行をクリックするとその時間帯へ手動フォーカス（15秒）もできます。
- **カウントダウン演出**: 0時の10秒前（設定可）から巨大な数字で
  カウントダウンし、0の瞬間に「00:00」を表示（普段の0時は花火なし）。
  **新年（1月1日 0時）の場合だけ派手**に、金色の
  「HAPPY NEW YEAR」＋大量の花火＋紙吹雪＋フラッシュになります。
- **外部APIによる時刻補正**: PCの時計ではなく外部の時刻取得APIで補正します。
  - 取得は起動時＋既定1分ごと（設定で「最初だけ／30秒／1分／5分」に変更可）
  - ソース: [timeapi.io](https://timeapi.io)（ミリ秒精度、CORS対応）→
    worldtimeapi.org → Cloudflare trace（秒精度のため最終手段）の順にフォールバック
  - 往復時間の半分を差し引いて補正量を推定し、補正量と誤差目安を画面に表示
  - APIに繋がらない場合はPC時刻にフォールバックし、その旨を表示
  - 同期の合間は `performance.now()` で進めるため、PC時計のジャンプに影響されません
- **タイムゾーン移動**: 左の◀／▶ボタン（または←／→キー）で、
  0時が来る順にタイムゾーンを移動してフォーカスできます。移動先の
  オフセット・現在時刻・都市名がトースト表示されます。
- **NEXT MIDNIGHTパネル**: 左の「0:00」ボタン（または `N` キー）で
  表示ON/OFF。「次は…あと…」は折り返さず1行で省略表示します。
- **言語**: 設定の先頭で日本語／Englishを切り替えられます
  （都市名も連動。`?lang=en` で英語起動）。
- **設定**: 右下の⚙ボタン（または `S` キー）から
  - UIモード: フル表示／ボタンのみ／非表示（非表示時は画面右下隅に
    ポインタを寄せるとボタンが現れます。`H` キーでも切替）
  - アクセントカラー（シアン／マゼンタ／グリーン／アンバー）
  - タイムゾーン一覧の表示・並び順、秒表示、12/24時間表示、都市名の言語
  - 地球の回転速度・傾き、緯度経度線、昼夜表示、自動フォーカスと開始タイミング
  - カウントダウン開始秒数、演出の強さ、カウントダウン音・チャイム
  - 時刻再同期の間隔、手動再同期
  - BGM（生成アンビエント、オン/オフ可）と、カウントダウン音・チャイムの
  パターン選択（クラシック/ソフト/ベル/デジタル、選択時に試聴）
- 起動時の演出（小さな地球が回転しながら近づき、ラベルとUIがフェードイン。
  通常のリロードでは出ず、ページを開いたときだけ。設定でオン/オフ可）
- ラベル・UIのフェードイン/アウト（設定でオン/オフ可）
- 演出テスト（次の0時／新年の12秒前へ表示だけジャンプするデモ）
  - 設定は変更のたびに自動で `localStorage` に保存されます
    （縮尺やNEXT MIDNIGHTの表示状態も含む）。初期化は設定画面
    上部の「設定を初期化」ボタンから（確認ダイアログ付き）
- **サイネージ用URLパラメータ**: `?ui=button` / `?ui=hidden` で起動時の
  UIモードを指定、`?demo=midnight` / `?demo=newyear` でデモ状態から起動。
- キーボード: `S` 設定 / `H` UI切替 / `N` NEXT MIDNIGHT切替 / `F` 全画面 / `Esc` 設定を閉じる

## 開発

ソースは `src/` に分割し、ビルドで単一ファイル `index.html` を生成します。

```
src/index.template.html  テンプレート（CSS/JSを埋め込む）
src/style.css
src/time-core.js         時刻ロジック（ブラウザとNodeテストで共用）
src/cities.js            代表都市リスト（IANAタイムゾーン＋座標）
src/land-data.js         陸地ドット格子（Natural Earth 110m由来、ビットパック）
src/app.js               本体（描画・同期・設定・演出）
tools/build.mjs          index.html 生成
test/time-core.test.mjs  単体テスト
```

```sh
node tools/build.mjs          # index.html を再生成
node --test test/time-core.test.mjs
```

陸地ドットは Natural Earth の陸地ポリゴン（world-atlas の land-110m）を
1.4°格子でサンプリングして生成したものです。

## バージョン管理・リリース

変更履歴は [CHANGELOG.md](CHANGELOG.md) に残します。リリース手順:

1. `CHANGELOG.md` の Unreleased を新バージョンの節にし、`package.json` の version を上げる
2. コミットして `main` にpush（Canaryが更新される）
3. `git tag vX.Y.Z` して `node tools/update-readme-versions.mjs` で
   上のバージョン表を更新し、コミットしてから
   `git push origin main vX.Y.Z`

タグをpushすると、GitHub Release（リリースノートは CHANGELOG の該当節＋
直前タグからのコミット一覧）と、GitHub Pages の `/latest/` および
`/vX.Y.Z/` が自動で公開されます。

### Cloudflare Workers での公開

静的アセット（Static Assets）として公開できます。Workerのコードは不要です。

```sh
npx wrangler login    # 初回のみ
npm run deploy:workers  # _site/ を組み立てて wrangler deploy
```

公開用フォルダ `_site/`（ルート=Canary、`/canary/`、`/latest/`、
`/vX.Y.Z/`、バージョン一覧）は `node tools/build-site.mjs` が組み立て、
GitHub Pages と共用しています。設定は [wrangler.jsonc](wrangler.jsonc)。
pushで自動デプロイする場合は、Cloudflareダッシュボードの
Workers & Pages → Create application → Import a repository でこの
リポジトリを接続し、ビルドコマンドに `node tools/build-site.mjs`、
デプロイコマンドに `npx wrangler deploy` を指定してください
（過去バージョンの組み立てにはgitタグが必要です）。

## ライセンス

MIT License（[LICENSE](LICENSE) 参照）。

陸地ドットデータは [Natural Earth](https://www.naturalearthdata.com/) の陸地ポリゴン（パブリックドメイン）から生成したものです。
