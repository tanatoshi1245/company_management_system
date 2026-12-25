---
tags: [domain/company-behavior, domain/scout, domain/application, layer/application, type/app-spec, table/cms_company_master, table/cms_company_monthly, table/cms_scout_member_attributes_monthly, table/cms_company_login]
related:
  - "[[README]]"
  - "[[docs/指標定義]]"
status: active
---

# features/company — 企業詳細

## 役割
1 社の契約（期間・残日数）・最終ログインと、3 タブ（求人の実績 / スカウトの実績 / 選考状況。2026-10-30〜）: 選択期間の実績カード・閲覧と応募の推移・誰が求人を見ているか（閲覧 / 応募）・求人ごとの実績の表（求人フィルタ。選ぶとカード・推移・円グラフ・選考状況がその求人の分）/ スカウトの実績カード・送信と興味あり返信の推移・誰にスカウトを送っているか（送信 / 興味あり）・スカウト未利用状況 / 選考状況（面接調整中 → 採用 の 6 枚）を見る。期間（開始月〜終了月）と、複数アカウント（直接 + 紹介 など）の企業はアカウント種別で、実績・推移・円グラフを切り替えられる（2026-10-30〜）。契約時の目標との比較は 2026-10-27 から非表示（`components/TargetVsActualPanel.tsx` は残す）。

**2026-11-30 の追加**: ① 期間の粒度 **月別 / 週別 / 日別**（ヘッダの切替。週別 = 月曜始まり・既定 12 週、日別 = 既定 30 日・最大 93 日）。週別 / 日別ではカード・推移を `/series`（日次マート）から、円グラフと求人の表を同じ API に日付を渡して取る ② ヘッダに**契約体系**のチップ（企業種別マスター = 働くDB の契約が元。マウスオーバーで出所）③ 求人の表に**更新日**の列と**「掲載中のみ」**の絞り込み ④ 文言は日本語 / 英語（`locale.ts` = ページ本体・ヘッダ・求人の表・推移、`locale.panels.ts` = その他のパネル）。

**2026-11-30 の追加 2（絞り込みパネル）**: 期間の粒度・期間・アカウントの操作を、ヘッダから `components/CompanyFilterBar.tsx`（ヘッダとタブの間。スクロールしても画面の上に残る）へ移した。上段は左から固定の順・固定の幅で 期間の粒度 → 期間（開始 / 〜 / 終了）→ アカウント。期間の枠は `.fp-period.no-step` の固定グリッド（150px / 14px / 150px）で、月・週のプルダウンと日付の入力を同じ幅に入れ替えるので、**粒度を切り替えても操作の位置が動かない**（ユーザー指示）。下段は 表示中の期間の要約（`periodLength`）・選択中の条件のチップ（アカウント / 求人 / 掲載中のみ。✕ で外す）・リセット（期間・粒度・アカウント・求人・掲載中のみ を既定へ）。パネルの部品は `src/app/components/ui/FilterPanel.tsx`（`FilterPanel` / `FilterGroup` / `FilterChip`）。**クイック選択（契約開始から / 直近 n か月・週・日）と、期間を前後へずらすボタンは、同日に外した**（ユーザー指示。スカウト未利用のダッシュボードには残している）

**2026-12-24 の変更（NotebookLM の連携をスカウトの実績タブにまとめ、見られる人を絞る。ユーザー指示）**: 「NotebookLM で開く」は、**スカウトの実績タブの「NotebookLM 用のスカウト文面データ」のパネルの中（コピーのボタンの隣。`components/NotebookLink.tsx`）** に移した（それまではヘッダのすぐ下の右端にあり、見つけにくかった）。文面を出せない状態（スカウトなし・表なし）でも、パネルの見出しの下に出す。**パネルごと、見られる人（`/api/me` の `notebook` = Worker の変数 `NOTEBOOK_ALLOWED_EMAILS`）にだけ描く**（`CompanyPage.tsx`）。ほかの人には、パネルもリンクも出さず、`/scout-text`・`/notebook` の API も呼ばない（呼んでも 404）。

**2026-12-25 の変更（NotebookLM 用のスカウト文面データの作り直し。ユーザー指示。テスト環境まで）**: ① `CompanyPage` が、選んでいる期間（`sel.dfrom`〜`sel.dto`）・アカウント（`sel.account`）・期間の表示（`range`・`accountNote`）を `ScoutTextPanel` に渡す。パネルは `?from=&to=&account=` を付けて取りに行き、**その期間に送った文面だけ**を、期間の数字で出す。期間を切り替えた直後は、いまの絞り込みの応答（`period`・`account` が一致）が来るまで前の一覧を出さない。② 選べる文面は 1 つ（ラジオボタン。`picked` に無い / 一覧から消えたら先頭）。選び方のボタンは無くした。③ 貼る文面は `buildScoutTextChat(res, { key })`（`src/shared/scoutTextDoc.ts`）。文字数（`scoutTextChars`）と目安（`SCOUT_TEXT_CHAT_TARGET_CHARS`）を出し、超えたら `Notice`（本文は切らない）。④ 期間と表の期間の関係は `windowCoverage`（inside / startOutside / outside）。⑤ 一覧の「言語」は `detectScoutLang`。文言は `locale.scoutText.ts`。テスト = `tests/app/scoutText.test.tsx`・`tests/app/company.notebook.test.tsx`。「見られる人」の絞り込み（`me?.notebook`）と「NotebookLM で開く」の位置は変えていない。

**2026-12-25 の変更・続き（貼る文面の取り決め v1・テスト環境まで）**: ① 貼る文面の情報の行を、NotebookLM 側のルールが使うものだけにした（送信元の業界・主な送り先の職種（1 つ / 「特定の職種に偏らない」）・元の文面の言語・元の本文の長さ・直し方）。「主な送り先の職種」「直し方」は直近 1 年の数字（応答の `templates[].year`）で決め、一覧の数字は期間のまま（定義は `src/shared/README.md` の `scoutTextDoc.ts`）。② 目安（2,000 字）を超えたら、ボタンが「1/2 をコピー」「2/2 をコピー」「分けずにコピー」の 3 つになり、欄も 1 回目・2 回目の 2 つになる（`splitScoutTextChat`。2 回に分けても 1 回ぶんが目安を超える文面は、その旨を出す）。コピーの代替（Clipboard API が使えないとき）は、画面の外に一時的に置いた欄から写す。③ 一覧は、行のどこをクリックしても選べる（選んでいる行の印は `data-selected`）。表は高さの上限つき（`.scout-text-wrap`。約 10 行で中をスクロール・見出しの行は固定）。④ 期間の断り（`Notice`）は、期間の**始まり**が文面データの期間より前のときだけ（`windowCoverage` = `startOutside`）。終わりだけが外（週 1 回の更新がまだの直近の数日 = 既定の表示でほぼ毎日）のときは出さず、見出しの横の「データは ◯ 送信分まで」に任せる。⑤ ヘルプに、直近の期間は返信率が低く出ること・退会者あてを含まないこと・直し方の決め方を足した。

**2026-12-25 の変更・続き 2（取り決め v1.1・テスト環境まで。上の ② を置き換える）**: ① 情報の行に「元の件名の長さ」を足した（6 行）。② 主な職種あてが 30 通未満でも、文面の全体で 30 通以上なら、全体の数字で「直し方」を判定する（`rewritePlan` の `basis`）。③ **目安（2,000 字）を超えていても、主のボタンは「コピー」（分けない）1 つ**。その下の行に「送信できなかったときは、2 回に分けて貼れます:」として「1/2 をコピー」「2/2 をコピー」を出す（次の手。分けて貼ると NotebookLM の添削がうまくいかないことが多かったため、まず分けずに貼ってもらう。分けた 2 つの欄は、どちらかのボタンを押すと出る。「分けずにコピー」のボタンはやめた）。案内の文も「まず、そのまま貼って送信 → 送信できなかったときだけ、2 回に分ける」の順。④ 貼る文面の欄のすぐ上に 1 行: 「貼る文面の『直し方』と実績の数字は、直近 1 年・全アカウントの合計です（上の一覧は、選んでいる期間・アカウントの数字）」（`yearNote`。一覧の数字と食い違って見えるため）。⑤ 「?」のヘルプを短くした（日本語 697 → 385 字、英語 1,700 → 898 字。直し方の細かい決め方は `src/shared/README.md` と `docs/数値の出所.md` §4.9 に任せる）。

**2026-12-23 の追加（NotebookLM のリンク）**: （位置は上の 2026-12-24 の変更を参照。部品は `components/NotebookLink.tsx`。旧 `CompanyLinks.tsx`。`CompanyLinks.tsx` は、ヘッダのすぐ下の月次レポートの入口だけになった）**「NotebookLM で開く」**（別タブ）を出す。NotebookLM の画面はアプリに埋め込めない（Google ログインが必須で、枠の中での表示を拒否する）ので、企業ごとにノートブックの URL を登録して開くだけにしている。登録・変更・削除は、書き込みできる人（Google ログイン済み）だけ。登録が無く、書き込みもできないときは何も出さない。URL は `https://notebooklm.google.com/notebook/<ID>` の形だけ（`src/shared/schema/notebook.ts`。`?authuser=` などの付け足しは落として保存する）。ノートブックの中身・共有の設定はアプリで扱わない（開けるのは、NotebookLM の側で共有されている Google アカウントだけ）

**2026-12-24 の変更（NotebookLM のリンクを見られる人を絞る・共通のノートブック）**: リンクは、**Worker の変数 `NOTEBOOK_ALLOWED_EMAILS` に入っている人にだけ出す**（ユーザー指示。未設定なら誰にも出さない。`/api/me` の `notebook`。それ以外の人には、リンクの API も呼ばない・API も 404）。開く先は、企業に登録した URL。無ければ**共通のノートブック**（変数 `NOTEBOOK_URL`。`wrangler.jsonc`）で、ボタンは「この企業用のリンクを登録」になる。URL のホスト名は `notebooklm.google.com` と `notebook.google.com` の 2 つ。保存先の表が無い環境（応答の `registrable = false`）では、登録のボタンを出さない。広げるときは、変数にメールアドレスを足す（`@daijob.com` と書けばドメインの全員）。

## 依存するデータ（画面要素 → API → マート列 → BQ 元テーブル）
| 画面要素 | API | マート.列 | BQ 元テーブル |
|---|---|---|---|
| ヘッダ（企業名・状態・種別・業種・プラン）とカード（契約期間・契約終了まで・最終ログイン） | `GET /api/companies/:id?month=` | `cms_company_master.*`, `cms_company_login.last_login_date / days_since_login` | companies, company_profiles, sf_contracts, GA4 `get_ID` |
| 期間・アカウント種別の切替（ヘッダ） | 同上 | `meta.months`、`accounts`（`cms_company_master.accounts_json`）。種別を選ぶと実績・推移は `accountMonthly`（`cms_company_monthly` の `account_type != '__ALL__'`） | company_profiles_full.company_type |
| 求人の実績（求人タブ）: 掲載求人数 / 閲覧件数 / 応募件数 / CV 率（応募件数 ÷ 閲覧件数。`cvRate`。2026-12-02〜） / 採用（応募経由） | 同上（求人選択時は `/jobs?job=`） | `jobs`（`cms_company_master.jobs_json` を期間・種別で distinct 集計）、Σ `cms_company_monthly.job_views / applications / hires_from_application`（期間のうち契約期間中の月） | job_publish_history, jobs_all, member_job_detail_views, member_applications |
| 求人ごとの実績の表（閲覧件数 / 応募件数 / CV 率 = 求人ごとの 応募 ÷ 閲覧。2026-12-02〜）・求人フィルタ（求人タブ） | `GET /api/companies/:id/jobs?from&to&account&job` | `cms_company_job_monthly`（求人キーで SUM。閲覧の多い順。job 指定で月次） | member_job_detail_views, member_applications, jobs_all, job_publish_history |
| 選考状況（6 枚のカード） | 同上 / `/jobs?job=` | 期間の月の `st06〜st11` の合計（`monthly.st` / `accountMonthly.st` / 求人の `st`） | member_applications.status, scouts.application_status |
| スカウトの実績（スカウトタブ）: 送信件数 / 興味あり返信 / 選考中（現在）/ 採用（スカウト経由） | 同上 | Σ `cms_company_monthly.scout_sent / interested_by_reply_month / hires_from_scout`、終了月の `in_selection` | scouts, scout_histories, member_applications.status |
| 求人の表の Hot Job 期間（ホットジョブの最新の設定期間） | 同上（`rows[].hot`） | `cms_company_job_monthly.hotjob_from / hotjob_to / hotjob_last_seen / hotjob_start_unknown` | active_jobs_hotjob_history |
| 掲載した求人の条件（日本語レベル / 英語レベル / 勤務地 / 職種 / 年収幅 の円グラフ。求人の表の右。試作） | 同上（`rows[].cond`） | `cms_company_job_monthly.job_japanese_level / job_english_level / job_location / job_occupation / job_salary_band`（求人 1 件 = 1。直接応募は除く） | jobs_all |
| 閲覧と応募の推移・スカウト送信と興味あり返信の推移（どちらも同じ目盛の 1 軸。各月の数値はホバーのみ） | 同上 | `cms_company_monthly`（選択期間・契約期間中。種別は `accountMonthly`） | 同上 |
| 誰が求人を見ているか（閲覧 / 応募。求人選択時はその求人）/ 誰にスカウトを送っているか（送信 / 興味あり）（属性タブ 8 種の円グラフ） | `GET /api/companies/:id/attributes?from&to&account&job` | `cms_scout_member_attributes_monthly`（`kind` = view / application / scout を期間・アカウント種別で SUM。語学レベルは番号の降順） | member_job_detail_views / member_applications / scouts × member_details × member_profile_latest |
| 週別 / 日別のカード・推移（2026-11-30〜） | `GET /api/companies/:id/series?from&to&grain&account&job` | `cms_company_daily`（企業 × 種別 × 日）、求人選択時は `cms_company_job_daily`。月で足すと `cms_company_monthly` に一致 | scouts, scout_histories, member_applications, member_job_detail_views |
| 週別 / 日別の円グラフ・求人の表 | `/attributes` / `/jobs` に日付（`YYYY-MM-DD`）を渡す | `cms_member_attributes_daily`、`cms_company_job_daily`（+ 求人の属性は `cms_company_job_monthly`） | 同上 |
| 求人の表の 更新日 / 掲載中のみ | `/jobs`（`rows[].updatedOn / live`） | `cms_company_job_monthly.job_updated_on / is_published_now` | jobs_all.recruitment_updated_at, active_jobs |
| ヘッダの契約体系 | `GET /api/companies/:id`（`company.contractPlan / contractSrc / contractSrcDate / service`） | `cms_company_master.contract_plan_unified / contract_source / contract_source_date / htdb_service` | company_effect_summary_daily_contract, htdb_company_contracts |
| NotebookLM で開く（スカウトの実績タブ・文面データのパネルの中のリンク。登録・変更・削除。見られる人だけ） | `GET / PUT / DELETE /api/companies/:id/notebook` | （マートなし）D1 `company_notebooks.url` | （なし。CS が登録する URL） |
| スカウト未利用状況（対象月・理由・補足・出所。「理由を登録する」→ `/scout-unused`） | 同上 + D1 `scout_unused_entries`（API が重ねる） | `cms_company_master.scout_unused_json` | scout_unused_companies_monthly |
| NotebookLM 用のスカウト文面データ（スカウトの実績タブの最下部。**見られる人だけ**。`ScoutTextPanel`。**選んでいる期間・アカウントに送った文面**の一覧から 1 つ選び、NotebookLM のチャットに貼る文面（依頼 1 行 + 情報 6 行 + 件名 + 本文）をコピー。目安の文字数を超える文面も、まず分けずにコピー（送信できなかったときだけ、2 回に分けてコピー）。2026-12-23〜。期間での絞り込み・1 つだけの選択は 2026-12-25〜） | `GET /api/companies/:id/scout-text?from=&to=&account=` | `cms_scout_text_templates`（件名・本文）/ `cms_scout_text_daily`（文面 × 送信日 × 職種 × アカウント種別 の送信・興味あり返信）/ `cms_scout_text_company_occ`（職種の中央値）。期間（送信日）とアカウントの絞り込みが掛かる。求人の絞り込みは掛からない。表は直近 1 年・週 1 回更新 | scouts, scout_histories, messages, member_details, company_profiles_full（`bq/scout_text/README.md`） |

全体の表は [`docs/データ紐付け.md`](../../../../docs/データ紐付け.md)。

## URL 状態
`from=YYYY-MM` / `to=YYYY-MM`（期間。既定は契約開始月（窓より前なら窓の先頭）〜当月）、`account=<直接|紹介|派遣>`（アカウント種別。空 = 全体。複数アカウント企業だけ）、`tab=jobs|scout|selection`（既定 jobs）、`job=<set_id|job_id|direct>`（求人フィルタ）、`attr=<attribute_type>`（属性タブ）、`grain=week|day`（期間の粒度。空 = 月別）、`dfrom` / `dto`（週別 / 日別の期間 `YYYY-MM-DD`。空 = 既定）、`live=1`（求人の表を掲載中のみに）。詳細本体は `to` で取得し、期間・アカウントの切替は再取得しない（属性の内訳だけ別 API）。戻るとボードのフィルタが復元される（History API）。

## 編集するときの入口
CompanyPage.tsx（URL 状態・取得。詳細本体 + 属性 API + 求人 API、タブの出し分け。タブの中身は `key={tab}` で別インスタンスにし、求人タブの 閲覧 / 応募 の選択がスカウトタブの円グラフに残らないようにする）→ companyModel.ts（期間・アカウント・求人の確定 `resolvePeriod`、スコア・累積と推移の系列（求人選択時は求人の月次）、求人の期間集計 `countJobs`、選考状況 `selection`、属性の内訳 `buildBreakdown`）→ components/（CompanyLinks（ヘッダのすぐ下の、月次レポートの入口。出している環境だけ）/ ScoutTextPanel（NotebookLM 用のスカウト文面データ。見られる人だけ）+ NotebookLink（その中の「NotebookLM で開く」と URL の登録）/ CompanyHeader（期間・アカウント切替）/ CompanyTabs / SummaryPanel / ViewsAppsPanel / ScoutTrendPanel / AttributePiePanel / JobsTablePanel（求人の表・テキスト検索 `filterJobRows`・フィルタ）/ JobConditionsPanel（掲載した求人の条件の円グラフ。`jobConditionRows`。求人選択時はその求人の一覧）/ SelectionPanel / ScoutUnusedPanel。TargetVsActualPanel は未使用で保管）。
チャート部品は `src/app/components/charts/`（DualLineChart / PieChart。Bullet / AttributeBars / TimelineBar は未使用で保管）。
応答の形は `src/shared/schema/company.ts`、Worker 側は `routes/companies.ts` → `services/companyService.ts` → `sql/companyDetail.ts`。

## テスト
tests/app/company.notebook.test.tsx（NotebookLM のリンク）, tests/worker/notebook.test.ts, tests/shared/notebook.test.ts, tests/app/company.test.tsx, tests/app/company.grain.test.tsx（週別 / 日別・更新日・掲載中のみ・契約体系・英語ページ）, tests/app/company.panels.i18n.test.tsx, tests/worker/companies.test.ts, tests/worker/series.test.ts
