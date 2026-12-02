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
| `schema.ts` | CS の入力の形（`CsDeckInput`。zod strict）・テンプレート ID の一覧・文字数の上限（`CS_DECK_LIMITS`）・保存 API の応答 |
| `renewal.ts` | 契約更新のご提案の対象・時期・更新後の期間。**Salesforce の「契約更新商談の自動作成」（SF-20261104-01）と同じロジック**（Term の寄せ方、① = N か月前の月の 1 日、② = K か月前の月の 15 日、土日は月曜） |
| `insights.ts` | 良かった点・改善できる点・来月の戦略の候補を、数値から決まった規則で出す（AI は使わない。閾値は定数） |

## 依存するデータ
ここは計算だけ（API・マートを読まない）。渡される数値の元は [docs/月次レポート.md](../../../docs/月次レポート.md) §3。
`renewal.ts` の元の仕様は、claude_analysis の `02_データエンジニアリング/SFMCP/リリース記録/SF-20261104-01_実装まとめ.md` §2〜§4。

## 編集の入口
- 入力の項目・上限: `schema.ts`（保存済みの行が読めなくなる変え方をするときは、`v` を上げて読み替える）
- 候補の規則: `insights.ts` と docs/月次レポート.md §4
- 契約のご提案: `renewal.ts`。Salesforce の Flow を変えたら、こちらも合わせる

## テスト
`tests/shared/csDeck.test.ts`（Flow の実装まとめの例と同じ日付になること、対象の判定、候補の規則、入力の形）
