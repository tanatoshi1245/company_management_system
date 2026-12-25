import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

/**
 * スカウトの件名・本文のマスキング（bq/scout_text/mask_text.js = BigQuery の JavaScript UDF の本体）。
 * マートに入る前に個人情報を伏せる唯一の箇所なので、スケジュールドスクリプトに入っている本体と一致することと、伏せ方を確かめる
 */
const js = readFileSync(join(process.cwd(), 'bq/scout_text/mask_text.js'), 'utf8');
const sql = readFileSync(join(process.cwd(), 'bq/scout_text/scheduled_query.sql'), 'utf8');
// リポジトリのファイル（利用者の入力ではない）を、BigQuery と同じく単体の JavaScript として読み込む
const maskText = runInNewContext(`${js}\nmaskText;`) as (b: string | null) => string | null;

describe('bq/scout_text: mask_text', () => {
  it('スケジュールドスクリプトの UDF の本体は mask_text.js と同じ（コメント行を除く）', () => {
    const begin = sql.indexOf('LANGUAGE js AS r"""\n');
    const end = sql.indexOf('\nreturn maskText(b);\n""";');
    expect(begin).toBeGreaterThan(0);
    expect(end).toBeGreaterThan(begin);
    const inSql = sql.slice(begin + 'LANGUAGE js AS r"""\n'.length, end);
    const body = js
      .split('\n')
      .filter((l) => !l.startsWith('//'))
      .join('\n')
      .trim();
    expect(inSql).toBe(body);
    // r"""…""" の中に入れるので、本体に " は使わない
    expect(body).not.toContain('"');
    // BigQuery の JavaScript は \p{…} の文字種指定が使えない
    expect(body).not.toMatch(/\\p\{/);
  });

  it('メールアドレス・電話番号・会員 ID を伏せる', () => {
    expect(maskText('ご連絡は saiyo.tanto@example.co.jp まで')).toBe('ご連絡は [メールアドレス] まで');
    expect(maskText('連絡先foo+bar@sub-domain.example.com。')).toBe('[メールアドレス]。');
    expect(maskText('TEL：03-1234-5678 / 090 1234 5678')).toBe('TEL：[電話番号] / [電話番号]');
    expect(maskText('ＴＥＬ ０３－１２３４－５６７８')).toBe('ＴＥＬ [電話番号]');
    expect(maskText('+81 90-1234-5678')).toBe('[電話番号]');
    expect(maskText('123456様\nはじめまして')).toBe('[会員ID]様\nはじめまして');
    expect(maskText('Dear Candidate #1234567,')).toBe('Dear Candidate [会員ID],');
    expect(maskText('ID：123456 の方へ')).toBe('ID： [会員ID] の方へ');
    // 金額・年・郵便番号のような数字は残す
    expect(maskText('年収 5,000,000 円 / 2026 年 / 100-0001')).toBe('年収 5,000,000 円 / 2026 年 / 100-0001');
  });

  it('冒頭 2 行の宛名（氏名）を伏せ、本文中の同じ氏名も置き換える', () => {
    expect(maskText('山田 太郎様\n\n山田 太郎様のご経歴を拝見しました。')).toBe('〇〇様\n\n〇〇様のご経歴を拝見しました。');
    expect(maskText('田中さん\nはじめまして')).toBe('〇〇さん\nはじめまして');
    expect(maskText('Dear Taro Yamada,\nI saw your profile, Taro Yamada.')).toBe('Dear Candidate,\nI saw your profile, Candidate.');
    expect(maskText('Hi Maria-san,\nHello')).toBe('Hi Candidate-san,\nHello');
    // 英字の氏名は 4 語まで（ミドルネームのある氏名。2026-12-25。それまでは 2 語までで、3 語の氏名が残っていた）
    expect(maskText('Taro Jiro Yamada様\n\nTaro Jiro Yamada様のご経歴を拝見しました。')).toBe('〇〇様\n\n〇〇様のご経歴を拝見しました。');
    expect(maskText('Maria Luisa De Santos 様\nはじめまして')).toBe('〇〇様\nはじめまして');
    expect(maskText('Christopher Alexander-Montgomery さん\nはじめまして')).toBe('〇〇さん\nはじめまして');
    // 英語のあいさつで始まる行（Hi Candidate-san, など）は、英語の宛名の規則に任せる（あいさつごと伏せない）
    expect(maskText('Hi Candidate-san,\nbody')).toBe('Hi Candidate-san,\nbody');
    expect(maskText('Hello Candidate-san\nbody')).toBe('Hello Candidate-san\nbody');
    expect(maskText('Dear Taro Yamada-san,\nbody')).toBe('Dear Candidate-san,\nbody');
    // 5 語以上・英字でない 3 語以上は、氏名の形ではないので触らない
    expect(maskText('One Two Three Four Five様\n本文')).toBe('One Two Three Four Five様\n本文');
    expect(maskText('海外 営業 経験者 様\n本文')).toBe('海外 営業 経験者 様\n本文');
    // 3 行目以降の「〜様」は宛名として扱わない
    expect(maskText('はじめまして。\n採用担当です。\n佐藤様')).toBe('はじめまして。\n採用担当です。\n佐藤様');
  });

  it('氏名でない宛名（候補者様・Dear Candidate など）はそのまま', () => {
    for (const s of ['候補者様\n本文', '会員の皆様\n本文', 'Dear Candidate,\nbody', 'Hi there,\nbody', 'Hello everyone!\nbody', 'Dear Sir / Madam,\nbody']) expect(maskText(s)).toBe(s);
  });

  it('改行をそろえ、前後の空白を落とす。空・NULL はそのまま', () => {
    expect(maskText('  a\r\nb\rc  \n')).toBe('a\nb\nc');
    expect(maskText('')).toBe('');
    expect(maskText(null)).toBeNull();
  });
});
