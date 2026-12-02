---
tags: [domain/application, layer/application, type/guide]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
status: active
---

# components/charts — チャート規約

## 役割
インライン SVG のチャート部品（Sparkline / DualLineChart / PieChart / **BarChart（ColumnChart = 縦棒・HBarList = 横棒の一覧。2026-11-30〜）** / Bullet / HeatCell / AttributeBars / TimelineBar。Bullet / AttributeBars / TimelineBar は 2026-10-27 から未使用で保管）。ライブラリは使わない。SmallMultiples / CumulativeChart / CohortMatrix は 2026-10-23 に廃止。

## 規約（dataviz スキル準拠。実装前に必ずロードする）
- 量は 1 色（`--seq-*`）、良し悪しはヒートマップ 5 段階（`--heat-*`）と状態色（必ずラベル併記）
- **2 軸は禁止**（例外なし）。企業ページの「閲覧と応募の推移」「スカウト送信と返信の推移」も `DualLineChart` の **1 軸**で描く: 2 本の線を同じ目盛に置き、線の縦の差がそのまま件数の差になるようにする（120 と 30 の差は 120 と 60 の差より広く見える。ユーザー指示 2026-11-11。2026-10-27〜11-10 の 2 軸（右軸 = 左軸 × 比率）は廃止）
- 2px の線、グリッドは `--grid`、目盛は 11px の等幅数字、3D・グラデーション・影なし。**線の上に各点の数値は出さない**（ホバーのツールチップだけ。ユーザー指示 2026-11-11）
- `role="img"` + `aria-label`、複数系列は「表で見る」の代替を用意
- パレット検証: `validate_palette.js` の結果を本ファイル末尾に記録する

## 2026-11-30 の追加
- **DualLineChart** は 3 本以上・週別 / 日別にも使う: `formatX` / `formatTip`（目盛とツールチップの表示。既定は月）、系列の色は CSS 変数（`--cat-1`）か色コード。軸の目盛は件数で端数が出ないよう 4 等分できなければ 5 等分 / 2 等分（`axisTicks`）。データが無いときも同じ入れ物を描く（あとからデータが届いたときに幅の計測が効くように）
- 軸の目盛（`axisTicks`）: 件数の軸に端数を出さない。最大値が 1〜3 のときは 1 刻み（0.5 刻みだと整数に丸めた目盛が 1, 2, 2 のように重なる。日別は件数が小さいのでよく起きる。2026-11-30〜）
- **PieChart**: `maxSlices`（スライスの上限）、スライスごとの `color` / `display`。値の表示名は表示言語に合わせる（`trv`）
- **BarChart**: `ColumnChart`（時系列の量。1 系列・1 色 `--seq-4`、棒は最大 24px・上端だけ 4px の角丸・基線から、値は棒の上（狭いときはホバーだけ）、ホバーのツールチップ）と `HBarList`（項目どうしの比較。大きい順の横棒、値は棒の先）
- **スカウト未利用のダッシュボードの色**: 理由（8 区分）の識別色は円グラフと同じ検証済みの 8 色（`PIE_COLORS`）を**理由の番号ごとに固定**で割り当てる（順位では決めない。絞り込みで項目が減っても同じ理由は同じ色）。折れ線は上位 5 つ + 「その他」（グレー）の最大 6 本で、凡例と「表で見る」を付ける。新しい色は足していないのでパレットの再検証は不要

## 依存するデータ
部品は props で受け取るだけ（マートに直接依存しない）。元テーブルは各 feature の README を参照。

## テスト
tests/app/*.test.tsx の描画テスト

## パレット検証の記録（dataviz スキル `scripts/validate_palette.js`、2026-10-23）

| パレット | 値（tokens.css） | 結果 |
|---|---|---|
| 順序（量）`--seq-1…6` | `#E8ECF7 #C9D2EE #A9B8E3 #7F94D2 #4B63BE #2B3AA4` | PASS（L 単調減少、隣接ステップの ΔE ≥ 8、面との対比 OK） |
| 発散（良し悪し）`--heat-n2 … --heat-p2` | `#B3261E #EFB3AE #ECE9E4 #AFBCEA #2B3AA4` | 両腕とも中点から外へ L が単調（赤腕 L 90→45、紺腕 L 80→34）。中点は無彩色に近い暖色グレー。両端は白文字で対比 ≥ 4.5:1（白文字は ±2 だけに使う）。検証器の「順序・カテゴリ」チェックは発散には適用しない |
| 状態色（ペース・ヘルス） | `good / warn / bad` | 必ずラベル併記（`.dot` + 文字）。色だけで意味を伝えない |
| 識別色（円グラフ 8 色）`PIE_COLORS` | `#2a78d6 #eb6834 #1baf7a #eda100 #e87ba4 #008300 #6250d6 #e34948`（dataviz スキルの参照パレット） | `node scripts/validate_palette.js "<8 色>" --mode light`: ALL CHECKS PASS（L 帯内、CVD 最悪 ΔE 9.1 (protan) / 5.8 (tritan)、通常視 19.6）。tritan が 6 未満の隣接ペアは構成比の直接ラベル + 2px の隙間 + 凡例で補う。9 件目以降は「その他」、(未入力) はグレー |
| 識別色（2 系列の折れ線）`--cat-1 / --cat-2` | `#414AB2 #B8860B` | `node scripts/validate_palette.js "#414AB2,#B8860B" --mode light`: ALL CHECKS PASS（L 帯 0.43–0.77 内、CVD ΔE 31.8 (protan) / 26.9 (tritan)、通常視 ΔE 34.9、面との対比 ≥ 3:1）。凡例 + 最終点の直接ラベルで色だけに頼らない。`#232C95`（--seq-5）は L 帯の外で FAIL したので使わない |
| 月次レポートのスライドの折れ線（1 系列）`DECK_LINE`（`features/csDeck/slides/_shared/charts.tsx`。2026-12-02） | `#3f43b0`（slide_creator の系列 1 番目） | `node scripts/validate_palette.js "#3f43b0" --mode light`: ALL CHECKS PASS（L 帯・彩度・面との対比 3:1 以上）。指標ごとに 1 枚のグラフ（1 系列・1 軸）なので、色で見分ける系列は無い。増減は ▲ / ▼ と数値で出す |

ダークモードは v1 では未対応（`[data-theme='dark']` のトークンだけ残してある。対応時はダーク面で再検証する）。
