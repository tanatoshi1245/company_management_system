// AI 機能のセッションが使う道具の共通部分（docs/AI機能.md「セッションで作る方式」・ai/session.md）。
// 依存なし（Node 18 以降の fetch だけ）。npm install をしなくても動く。
// 守ること:
//   - 送り先は、このアプリの Worker の /hook/ai/jobs/<id>/(context|result) だけ（ホストは下の許可リスト）。ほかの URL へは送らない
//   - 合言葉を、出力・ファイルに書かない

/** このアプリの Worker のホスト（本番・テスト環境）。workers.dev のサブドメインは環境で違うので、名前の形で確かめる */
const HOST_RE = /^company-management-system(-staging)?\.[a-z0-9-]+\.workers\.dev$/;
/** 手元での確認用（AI_HOOK_ALLOW_LOCAL=1 のときだけ、http://127.0.0.1 / localhost を許す） */
const LOCAL_RE = /^(127\.0\.0\.1|localhost)$/;

export const TOKEN_RE = /^[0-9a-f]{64}$/;

/** --key value の形の引数を読む（同じ key は後勝ち） */
export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

/**
 * hook の URL を確かめる。what = 'context' | 'result'。合わなければ例外。
 * 返り値は、確かめた URL（文字列）とジョブの ID
 */
export function checkHookUrl(raw, what, env = process.env) {
  let u;
  try {
    u = new URL(String(raw ?? ''));
  } catch {
    throw new Error('URL の形が違います');
  }
  const local = env.AI_HOOK_ALLOW_LOCAL === '1' && u.protocol === 'http:' && LOCAL_RE.test(u.hostname);
  if (!local && (u.protocol !== 'https:' || !HOST_RE.test(u.hostname))) throw new Error('このアプリの Worker の URL ではありません（送りません）');
  if (u.username || u.password || u.search || u.hash) throw new Error('URL に余計な部分があります（送りません）');
  const m = /^\/hook\/ai\/jobs\/([a-z0-9]{16,40})\/(context|result)$/.exec(u.pathname);
  if (!m || m[2] !== what) throw new Error(`${what} の URL ではありません（/hook/ai/jobs/<id>/${what}）`);
  return { url: u.toString(), jobId: m[1] };
}

export function checkToken(raw) {
  const t = String(raw ?? '').trim();
  if (!TOKEN_RE.test(t)) throw new Error('合言葉の形が違います（64 桁の hex）');
  return t;
}

/** 応答の本文を、合言葉らしい文字列を消して短くする（エラーの表示用） */
export const scrub = (s) => String(s ?? '').replace(/\b[0-9a-f]{64}\b/g, '[token]').slice(0, 4000);

export function die(message) {
  console.error(`[ai] ${message}`);
  process.exit(1);
}
