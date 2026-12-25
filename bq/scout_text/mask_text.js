// スカウトの件名・本文のマスキング（BigQuery の JavaScript UDF の本体。scheduled_query.sql の mask_text にそのまま入っている）。
//   メールアドレス → [メールアドレス]、電話番号 → [電話番号]、会員 ID → [会員ID]、冒頭 2 行の宛名（氏名）→ 〇〇 / Candidate（本文中の同じ氏名も置き換える）
//   元 = claude_analysis の 20261223_直接採用_職種別返信率中央値以上企業_新規スカウト/scripts/mask.py（NotebookLM のソースと同じ規則。違いは 1 点: 全角の 0 で始まる電話番号も伏せる）
//   変更したら scheduled_query.sql の同じ箇所も合わせる（tests/repo/scout-text-mask.test.ts が一致を検証する）
function maskText(b) {
  if (b === null || b === undefined || b === '') return b;
  var GEN_EN = /^(candidates?|again|everyone|there.*|dear candidate|sir|madam|sir\s*\/\s*madam|applicants?|all|team|job\s*seekers?|daijob(\.com)?\s*(user|member)s?|mr\.?\s*\/\s*ms\.?.*|future colleague|talent|professional|friend|dear|candidate\s*\/.*|.*\[会員ID\].*)[!.]?$/i;
  var GEN_JA = /(登録者|求職者|候補者|貴方|あなた|会員|皆|各位|ユーザー|Daijob|〇〇|○○|◯◯|\[会員ID\]|貴殿|担当者|お客|患者)/;
  b = b.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  // BigQuery の JavaScript は Unicode の文字種指定（p{L} など）が使えないので、文字の範囲で書く（W = 語を作る文字。D = 数字。半角と全角）
  var W = '0-9A-Za-z_\\u00AA\\u00B5\\u00BA\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u02FF\\u0370-\\u03FF\\u0400-\\u052F\\u0E01-\\u0E30\\u0E40-\\u0E46\\u1100-\\u11FF\\u3005-\\u3007\\u3041-\\u3096\\u309D-\\u309F\\u30A1-\\u30FA\\u30FC-\\u30FF\\u3400-\\u4DBF\\u4E00-\\u9FFF\\uAC00-\\uD7A3\\uF900-\\uFAFF\\uFF10-\\uFF19\\uFF21-\\uFF3A\\uFF41-\\uFF5A\\uFF66-\\uFF9F';
  var D = '0-9\\uFF10-\\uFF19';
  b = b.replace(new RegExp('[' + W + '.+-]+@[' + W + '-]+(\\.[' + W + '-]+)+', 'g'), '[メールアドレス]');
  b = b.replace(new RegExp('(?<![' + D + ',.])(\\+81[-\\s]?[' + D + ']{1,4}|[0\\uFF10][' + D + ']{1,4})[-‐－ー−(（\\s][' + D + ']{1,4}[-‐－ー−)）\\s][' + D + ']{3,4}(?![' + D + '])', 'g'), '[電話番号]');
  b = b.replace(new RegExp('(?<![' + D + '])[' + D + ']{6}(?![' + D + '])(?=\\s?(様|さま|さん|-san))', 'g'), '[会員ID]');
  b = b.replace(new RegExp('(candidate|applicant|ID[:：]?)\\s?#?[' + D + ']{5,7}(?![' + D + '])', 'gi'), function (m, g1) { return g1 + ' [会員ID]'; });
  var lines = b.split('\n');
  var first = lines;
  var seen = 0;
  for (var i = 0; i < first.length; i++) {
    var ln = first[i];
    if (ln.trim() === '') continue;
    seen += 1;
    if (seen > 2) break;
    var m = ln.match(/^(\s*(?:dear|hello|hi|hey)\s+)([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'. ]{1,40}?)((?:-san)?\s*[,:!]?\s*)$/i);
    if (m && !GEN_EN.test(m[2].trim()) && m[2].trim().split(/\s+/).length <= 4) {
      var en = m[2].trim();
      lines[i] = m[1] + 'Candidate' + m[3];
      if (Array.from(en).length >= 3) lines = lines.map(function (l) { return l.split(en).join('Candidate'); });
      continue;
    }
    // 宛名の形: 2 語まで（姓 名）。英字の氏名は 4 語まで・1 語 20 字まで（ミドルネームのある氏名・長い姓。2026-12-25 に追加）
    m = ln.match(/^(\s*)([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'.]{0,19}(?:[ 　][A-Za-zÀ-ÿ][A-Za-zÀ-ÿ\-'.]{0,19}){1,3}|[^\s、。,.！!]{1,12}(?:[ 　][^\s、。,.！!]{1,8})?)\s?(様|さま|さん|-san)([、,。\s]*)$/u);
    if (m && !GEN_JA.test(m[2]) && !/^(?:dear|hello|hi|hey)\s/i.test(m[2])) {
      var ja = m[2].trim();
      lines[i] = m[1] + '〇〇' + m[3] + m[4];
      if (Array.from(ja).length >= 2) lines = lines.map(function (l) { return l.split(ja).join('〇〇'); });
    }
  }
  return lines.join('\n').trim();
}
