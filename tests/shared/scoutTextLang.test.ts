import { describe, expect, it } from 'vitest';
import { LANG_EN_LINE_MIN_WORDS, LANG_EN_MIN_SHARE, LANG_JA_CHAR_WEIGHT, LANG_JA_MAX_SHARE, LANG_JA_MIN_VS_LATIN, LANG_NON_EN_MAX_EN_SHARE, LANG_NON_EN_MIN_LATIN, LANG_OTHER_MIN_HAN, LANG_SUBJECT_TIE_BAND, SCOUT_LANG_JA, detectScoutLang, scoutLangStats } from '../../src/shared/scoutTextLang';

/** 文面はすべて、このテストのために作ったもの（実際の企業の文面は使わない） */
const JA_BODY = ['〇〇様', '', 'はじめまして。サンプル株式会社の採用担当です。', 'ご経歴を拝見し、ぜひ一度お話ししたくご連絡しました。', '', '■ 募集職種', '・仕事内容: 既存のお客様への提案と、新しいお客様の開拓をお任せします。', '・勤務地: 東京都（週 2 日は在宅勤務ができます）', '', 'ご興味があれば「興味あり」でご返信ください。'].join('\n');
const EN_BODY = ['Dear Candidate,', '', 'I am Robin, and I recruit for the fictional Sample Kite Works.', 'We need a kite planner who can map the wind for our small crew.', '', 'Role Sketch', 'Title: Kite Planner', 'Base: Harbor loft (two quiet days at home are fine)', '', 'Should the wind suit you, a short note back is welcome.', '', 'Kind regards,', 'Robin'].join('\n');

/** 英語の文の行（英字がちょうど n 文字。n は偶数）: "we" + "ab" の並び */
const enLine = (n: number): string => ['we', ...Array.from({ length: (n - 2) / 2 }, () => 'ab')].join(' ');
/** 日本語の文の行（かながちょうど n 文字） */
const jaLine = (n: number): string => 'あ'.repeat(n);

describe('スカウト文面の言語の判定（detectScoutLang）', () => {
  it('決めた値: 英語の文の行 = 4 語以上、日本語 1 文字 = 英字 2 文字ぶん、英語の割合 0.8 以上 = 英語・0.2 以下 = 日本語', () => {
    expect(LANG_EN_LINE_MIN_WORDS).toBe(4);
    expect(LANG_JA_CHAR_WEIGHT).toBe(2);
    expect(LANG_EN_MIN_SHARE).toBe(0.8);
    expect(LANG_JA_MAX_SHARE).toBe(0.2);
    expect(LANG_OTHER_MIN_HAN).toBe(20);
    expect(LANG_JA_MIN_VS_LATIN).toBe(0.2);
    expect(LANG_NON_EN_MIN_LATIN).toBe(100);
    expect(LANG_NON_EN_MAX_EN_SHARE).toBe(0.2);
    expect(LANG_SUBJECT_TIE_BAND).toBe(0.05);
  });

  it('日本語の文面は日本語、英語の文面は英語、両方が文として書かれていれば併記', () => {
    expect(detectScoutLang('【面接確約】経験を活かしませんか？', JA_BODY)).toBe('ja');
    expect(detectScoutLang('We are hiring: Sales Manager (Tokyo)', EN_BODY)).toBe('en');
    expect(detectScoutLang('Sales Manager / 営業マネージャー募集', `${EN_BODY}\n\n---\n\n${JA_BODY}`)).toBe('mixed');
    expect(detectScoutLang(null, `${JA_BODY}\n\n${EN_BODY}`)).toBe('mixed');
  });

  it('日本語の文面に URL・社名・職種名・技術用語の英字が入っていても日本語（文字の割合では決めない）', () => {
    const body = [JA_BODY, '', '▼ 詳細はこちら', '企業情報: https://www.example.com/company/introduction/12345?ref=kite-letter&via=test-note', '求人: https://www.example.com/openings/kite/7654321', '', '【必須スキル】', 'Kitelang / Windbase / Stringkit / Loftdeck / Reelstack', 'Windbase Loft Cloud Reel Engagement', '', 'Sample Kite Holdings. Wind Cartography Desk', 'Tokyo Midtown Tower 10F, 9-7-1 Akasaka, Minato-ku, Tokyo'].join('\n');
    const s = scoutLangStats('【Sales Manager】外資系 SaaS 企業の求人のご案内', body);
    expect(s.lang).toBe('ja');
    // URL・単語の並び・署名（氏名・住所）は英語の文として数えない
    expect(s.enProse).toBe(0);
  });

  it('英語の文面に、署名の社名・部署・住所（漢字・カタカナ）や伏せ字が入っていても英語', () => {
    const body = [EN_BODY, '', '株式会社サンプル Sample Inc.', '採用部　ロビン (Robin)', '〒100-0001　東京都千代田区千代田 1-1 サンプルビル', 'E-mail : [メールアドレス]', 'Tel : [電話番号]'].join('\n');
    const s = scoutLangStats('Kite crew wanted: Kite Planner', body);
    expect(s.lang).toBe('en');
    // ひらがなの無い行（社名・住所）は日本語の文として数えない
    expect(s.jaProse).toBe(0);
    expect(s.enShare).toBe(1);
  });

  it('片方が少しだけなら、多いほうの言語にする（英語の文面に日本語が 1 行 / 日本語の文面に英語が 1 行）', () => {
    expect(detectScoutLang('Sales Manager', `${EN_BODY}\n日本語でのご返信も可能です。`)).toBe('en');
    expect(detectScoutLang('営業マネージャー募集', `Hello!\nI am Robin from Sample Kite Works.\n${JA_BODY}\n${JA_BODY}`)).toBe('ja');
    // 件名だけ英語・本文は日本語 → 日本語
    expect(detectScoutLang('A windy kite role is open for you at Sample Kite Works.', `${JA_BODY}\n${JA_BODY}`)).toBe('ja');
  });

  it('境目: 英語の割合 = 英語の文の英字 ÷（英字 + 日本語の文字 × 2）。0.8 ちょうどは英語、0.2 ちょうどは日本語、その間は併記', () => {
    // 80 ÷（80 + 10 × 2）= 0.8
    expect(scoutLangStats(null, `${enLine(80)}\n${jaLine(10)}`)).toEqual({ lang: 'en', enProse: 80, jaProse: 10, enShare: 0.8 });
    // 80 ÷（80 + 11 × 2）= 0.784
    expect(detectScoutLang(null, `${enLine(80)}\n${jaLine(11)}`)).toBe('mixed');
    // 20 ÷（20 + 40 × 2）= 0.2
    expect(scoutLangStats(null, `${enLine(20)}\n${jaLine(40)}`)).toEqual({ lang: 'ja', enProse: 20, jaProse: 40, enShare: 0.2 });
    // 20 ÷（20 + 39 × 2）= 0.204
    expect(detectScoutLang(null, `${enLine(20)}\n${jaLine(39)}`)).toBe('mixed');
  });

  it('英語の文として数える行: 英単語 4 語以上 + 文を作る語（the / we / you など）を含む行だけ', () => {
    // 3 語は数えない
    expect(scoutLangStats(null, 'We are hiring').enProse).toBe(0);
    expect(scoutLangStats(null, 'We are hiring now').enProse).toBe(14);
    // 文を作る語が無い（氏名・役職・住所・用語の並び）は数えない
    expect(scoutLangStats(null, 'Robin Vale - Chief Kite Wind Cartographer').enProse).toBe(0);
    expect(scoutLangStats(null, 'Python AWS TypeScript React Docker').enProse).toBe(0);
    // ひらがなを含む行は日本語の行（英単語が多くても英語の文には数えない）
    expect(scoutLangStats(null, 'We are hiring now です')).toMatchObject({ enProse: 0, jaProse: 2 });
  });

  it('全角の英字は半角と同じに数え、メールアドレス・URL・伏せ字は数えない', () => {
    expect(scoutLangStats(null, 'Ｗｅ ａｒｅ ｈｉｒｉｎｇ ｎｏｗ').enProse).toBe(14);
    expect(scoutLangStats(null, 'please send your resume to recruit@example.com or visit https://example.com/jobs/apply-now-for-this-position').enProse).toBe('pleasesendyourresumetoorvisit'.length);
    expect(scoutLangStats(null, 'ご連絡は [メールアドレス] または [電話番号] まで').jaProse).toBe('ご連絡はまたはまで'.length);
  });

  it('文になっていない短い文面は、文字の多いほう。日本語でも英語でもなければ その他', () => {
    expect(scoutLangStats(null, 'test')).toEqual({ lang: 'en', enProse: 0, jaProse: 0, enShare: null });
    expect(detectScoutLang(null, 'テスト')).toBe('ja');
    expect(detectScoutLang('営業募集', 'テスト Sample')).toBe('ja');
    expect(detectScoutLang(null, '.')).toBe('other');
    expect(detectScoutLang('', '12345 !!')).toBe('other');
  });

  it('ひらがなが無く漢字が 20 文字以上で英字より多い文面（中国語）・ハングルの文面は その他', () => {
    expect(detectScoutLang('招聘', '您好！我是招聘负责人。我们正在招聘销售经理，欢迎您与我们联系。\nSample Inc.')).toBe('other');
    // 社名のカタカナが入っていても、ひらがなが無ければ日本語にしない
    expect(detectScoutLang('招聘', '您好：我是株式会社サンプル的招聘负责人。我们正在招聘销售经理。')).toBe('other');
    expect(detectScoutLang(null, '안녕하세요. 채용 담당자입니다. 영업 매니저를 모집하고 있습니다.')).toBe('other');
  });

  // ここから下は 2026-12-25 に足した（テスト用の表の全文面で見つかった取り違えの型。**文は、型（文字の種類・量）だけを合わせて、このテストのために書いたもの**。実際の文面の文を写さない。写っていないことは、表の件名・本文との 20 字以上の一致を機械で調べて確かめた）
  const ZH_BODY = '您好！\n\n我是样本风筝工坊的招聘员。\n\n我们想找一位懂得看风向的风筝设计师，在海边的小工坊一起做试飞记录。\n\n若您愿意聊聊，请回一封短信。';
  const TH_BODY = 'สวัสดีครับ\nโรงงานว่าว Sample Kite Works ครับ\nเรากำลังหาช่างออกแบบว่าวที่อ่านทิศทางลมได้ (Kite Planner)\nถ้าสนใจ ส่งข้อความสั้น ๆ กลับมาได้ครับ';
  const SW_BODY = 'Hujambo!\n\nMimi ni Sampuli wa karakana ya tiara SAMPLE KITE WORKS.\n\nTunahitaji fundi wa tiara anayejua kusoma upepo karibu na bandari.\n\nUkipenda, tuma ujumbe mfupi kwa kubofya kitufe cha jibu (返信してください) nasi tutakuandikia.\n\nShukrani kwa kusoma barua hii!';

  it('本文で決める: 本文が中国語なら、件名が日本語でも その他（件名のひらがなで日本語にしない）', () => {
    expect(detectScoutLang('スカウトのご連絡（株式会社サンプル）', ZH_BODY)).toBe('other');
    expect(detectScoutLang('【特別オファー】ぜひご応募ください', ZH_BODY)).toBe('other');
    expect(detectScoutLang(null, ZH_BODY)).toBe('other');
    expect(detectScoutLang('招聘销售经理', ZH_BODY)).toBe('other');
  });

  it('本文で決める: 件名が英語（Re: など）でも、本文が日本語なら日本語。件名が日本語でも、本文が英語なら英語', () => {
    const shortJa = 'お世話になっております。\n先日ご案内した求人について、改めてご連絡いたしました。\nご興味があれば、ご返信をお待ちしております。';
    expect(scoutLangStats('Re: The kite crew thanks you for the note about wind maps', shortJa)).toMatchObject({ lang: 'ja', enProse: 0 });
    expect(detectScoutLang('Re: We hope you can tell us more about the wind maps', shortJa)).toBe('ja');
    expect(detectScoutLang('【面接確約】あなたのご経験を活かしませんか？ぜひお話ししたいです', EN_BODY)).toBe('en');
  });

  it('件名を使うのは、本文に数えられる文字が無いときだけ', () => {
    expect(detectScoutLang('ご経歴を拝見してご連絡しました', '----\n12345')).toBe('ja');
    expect(detectScoutLang('We map the wind with you', '***')).toBe('en');
    expect(detectScoutLang('ご経歴を拝見してご連絡しました', 'test')).toBe('en');
    expect(detectScoutLang(null, '----')).toBe('other');
  });

  it('かな・漢字・英字以外の文字（タイ文字・アラビア文字・キリル文字・デーヴァナーガリー）が多い本文は その他。英字の社名・職種名が入っていても英語にしない', () => {
    expect(detectScoutLang('【รับสมัคร】', TH_BODY)).toBe('other');
    expect(detectScoutLang('We are hiring', TH_BODY)).toBe('other');
    expect(detectScoutLang(null, 'مرحبا، نحن شركة Sample Inc. ونبحث عن مدير مبيعات للعمل في طوكيو.')).toBe('other');
    expect(detectScoutLang(null, 'Здравствуйте! Мы компания Sample Inc. и ищем менеджера по продажам в Токио.')).toBe('other');
    expect(detectScoutLang(null, 'नमस्ते, हम Sample Inc. हैं और टोक्यो में बिक्री प्रबंधक की तलाश कर रहे हैं।')).toBe('other');
    // 日本語の文面の長音記号（ー）・記号は、ほかの文字として数えない
    expect(detectScoutLang(null, 'カスタマーサポートのリーダーを募集しています。サーバーのエンジニアも歓迎です。')).toBe('ja');
    // 英語の文面に、ほかの文字が少しだけ（氏名の現地の表記など）なら英語のまま
    expect(detectScoutLang(null, `${EN_BODY}\nสวัสดี`)).toBe('en');
  });

  it('英字で書く英語以外の言語（英語の文がほとんど無い）は その他。日本語が括弧の中に 1 か所あるだけでは日本語にしない', () => {
    const s = scoutLangStats('Kazi ya Tiara Bandarini!', SW_BODY);
    expect(s).toMatchObject({ lang: 'other', enProse: 0 });
    // 日本語の文の量（1 行ぶん）はあるが、英字に比べてごく少ない
    expect(s.jaProse).toBeGreaterThan(0);
    expect(detectScoutLang(null, SW_BODY.replace(' (返信してください)', ''))).toBe('other');
    // 英字が 100 文字未満の短い文面は、英語のまま（社名・テスト送信など。決め手が無い）
    expect(detectScoutLang(null, 'Hujambo! Mimi ni Sampuli.')).toBe('en');
    // 英語の文面は、箇条書きが多くても その他 にならない
    const listy = ['Title: Kite Planner', 'Base: Harbor loft', 'Pay: 5M - 7M JPY', 'Language: plain English', 'Skills: wind maps / string knots / test flights', 'We need a kite planner who can map the wind for our small crew.', 'Should the wind suit you, a short note back is welcome.'].join('\n');
    expect(detectScoutLang(null, listy)).toBe('en');
  });

  it('日本語の文面に英語が少しだけ → 日本語。英字の文面に日本語が 1 行しっかりあれば、日本語の文として数える（境目 = 日本語の文字 × 2 が英字の 20%）', () => {
    // 英字 100 文字 + 日本語 10 文字（× 2 = 20 = 20%）→ 日本語の文として数える → 併記か日本語かは割合で決まる
    expect(scoutLangStats(null, `${enLine(100)}\n${jaLine(10)}`)).toMatchObject({ lang: 'en', jaProse: 10 });
    // 英字 110 文字 + 日本語 10 文字（20 < 22）→ 日本語の文は無いものとして扱う
    expect(scoutLangStats(null, `${enLine(110)}\n${jaLine(10)}`)).toMatchObject({ lang: 'en', enShare: 1 });
  });

  it('本文の英語の割合が境目の近く（±0.05）のときだけ、件名も足して数え直す（併記の文面で、英語の側が箇条書きばかりのとき）', () => {
    // 本文だけ: 40 ÷（40 + 90 × 2）= 0.18 → 日本語の側。境目 0.2 から 0.05 以内
    const body = `${jaLine(90)}\n${enLine(40)}`;
    expect(scoutLangStats(null, body)).toMatchObject({ lang: 'ja', enProse: 40 });
    expect(detectScoutLang('ご経歴を拝見してご連絡しました', body)).toBe('ja');
    // 件名に英語の文があれば、足して 0.2 を超える → 併記
    expect(detectScoutLang(`【特別オファー】 / ${enLine(30)}`, body)).toBe('mixed');
    // 境目から離れている本文は、件名が英語でも変わらない: 20 ÷（20 + 90 × 2）= 0.10
    expect(detectScoutLang(enLine(60), `${jaLine(90)}\n${enLine(20)}`)).toBe('ja');
  });

  it('NotebookLM に貼る文面に書く言語の名前', () => {
    expect(SCOUT_LANG_JA).toEqual({ ja: '日本語', en: '英語', mixed: '日本語と英語の併記', other: 'その他（日本語・英語以外）' });
  });
});
