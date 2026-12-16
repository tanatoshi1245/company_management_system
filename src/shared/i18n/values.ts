import { getLang } from './lang';

/**
 * データの値（マートが返す日本語の値）→ 英語の表示名。日本語のときは何もしない。
 *
 * 対象は「取りうる値が決まっているもの」だけ: 企業種別・選考ステータス・語学レベル・年収帯・年代・都道府県・スカウト未利用の理由など。
 * 企業名・求人タイトル・業種・職種・補足のような自由な値は訳さずそのまま出す（辞書に無い値はそのまま返る）。
 * 値そのもの（フィルタのキー・API のパラメータ）は変えない。表示するところでだけ `trv()` を通す。
 */
const EN: Record<string, string> = {
  // 企業種別・アカウント種別
  直接: 'Direct',
  紹介: 'Agency',
  派遣: 'Staffing',
  不明: 'Unknown',
  全体: 'All',
  '紹介（派遣含む）': 'Agency',
  // 契約
  広告掲載型: 'Ad posting',
  採用成功報酬型: 'Success fee',
  '成果報酬（導入金あり）': 'Success fee (with setup fee)',
  '成果報酬（導入金なし）': 'Success fee (no setup fee)',
  社内: 'Internal',
  // 選考ステータス
  '1.未対応': '1. Not handled',
  '2.連絡予定': '2. To contact',
  '3.見送り予定': '3. To decline',
  '4.連絡済み': '4. Contacted',
  '5.不採用': '5. Rejected',
  '6.面接調整中': '6. Scheduling interview',
  '7.1stインタビュー': '7. 1st interview',
  '8.2ndインタビュー': '8. 2nd interview',
  '9.3rdインタビュー': '9. 3rd interview',
  '10.Finalインタビュー': '10. Final interview',
  '11.採用': '11. Hired',
  '12.辞退': '12. Withdrew',
  '(未設定)': '(Not set)',
  未設定: 'Not set',
  '(未入力)': '(Not entered)',
  // 語学レベル（会員の属性。先頭の番号つき）
  '6. ネイティヴ': '6. Native',
  '5. 流暢': '5. Fluent',
  '5. ビジネスレベル': '5. Business level',
  '4. ビジネス会話': '4. Business conversation',
  '4. 日常会話レベル': '4. Daily conversation',
  '3. 日常会話': '3. Daily conversation',
  '3. 初級': '3. Basic',
  '2. 最低限のコミュニケーション': '2. Minimal communication',
  '2. 挨拶程度': '2. Greetings only',
  '1. なし': '1. None',
  // 語学レベル（求人の条件）
  ネイティヴ: 'Native',
  流暢: 'Fluent',
  ビジネス会話: 'Business conversation',
  日常会話: 'Daily conversation',
  最低限のコミュニケーション: 'Minimal communication',
  なし: 'None',
  // 年収帯
  '〜400万円': 'Under ¥4M',
  '400〜600万円': '¥4M–6M',
  '600〜800万円': '¥6M–8M',
  '800〜1000万円': '¥8M–10M',
  '1000万円〜': '¥10M+',
  応相談: 'Negotiable',
  円以外: 'Non-JPY',
  '300万円以下': '¥3M or less',
  '301万円〜500万円': '¥3.01M–5M',
  '501万円〜800万円': '¥5.01M–8M',
  '801万円以上': '¥8.01M+',
  // 年代・居住地
  '24歳以下': '24 or under',
  '55歳以上': '55 or over',
  日本以外: 'Outside Japan',
  '日本（都道府県不明）': 'Japan (prefecture unknown)',
  日本: 'Japan',
  // その他
  ターゲット: 'Target',
  ターゲット外: 'Non-target',
  企業への直接応募: 'Direct application to the company',
  // スカウト未利用の理由
  '8. どうしても連絡つかず不明': "8. Unknown (couldn't reach the company)",
  '7. その他の理由': '7. Other reasons',
  '6. 既に採用でき、案件クローズ': '6. Position filled and closed',
  '5. 応募で十分間に合うのでスカウト不要': '5. Applications are enough; no need for scouts',
  '4. サイトの機能が分かりづらく使い勝手が悪い等、技術的な問題で未利用': '4. Technical issues (site hard to use, etc.)',
  '3. 前月以前スカウト利用中で、今月送れる対象がいない': '3. Scouted in earlier months; no one left to send to this month',
  '2. そもそもスカウト対象が1人もいなく、1通も送れない': '2. No scout targets at all; cannot send any',
  '1. 企業担当者の作業時間取れず未利用': '1. Company contact has no time',
};

const PREFECTURES: Record<string, string> = {
  北海道: 'Hokkaido', 青森県: 'Aomori', 岩手県: 'Iwate', 宮城県: 'Miyagi', 秋田県: 'Akita', 山形県: 'Yamagata', 福島県: 'Fukushima', 茨城県: 'Ibaraki', 栃木県: 'Tochigi', 群馬県: 'Gunma',
  埼玉県: 'Saitama', 千葉県: 'Chiba', 東京都: 'Tokyo', 神奈川県: 'Kanagawa', 新潟県: 'Niigata', 富山県: 'Toyama', 石川県: 'Ishikawa', 福井県: 'Fukui', 山梨県: 'Yamanashi', 長野県: 'Nagano',
  岐阜県: 'Gifu', 静岡県: 'Shizuoka', 愛知県: 'Aichi', 三重県: 'Mie', 滋賀県: 'Shiga', 京都府: 'Kyoto', 大阪府: 'Osaka', 兵庫県: 'Hyogo', 奈良県: 'Nara', 和歌山県: 'Wakayama',
  鳥取県: 'Tottori', 島根県: 'Shimane', 岡山県: 'Okayama', 広島県: 'Hiroshima', 山口県: 'Yamaguchi', 徳島県: 'Tokushima', 香川県: 'Kagawa', 愛媛県: 'Ehime', 高知県: 'Kochi', 福岡県: 'Fukuoka',
  佐賀県: 'Saga', 長崎県: 'Nagasaki', 熊本県: 'Kumamoto', 大分県: 'Oita', 宮崎県: 'Miyazaki', 鹿児島県: 'Kagoshima', 沖縄県: 'Okinawa',
};

/** データの値を、指定した言語の表示名にする（日本語ならそのまま。辞書に無い値もそのまま）。スライドのように、画面の言語と別の言語で出すときに使う */
export function trvIn(value: string, lang: 'ja' | 'en'): string {
  if (lang !== 'en') return value;
  const hit = EN[value] ?? PREFECTURES[value];
  if (hit !== undefined) return hit;
  // 年代「25-34歳」→ "25-34"
  const age = /^(\d+)-(\d+)歳$/.exec(value);
  if (age) return `${age[1]}–${age[2]}`;
  return value;
}

/** データの値を今の言語の表示名にする（日本語ならそのまま。辞書に無い値もそのまま） */
export function trv(value: string): string;
export function trv(value: string | null | undefined): string | null;
export function trv(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  return trvIn(value, getLang() === 'en' ? 'en' : 'ja');
}
