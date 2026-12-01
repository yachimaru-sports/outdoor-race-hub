# プロジェクト運用・開発ルール（アウトドアレースハブ）

本ファイルは、`d:\AI-System\ブログサイト` における開発・データ更新・公開検証において常に順守するプロジェクトルールです。

---

## 1. 提携おすすめショップ・ブランド最低掲載数ルール（必須・厳守）

装備カタログ（`src/data/gears.json`）には、以下の提携パートナーのおすすめ商品を**常に指定数以上**掲載し続けること。

1. **RUNPLUS（公式通販 `runplus.shopselect.net`）: 必ず 2品以上 掲載すること**
   - `id` は `gear-runplus-...` とし、`dealUrl` / `officialUrl` / `standardUrl` には `https://runplus.shopselect.net/items/...` の有効な実商品URLを設定する。
   - 売り切れや 404（商品ページ削除）等で 2品未満になる場合は、必ず RUNPLUS 公式通販の在庫あり別商品で補充すること。
2. **INNER FACT（楽天市場 `item.rakuten.co.jp`）: 必ず 2品以上 掲載すること**
   - `id` は `gear-innerfact-...`、`officialUrl` は `https://inner-fact.co.jp/` とし、`dealUrl` には `https://item.rakuten.co.jp/...` の有効な在庫あり楽天市場商品ページを設定する。
   - 売り切れ等で 2品未満になる場合は、必ず楽天市場の INNER FACT 在庫あり別商品で補充すること。
3. **2品未満での公開・デプロイ禁止**
   - 上記いずれも 2品未満のまま本番公開・デプロイしてはならない。`scripts/refresh_gears.mjs` の自動補充エンジンおよび `scripts/validate_site_data.mjs` / `scripts/verify_site_preflight.mjs` のハードゲートでこれを強制する。

---

## 2. 商品データ品質・毎日全品実測検証ルール

- 楽天市場・Shopify（Ledlenser公式等）・外部提携ショップ（RUNPLUS 等の BASE ストア）を含む **全商品 100%** について、毎日リンク疎通・404検知・在庫確認・実売価格・定価・画像を実測検証すること。
- 404 や売り切れの商品が見つかった場合は、商品画像の CDN が生きていても除外または代替商品へ置換すること。
- コードや商品データを変更した際は、公開前検証（`node scripts/validate_site_data.mjs`）と本番ビルド（`npm run build`、事前監査 `verify_site_preflight.mjs` を含む）にすべて合格してから本番反映すること。

---

## 3. デプロイ・作業保護ルール

- コード・データ修正後、公開前検証（`node scripts/validate_site_data.mjs`）と本番ビルド（`npm run build`）に合格したら、ユーザーへの事前確認を待たずにそのまま即座に `git commit` ＆ `git push origin main` まで完了させて本番（GitHub Pages）へ反映すること。
- `.github/workflows/deploy.yml` による GitHub Pages 自動デプロイを起動させる通常変更は、コミットメッセージを `chore(auto):` で**始めない**こと（`chore(auto):` は自動同期用でありデプロイワークフローから除外される）。
- ワークスペース直下の未追跡動画・SNSプロモ生成スクリプト（`outdoor_race_hub_tiktok.mp4`、`scripts/build_sns_promo_from_images.py` 等）は作業保護対象とし、明示的な指示がない限りコミットや削除を行わないこと。
