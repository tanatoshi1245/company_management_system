---
tags: [domain/company-behavior, domain/sales, layer/application, type/app-spec]
related:
  - "[[docs/月次レポート]]"
  - "[[features/csDeck/README]]"
status: active
---

# shared/csDeck — 月次レポートの共有ロジック（画面と Worker の両方が使う）

## 役割
| ファイル | 内容 |
|---|---|
| `schema.ts` | CS の入力の形（`CsDeckInput`。zod strict。**v2**）・場面（`CS_DECK_SCENES`）・契約体系（`CS_DECK_KINDS`）・スライドの言語（`CS_DECK_LANGS`）・テンプレート ID の一覧（`CS_DECK_TEMPLATES`）・文字数の上限（`CS_DECK_LIMITS`）・v1 の読み替え（`migrateCsDeckInput`）・保存 API の応答 |
| `presets.ts` | 資料の 4 つの型（契約体系 × 場面）ごとの、スライドの既定の並び（`DECK_PRESETS`: must = 必ず入る / default = 既定で入る / optional = 足せる）。テンプレート・場面・契約体系の名前（日本語 / 英語）。企業の契約体系 → 資料の契約体系（`kindOfContract`） |
| `insights.ts` | 現状・課題・今後の取り組みの候補を、数値から決まった規則で出す（AI は使わない。日本語 / 英語。閾値は定数） |
| `renewal.ts` | 契約更新の対象・時期・更新後の期間。**Salesforce の「契約更新商談の自動作成」（SF-20261104-01）と同じロジック**（Term の寄せ方、① = N か月前の月の 1 日、② = K か月前の月の 15 日、土日は月曜） |
| `simulation.ts` | 成果報酬の「プランの比較と試算」の計算（総コスト = 固定の料金 + 想定年収 × 料率 × 採用人数。税抜。前提は CS の入力） |
| `format.ts` | スライドの中の、数・月・日付・円・率の書き方（スライドの言語ごと。画面の表示言語には左右されない） |

## 依存するデータ
ここは計算だけ（API・マートを読まない）。渡される数値の元は [docs/月次レポート.md](../../../docs/月次レポート.md) §3。
`renewal.ts` の元の仕様は、claude_analysis の `02_データエンジニアリング/SFMCP/リリース記録/SF-20261104-01_実装まとめ.md` §2〜§4。
`presets.ts` の並びの元は、CS の実際の資料 33 件（[docs/CS資料の項目と要素.md](../../../docs/CS資料の項目と要素.md)・[docs/月次レポート_構成案.md](../../../docs/月次レポート_構成案.md) §3）。

## 編集の入口
- 入力の項目・上限: `schema.ts`（保存済みの行が読めなくなる変え方をするときは、`v` を上げて `migrateCsDeckInput` で読み替える）
- 型ごとの並び: `presets.ts` と docs/月次レポート.md §2
- 候補の規則: `insights.ts` と docs/月次レポート.md §4（文は、保存の上限に収まる長さにする）
- 契約更新の日付: `renewal.ts`。Salesforce の Flow を変えたら、こちらも合わせる

## テスト
`tests/shared/csDeck.test.ts`（Flow の実装まとめの例と同じ日付になること、対象の判定、候補の規則（日本語 / 英語・上限に収まること）、入力の形と v1 の読み替え、4 つの型の並び、試算、書式）
