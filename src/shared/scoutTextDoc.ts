import { SCOUT_TEXT_MIN_PAIR_SENDS, SCOUT_TEXT_MIN_TEMPLATE_SENDS, type ScoutTextOcc, type ScoutTextResponse, type ScoutTextSegment, type ScoutTextTemplate, type TopValue } from './schema/scoutText';

/**
 * NotebookLM に読み込ませる文面（Markdown）を、GET /api/companies/:id/scout-text の応答から組み立てる。
 * 文面は日本語だけで作る（NotebookLM のソース = 文面事例集 が日本語のため。画面の表示言語には従わない）。
 * 項目は NotebookLM のソースの文面事例と同じ: 企業名・業界・実績・受信者の属性の構成・件名・本文（claude_analysis の 20261223_直接採用_職種別返信率中央値以上企業_新規スカウト）。
 * 数字は応答の値だけを使う（ここで推定・補完しない）。
 */

/** 1 つの文面につき、属性の構成まで書く送り先の職種の数（送信の多い順） */
export const DOC_SEGMENTS_PER_TEMPLATE = 3;
/** 属性の構成を書くのは、その職種あての送信がこの通数以上のときだけ（少ないと 1 人の属性がそのまま出る） */
export const DOC_SEGMENT_MIN_SENDS = 5;

const TYPE_JA: Record<string, string> = { 直接: '直接採用', 紹介: '人材紹介', 派遣: '人材派遣', RPO: 'RPO', DA: 'Daijob Agent' };

const int = (n: number): string => Math.round(n).toLocaleString('en-US');
/** 率（%）。分母 0 は「–」 */
export const ratePct = (num: number, den: number): string => (den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '–');
const pct = (r: number): string => `${(r * 100).toFixed(1)}%`;

/** 語学レベルの値の先頭に付く並び順の番号（「6. ネイティヴ」の「6. 」）を外す */
const noOrder = (v: string): string => v.replace(/^\d+\.\s*/, '');

/** 上位 3 つを「値 92%、値 8%」の形に（分母 = その職種あての送信数） */
function top3(xs: TopValue[], den: number, label: (v: string) => string = (v) => v): string {
  if (!xs.length || den <= 0) return '–';
  return xs
    .slice(0, 3)
    .map((x) => `${label(x.v)} ${Math.round((x.n / den) * 100)}%`)
    .join('、');
}

/** 職種の中央値と比べた判定。送信が少ない・中央値が無い（職種が未入力 / 不明）ときは null */
export function benchVerdict(sends: number, replies: number, o: Pick<ScoutTextOcc, 'benchRate'> | undefined): 'below' | 'aboveOrEqual' | null {
  if (!o || o.benchRate === null || sends < SCOUT_TEXT_MIN_PAIR_SENDS) return null;
  return replies / sends < o.benchRate ? 'below' : 'aboveOrEqual';
}

/** この文面が中央値を下回っている送り先の職種（その職種あて 10 通以上のものだけ） */
export function belowOccupations(t: ScoutTextTemplate, occs: ScoutTextOcc[]): string[] {
  const by = new Map(occs.map((o) => [o.occ, o]));
  return t.segments.filter((s) => benchVerdict(s.sends, s.replies, by.get(s.occ)) === 'below').map((s) => s.occ);
}

/** 本文をコードブロックに入れるとき、本文中の ``` でブロックが閉じないようにする */
const fenceSafe = (s: string): string => s.replace(/```/g, "'''");
/** 表のセルに入れる文字列（| と改行をつぶす） */
const cell = (s: string): string => s.replace(/\|/g, '｜').replace(/\s+/g, ' ').trim();
/** 見出しに入れる件名（改行をつぶし、長すぎるものは切る） */
const headline = (s: string | null): string => {
  const one = (s ?? '').replace(/\s+/g, ' ').trim();
  if (!one) return '（件名なし）';
  return one.length > 60 ? `${one.slice(0, 60)}…` : one;
};

function segmentBlock(s: ScoutTextSegment, o: ScoutTextOcc | undefined): string[] {
  const bench = o && o.benchRate !== null ? `（職種の中央値 ${pct(o.benchRate)}）` : '';
  const out = [`### 送り先: ${s.occ}`, '', `- この職種での実績: 送信 ${int(s.sends)} 通 / 興味あり返信 ${int(s.replies)} 通 / 返信率 ${ratePct(s.replies, s.sends)}${bench}`];
  if (o) out.push(`- この企業のこの職種あて全体: 送信 ${int(o.sends)} 通 / 興味あり返信率 ${ratePct(o.replies, o.sends)}`);
  out.push(`- 送信方法: 手動 ${int(s.sends - s.autoSends)} 通、自動 ${int(s.autoSends)} 通`);
  out.push(`- 受信者の最終経験職種（中）: ${top3(s.occMid, s.sends)}`);
  out.push(`- 受信者の国籍: ${top3(s.nationality, s.sends)} ／ 現住所: ${top3(s.residence, s.sends)}`);
  if (s.age) out.push(`- 受信者の年齢: 中央値 ${int(s.age.p50)} 歳（${int(s.age.p25)}〜${int(s.age.p75)} 歳が中心）`);
  out.push(`- 受信者の日本語レベル: ${top3(s.japanese, s.sends, noOrder)} ／ 英語レベル: ${top3(s.english, s.sends, noOrder)}`);
  out.push(`- 採用: ${int(s.hires)} 名`, '');
  return out;
}

function templateBlock(t: ScoutTextTemplate, no: number, occs: Map<string, ScoutTextOcc>): string[] {
  const out = [
    `## 文面 ${no}｜${headline(t.subject)}`,
    '',
    `- 文面ID: ${t.key}`,
    `- この文面の全職種での実績: 送信 ${int(t.sends)} 通 / 興味あり返信 ${int(t.replies)} 通 / 返信率 ${ratePct(t.replies, t.sends)}`,
    `- 送信方法: 手動 ${int(t.sends - t.autoSends)} 通、自動 ${int(t.autoSends)} 通 ／ 本文 ${int(t.chars)} 字`,
    `- 送信した期間: ${t.firstSent}〜${t.lastSent}`,
    `- 採用: ${int(t.hires)} 名`,
    `- 送り先の職種の内訳: ${t.segments.map((s) => `${s.occ} ${int(s.sends)} 通`).join('、') || '–'}`,
    `- 件名: ${(t.subject ?? '').replace(/\s+/g, ' ').trim() || '（件名なし）'}`,
    '',
    '本文:',
    '',
    '```text',
    fenceSafe(t.body),
    '```',
    '',
  ];
  const detailed = t.segments.filter((s) => s.sends >= DOC_SEGMENT_MIN_SENDS).slice(0, DOC_SEGMENTS_PER_TEMPLATE);
  for (const s of detailed) out.push(...segmentBlock(s, occs.get(s.occ)));
  return out;
}

export interface ScoutTextDocOptions {
  /** 載せる文面の ID（応答の templates[].key）。未指定 = 応答にある文面すべて。順番は応答の順（送信の多い順） */
  keys?: readonly string[];
  /** 作成日（YYYY-MM-DD） */
  today: string;
}

/** NotebookLM のソースにする文面（Markdown） */
export function buildScoutTextDoc(res: ScoutTextResponse, opts: ScoutTextDocOptions): string {
  const c = res.company;
  const picked = opts.keys ? res.templates.filter((t) => opts.keys!.includes(t.key)) : res.templates;
  const occs = new Map(res.occupations.map((o) => [o.occ, o]));
  const sends = res.occupations.reduce((a, o) => a + o.sends, 0);
  const replies = res.occupations.reduce((a, o) => a + o.replies, 0);
  const withText = res.occupations.reduce((a, o) => a + o.sendsWithText, 0);
  const out: string[] = [`# ${scoutTextDocTitle(res)}`, '', `作成日: ${opts.today}（契約企業マネジメントシステムで作成）`, ''];
  out.push('## このデータの読み方', '');
  if (res.window) out.push(`- 期間: ${res.window.from}〜${res.window.to} に送信された新規スカウト（企業が最初に送った 1 通。再送や返信後のやり取りは含まない）。退会した会員あては含まない。`);
  out.push(
    '- 興味あり返信率 = 興味あり返信のあったスカウト数 ÷ 送信スカウト数。',
    `- 職種 = 受信者の最終経験職種（大）。職種の中央値 = 直接採用の企業のうち、その職種へ ${SCOUT_TEXT_MIN_PAIR_SENDS} 通以上送った企業の興味あり返信率の中央値。`,
    `- 文面は、同じ文面を ${SCOUT_TEXT_MIN_TEMPLATE_SENDS} 通以上送ったものだけを載せている。本文中の [メールアドレス] [電話番号] [会員ID] 〇〇様 は個人情報を伏せた箇所。`,
    '- 採用 = その文面を受け取った人のうち、その企業に採用された人数（企業の管理画面のステータスが採用、または Salesforce の採用決定者に登録）。',
    `- 送信 ${SCOUT_TEXT_MIN_PAIR_SENDS} 通未満の返信率は振れが大きいので、中央値との比較はしていない。`,
    '',
  );
  out.push('## 企業の情報', '', `- 企業名: ${c.name}`, `- 業界: ${c.industry ?? '（未設定）'}`, `- 企業種別: ${TYPE_JA[c.type] ?? c.type}${c.contractPlan ? ` ／ 契約プラン: ${c.contractPlan}` : ''}`);
  if (c.contractFrom || c.contractTo) out.push(`- 契約期間: ${c.contractFrom ?? '?'}〜${c.contractTo ?? '?'}`);
  out.push(`- 新規スカウト全体（期間内）: 送信 ${int(sends)} 通 / 興味あり返信 ${int(replies)} 通 / 返信率 ${ratePct(replies, sends)}`);
  out.push(`- うち文面を載せているスカウト: ${int(withText)} 通（${res.templatesTotal} 文面のうち ${picked.length} 文面を下に掲載）`, '');
  if (res.occupations.length) {
    out.push('## 職種別の実績（受信者の最終経験職種・大）', '', '| 送り先の職種 | 送信 | 興味あり返信 | 返信率 | 職種の中央値 | 中央値との比較 |', '|---|---:|---:|---:|---:|---|');
    for (const o of res.occupations) {
      const v = benchVerdict(o.sends, o.replies, o);
      const bench = o.benchRate === null ? '–' : `${pct(o.benchRate)}${o.benchCompanies === null ? '' : `（${int(o.benchCompanies)} 社）`}`;
      const diff = v === null ? (o.benchRate === null ? '–' : `送信 ${SCOUT_TEXT_MIN_PAIR_SENDS} 通未満のため比較なし`) : `${v === 'below' ? '下回る' : '中央値以上'}（${(((o.replies / o.sends - o.benchRate!) * 100) >= 0 ? '+' : '−')}${Math.abs((o.replies / o.sends - o.benchRate!) * 100).toFixed(1)} pt）`;
      out.push(`| ${cell(o.occ)} | ${int(o.sends)} | ${int(o.replies)} | ${ratePct(o.replies, o.sends)} | ${bench} | ${diff} |`);
    }
    out.push('');
  }
  if (!picked.length) out.push('（載せる文面がありません）', '');
  picked.forEach((t, i) => out.push(...templateBlock(t, i + 1, occs)));
  return `${out.join('\n').trimEnd()}\n`;
}

/** ソースの題名（NotebookLM のソース一覧に出る。依頼文からもこの名前で指す） */
export function scoutTextDocTitle(res: ScoutTextResponse): string {
  return `スカウト文面の添削用データ｜${res.company.name}${res.company.industry ? `（${res.company.industry}）` : ''}`;
}

/** NotebookLM のチャットに貼る依頼文。count = ソースに載せた文面の数 */
export function buildScoutTextRequest(res: ScoutTextResponse, count: number): string {
  return [
    `ソース「${scoutTextDocTitle(res)}」に載っている文面 1〜${Math.max(1, count)} を、このノートブックのほかのソース（文面事例集と、返信率に影響しそうな要素のまとめ）に照らして添削してください。`,
    '',
    '- 文面ごとに、送り先の職種で返信率が高い企業の文面と比べて弱い点を 3 つまで挙げ、根拠にしたソースの文面事例を示してください。',
    '- 件名と本文の書き直し案を 1 つずつ出してください。仕事内容・条件・勤務地などの事実は元の文面にあるものだけを使い、書かれていないことは足さないでください。',
    '- 「送り先: 〇〇」の受信者の属性（職種・国籍・現住所・年齢・語学レベル）を踏まえ、その読み手に合う直し方にしてください。',
    '- 実績の数字はソースに書かれた値だけを使ってください。送信 30 通未満の返信率は参考程度に扱ってください。',
    '- [メールアドレス] [電話番号] [会員ID] 〇〇様 は伏せ字なので、そのまま残してください。',
  ].join('\n');
}
