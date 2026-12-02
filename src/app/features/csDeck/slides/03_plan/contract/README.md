---
tags: [layer/application, type/guide]
related:
  - "[[features/csDeck/slides/README]]"
  - "[[docs/月次レポート]]"
status: active
---

# `plan.contract` — ご契約内容のご提案

## 役割
現在のご契約（プラン・期間・スカウト枠・求人枠）→ ご更新のご提案（同じ内容・同じ長さ。金額と補足は CS の任意入力）と、日程 3 段階（ご提案・ご相談 → お申込みの目安 → ご更新後のご契約開始）。**時期と内容は、Salesforce の契約更新商談の自動作成（SF-20261104-01）と同じロジック**（`src/shared/csDeck/renewal.ts`）。

## 直したいときに開くファイル
| 直したいもの | ファイル |
|---|---|
| 文言（タイトル・リード文・見出し・注記） | `text.ts` |
| 並び・部品 | `Slide.tsx` |
| 色・余白 | `src/app/styles/deck-slide.css` の末尾（`cd-*`） |
| 出す条件 | `csDeckModel.ts` の `planSlides`（自動 = 対象の契約（前金の Daijob / Working Abroad / RPO）で、今日がご提案の開始以降〜契約終了日まで。「出す」「出さない」で上書き） |

## 依存するデータ
契約 = `cms_company_master`（`plan_name`・`active_from` / `active_to`・`scout_limit`・`job_posting_limit`・`contract_type_unified`・`htdb_service`）。金額・補足 = CS の入力（`contract`）。金額はマートに無い。
