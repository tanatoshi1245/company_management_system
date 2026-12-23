import { byLang } from '../../../shared/i18n/lang';
import { fmtInt } from '../../lib/format';

/**
 * 企業詳細「NotebookLM 用のスカウト文面データ」パネル（components/ScoutTextPanel.tsx）の文言。
 * 書き方は src/app/i18n/README.md。生成する文面そのもの（src/shared/scoutTextDoc.ts）は日本語だけ（NotebookLM のソースが日本語のため）。
 * 使い方: 描画の中で `const t = ts();`。
 */
const ja = {
  title: 'NotebookLM 用のスカウト文面データ',
  help: 'この企業が直近 1 年に送った新規スカウト（最初の 1 通）の文面と実績を、NotebookLM に読み込ませる文面にまとめます。同じ文面を 3 通以上送ったものだけが対象で、メールアドレス・電話番号・会員 ID・宛名は伏せてあります。会員 ID や氏名は含みません。職種の中央値は、直接採用の企業でその職種へ 10 通以上送った企業の興味あり返信率の中央値です。データは週 1 回の更新です。',
  lead: (from: string, to: string, refreshedAt: string) => `${from}〜${to} に送信した分・${refreshedAt} 更新`,
  steps: ['下の表で、添削したい文面を選ぶ', '「データをコピー」して、NotebookLM の「ソースを追加 → コピーしたテキスト」に貼る（「ダウンロード」した .md をアップロードしてもよい）', '「依頼文をコピー」して、NotebookLM のチャットに貼る'],
  stepsAria: '使い方',
  presetAria: '文面の選び方',
  preset: { top: (n: number) => `送信の多い ${n} 件`, below: '職種の中央値を下回る文面', all: 'すべて', none: '選択を外す' },
  tableAria: 'スカウト文面の一覧',
  col: { pick: '選択', no: '#', subject: '件名', sends: '送信', replies: '興味あり', rate: '返信率', to: '主な送り先', below: '中央値を下回る職種' },
  pickAria: (no: number) => `文面 ${no} を選ぶ`,
  noSubject: '（件名なし）',
  toValue: (occ: string, sends: string) => `${occ} ${sends} 通`,
  truncated: (shown: number, total: number) => `文面は送信の多い順に ${fmtInt(shown)} 件まで表示しています（全 ${fmtInt(total)} 件）`,
  copyDoc: 'データをコピー',
  download: 'ダウンロード（.md）',
  copyRequest: '依頼文をコピー',
  copied: { doc: 'データをコピーしました', request: '依頼文をコピーしました' },
  copyFailed: 'コピーできませんでした。下の欄の文面を選択してコピーしてください',
  summary: (picked: number, chars: string) => `${picked} 文面・約 ${chars} 字`,
  previewAria: 'NotebookLM に読み込ませる文面',
  requestTitle: 'NotebookLM のチャットに貼る依頼文',
  requestAria: 'NotebookLM のチャットに貼る依頼文',
  emptyNoScouts: 'この企業は直近 1 年に送信したスカウトがありません',
  emptyNoTemplates: '同じ文面を 3 通以上送った文面がありません。職種別の実績だけを出力します',
  loadError: 'スカウト文面のデータを取得できませんでした',
  pending: 'スカウト文面のデータはまだ用意されていません（BigQuery の表がありません）',
};

const en: typeof ja = {
  title: 'Scout message data for NotebookLM',
  help: 'Builds a text for NotebookLM from the first-contact scout messages this company sent over the last 12 months, with their results. Only messages sent 3 times or more are included, and email addresses, phone numbers, member IDs and salutations are masked. No member IDs or names are included. The occupation median is the median interested-reply rate of direct-hire companies that sent 10 or more scouts to that occupation. Data is refreshed weekly.',
  lead: (from, to, refreshedAt) => `Sent ${from}–${to} · updated ${refreshedAt}`,
  steps: ['Pick the messages to review in the table below', 'Click "Copy data" and paste it into NotebookLM via "Add source → Copied text" (or upload the downloaded .md)', 'Click "Copy request" and paste it into the NotebookLM chat'],
  stepsAria: 'How to use',
  presetAria: 'Message selection presets',
  preset: { top: (n) => `Top ${n} by sends`, below: 'Below the occupation median', all: 'All', none: 'Clear' },
  tableAria: 'List of scout messages',
  col: { pick: 'Pick', no: '#', subject: 'Subject', sends: 'Sent', replies: 'Interested', rate: 'Reply rate', to: 'Main recipients', below: 'Occupations below median' },
  pickAria: (no) => `Pick message ${no}`,
  noSubject: '(no subject)',
  toValue: (occ, sends) => `${occ} ${sends}`,
  truncated: (shown, total) => `Showing the top ${fmtInt(shown)} messages by sends (${fmtInt(total)} in total)`,
  copyDoc: 'Copy data',
  download: 'Download (.md)',
  copyRequest: 'Copy request',
  copied: { doc: 'Data copied', request: 'Request copied' },
  copyFailed: 'Could not copy. Select the text in the box below and copy it manually',
  summary: (picked, chars) => `${picked} messages · about ${chars} characters`,
  previewAria: 'Text to load into NotebookLM',
  requestTitle: 'Request to paste into the NotebookLM chat',
  requestAria: 'Request to paste into the NotebookLM chat',
  emptyNoScouts: 'This company sent no scouts in the last 12 months',
  emptyNoTemplates: 'No message was sent 3 times or more. Only the results by occupation are included',
  loadError: 'Could not load the scout message data',
  pending: 'The scout message data is not ready yet (the BigQuery tables do not exist)',
};

/** NotebookLM 用のスカウト文面データのパネルの文言（今の言語） */
export const ts = (): typeof ja => byLang(ja, en);
