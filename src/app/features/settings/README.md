---
tags: [domain/application, layer/application, type/app-spec]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
status: active
---

# features/settings — 設定・ヘルプ

## 役割
データの鮮度（マート更新・営業日）、Worker の設定の有無、担当上書きの一覧、プラン既定値、指標の定義（src/shared/metrics/definitions.ts から生成）。

## 依存するデータ（画面要素 → API → ソース）
| 画面要素 | API | ソース |
|---|---|---|
| 鮮度 | `GET /api/meta` | cms_refresh_log、祝日 JSON |
| 設定の有無 | `GET /api/health` | Worker の変数（値は出ない） |
| 担当・枠の上書き一覧 | `GET /api/settings/overrides` + `GET /api/board?month=`（企業名） | D1 company_settings |
| プラン別の既定目標（行 = ボードに出ているプラン ∪ 登録済み） | `GET/PUT /api/settings/plan-defaults`（PUT は verified） | D1 plan_target_defaults + audit_log |
| Worker のキャッシュを捨てる | `POST /api/admin/cache/bump`（verified） | D1 app_meta.cache_epoch |
| ヘルプ: 指標の定義一覧 | — | `src/shared/metrics/definitions.ts`（METRICS / DERIVED_DEFINITIONS） |

## 編集するときの入口
SettingsPage.tsx / HelpPage.tsx → components/（PlanDefaultsEditor, OwnerOverrideList, CacheBumpButton, DefinitionsList）。
画面の文言（日本語 / 英語）は `locale.ts`（`t()`。ja と en を同じキーで。決まりは `src/app/i18n/README.md`）。指標の名前・式は `src/shared/metrics/definitions.ts` の `metricLabel` / `metricFormula` / `metricGroupLabel` / `derivedLabel` / `derivedFormula`、注記は `src/shared/caveats.ts` の `caveatText(id, text)`（API は日本語の文を返し、画面が id で英語にする）。指標・注記を足したら英語版（同じファイルの `METRIC_EN` / `DERIVED_EN` / `CAVEAT_EN`）も足す（tests/app/pages.i18n.test.tsx が漏れを検出する）。Worker 側は `routes/settings.ts` / `routes/admin.ts`。

## テスト
tests/app/settings.test.tsx, tests/app/pages.i18n.test.tsx（英語表示）, tests/worker/settings.test.ts
