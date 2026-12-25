import { byLang } from '../../../shared/i18n/lang';
import { fmtInt } from '../../lib/format';
import type { ScoutLang } from '../../../shared/scoutTextLang';

/**
 * 企業詳細「NotebookLM 用のスカウト文面データ」パネル（components/ScoutTextPanel.tsx）の文言。
 * 書き方は src/app/i18n/README.md。生成する文面そのもの（src/shared/scoutTextDoc.ts）は日本語だけ（NotebookLM のソースとカスタム指示が日本語のため）。
 * 使い方: 描画の中で `const t = ts();`。
 */
const ja = {
  title: 'NotebookLM 用のスカウト文面データ',
  help: 'この企業が、上で選んでいる期間（アカウントを選んでいれば、そのアカウント）に送った新規スカウトの文面を 1 つ選び、NotebookLM のチャットに貼る文面にします。添削のルールは NotebookLM の側にあります。対象は、直近 1 年に同じ文面を 3 通以上送ったものです。メールアドレス・電話番号・会員 ID・宛名は伏せてあり、退会した会員あての分は含みません。一覧の数字は、選んでいる期間に送信した分です（興味ありは送信した日で数えるので、上のカードとは一致しません。直近に送った分は、返信が出そろうまで低く出ます）。貼る文面の「主な送り先の職種」と「直し方」は、期間・アカウントに関係なく、直近 1 年の数字で決めます（30 通以上送っていて、興味あり返信率が職種の中央値以上なら「小さく直す」）。データは週 1 回の更新で、求人の絞り込みは掛かりません。',
  lead: (range: string, account: string, dataTo: string, refreshedAt: string) => `${range}${account} に送信した文面・データは ${dataTo} 送信分まで（${refreshedAt} 更新）`,
  steps: ['下の表で、添削したい文面を 1 つ選ぶ（行をクリック）', '「コピー」を押す', 'NotebookLM のチャットに貼って送信する'],
  stepsAria: '使い方',
  tableAria: 'スカウト文面の一覧',
  col: { pick: '選択', no: '#', subject: '件名', lang: '言語', sends: '送信', replies: '興味あり', rate: '返信率', to: '主な送り先', below: '中央値を下回る職種' },
  langName: { ja: '日本語', en: '英語', mixed: '日英併記', other: 'その他' } as Record<ScoutLang, string>,
  pickAria: (no: number) => `文面 ${no} を選ぶ`,
  noSubject: '（件名なし）',
  toValue: (occ: string, sends: string) => `${occ} ${sends} 通`,
  truncated: (shown: number, total: number) => `文面は、この期間の送信の多い順に ${fmtInt(shown)} 件まで表示しています（全 ${fmtInt(total)} 件）`,
  copy: 'コピー',
  copyPart1: '1/2 をコピー',
  copyPart2: '2/2 をコピー',
  copied: 'コピーしました',
  copiedPart1: '1/2 をコピーしました。NotebookLM に貼って送信してから、「2/2 をコピー」を押してください',
  copiedPart2: '2/2 をコピーしました。NotebookLM に続けて貼って送信してください',
  copyFailed: 'コピーできませんでした。下の欄の文面を選択してコピーしてください',
  /** 目安を超えた文面の、次の手（主のボタンの下の行） */
  splitLead: '送信できなかったときは、2 回に分けて貼れます:',
  splitChars: (c1: string, c2: string) => `1/2 = ${c1} 字・2/2 = ${c2} 字`,
  summary: (no: number, chars: string, target: string) => `文面 ${no}・${chars} 字（目安 ${target} 字以内）`,
  overTargetSplit: (chars: string, target: string) => `貼る文面が ${chars} 字で、目安の ${target} 字を超えています（本文が長いため。本文は切らずに載せています）。まず、そのまま貼って送信してください。送信できなかったときだけ、2 回に分けて貼ってください（下の「1/2 をコピー」→ NotebookLM に貼って送信 →「2/2 をコピー」→ 続けて貼って送信）。`,
  overTarget: (chars: string, target: string) => `貼る文面が ${chars} 字で、目安の ${target} 字を超えています（本文が長いため。本文は切らずに載せています）。そのまま貼って送信を試してください。NotebookLM のチャットで送信できないことがあります。`,
  partStillOver: '（本文が特に長いため、2 回に分けても 1 回ぶんが目安を超えています。送信できないことがあります）',
  part1Label: '1 回目に貼る文面（1/2）',
  part2Label: '2 回目に貼る文面（2/2）',
  part1Aria: 'NotebookLM のチャットに貼る文面（1/2）',
  part2Aria: 'NotebookLM のチャットに貼る文面（2/2）',
  previewAria: 'NotebookLM のチャットに貼る文面',
  /** 貼る文面の欄のすぐ上に出す 1 行（一覧の数字 = 選んでいる期間、貼る文面の数字 = 直近 1 年。食い違って見えるため） */
  yearNote: '貼る文面の「直し方」と実績の数字は、直近 1 年・全アカウントの合計です（上の一覧は、選んでいる期間・アカウントの数字）。',
  startOutsideWindow: (from: string, to: string) => `文面データがあるのは ${from}〜${to} に送信した分です（直近 1 年・週 1 回更新）。選んでいる期間のうち、${from} より前に送信した分は含まれていません。`,
  outsideWindow: (from: string, to: string) => `選んでいる期間は、文面データのある期間（${from}〜${to} に送信した分。直近 1 年・週 1 回更新）の外です。期間を変えてください。`,
  emptyInPeriod: (range: string, account: string) => `${range}${account} に送信した文面はありません（対象は、直近 1 年に同じ文面を 3 通以上送った文面）。期間を変えてください。`,
  emptyNoScouts: 'この企業は直近 1 年に送信したスカウトがありません',
  loadError: 'スカウト文面のデータを取得できませんでした',
  pending: 'スカウト文面のデータはまだ用意されていません（BigQuery の表がありません）',
};

const en: typeof ja = {
  title: 'Scout message data for NotebookLM',
  help: 'Pick one first-contact scout message this company sent in the period selected above (and the selected account, if any) to build a text to paste into the NotebookLM chat. The review rules live in NotebookLM. Only messages sent 3 times or more over the last 12 months are listed. Email addresses, phone numbers, member IDs and salutations are masked, and scouts to members who have since left are excluded. Numbers in the list are for scouts sent in the selected period (interested replies are counted by send date, so they differ from the cards above; recent sends look lower until replies come in). The main recipient occupation and the rewrite level in the pasted text use the last 12 months, whatever period or account is selected ("light edit" when 30 or more were sent and the interested-reply rate is at or above the occupation median). Data is refreshed weekly; the job filter does not apply.',
  lead: (range, account, dataTo, refreshedAt) => `Messages sent ${range}${account} · data through ${dataTo} (updated ${refreshedAt})`,
  steps: ['Pick one message to review in the table below (click a row)', 'Click "Copy"', 'Paste it into the NotebookLM chat and send'],
  stepsAria: 'How to use',
  tableAria: 'List of scout messages',
  col: { pick: 'Pick', no: '#', subject: 'Subject', lang: 'Language', sends: 'Sent', replies: 'Interested', rate: 'Reply rate', to: 'Main recipients', below: 'Occupations below median' },
  langName: { ja: 'Japanese', en: 'English', mixed: 'Japanese + English', other: 'Other' },
  pickAria: (no) => `Pick message ${no}`,
  noSubject: '(no subject)',
  toValue: (occ, sends) => `${occ} ${sends}`,
  truncated: (shown, total) => `Showing the top ${fmtInt(shown)} messages by sends in this period (${fmtInt(total)} in total)`,
  copy: 'Copy',
  copyPart1: 'Copy 1/2',
  copyPart2: 'Copy 2/2',
  copied: 'Copied',
  copiedPart1: 'Copied 1/2. Paste it into NotebookLM and send, then click "Copy 2/2"',
  copiedPart2: 'Copied 2/2. Paste it into NotebookLM next and send',
  copyFailed: 'Could not copy. Select the text in the box below and copy it manually',
  splitLead: 'If it could not be sent, you can paste it in two parts:',
  splitChars: (c1, c2) => `1/2 = ${c1}, 2/2 = ${c2} characters`,
  summary: (no, chars, target) => `Message ${no} · ${chars} characters (guide: up to ${target})`,
  overTargetSplit: (chars, target) => `The text is ${chars} characters, over the guide of ${target} (the message body is long; it is included in full, not cut). First, paste it as is and send. Only if it could not be sent, paste it in two parts ("Copy 1/2" below → paste into NotebookLM and send → "Copy 2/2" → paste next and send).`,
  overTarget: (chars, target) => `The text is ${chars} characters, over the guide of ${target} (the message body is long; it is included in full, not cut). Try pasting and sending it as is. NotebookLM may not accept it in the chat.`,
  partStillOver: '(The message body is very long, so a part is still over the guide even when split in two. NotebookLM may not accept it.)',
  part1Label: 'Text to paste first (1/2)',
  part2Label: 'Text to paste second (2/2)',
  part1Aria: 'Text to paste into the NotebookLM chat (1/2)',
  part2Aria: 'Text to paste into the NotebookLM chat (2/2)',
  previewAria: 'Text to paste into the NotebookLM chat',
  yearNote: 'The rewrite level and the numbers in the text below are totals for the last 12 months across all accounts (the list above shows the selected period and account).',
  startOutsideWindow: (from, to) => `Message data covers scouts sent ${from}–${to} (last 12 months, refreshed weekly). Scouts sent before ${from} in the selected period are not included.`,
  outsideWindow: (from, to) => `The selected period is outside the range of the message data (scouts sent ${from}–${to}; last 12 months, refreshed weekly). Change the period.`,
  emptyInPeriod: (range, account) => `No messages were sent ${range}${account} (only messages sent 3 times or more over the last 12 months are included). Change the period.`,
  emptyNoScouts: 'This company sent no scouts in the last 12 months',
  loadError: 'Could not load the scout message data',
  pending: 'The scout message data is not ready yet (the BigQuery tables do not exist)',
};

/** NotebookLM 用のスカウト文面データのパネルの文言（今の言語） */
export const ts = (): typeof ja => byLang(ja, en);
