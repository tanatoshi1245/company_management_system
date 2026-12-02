#!/usr/bin/env node
// 結果を返す: node scripts/ai/submit.mjs --url <result の URL> --token <合言葉> --file <結果の JSON>
// 失敗を返す: node scripts/ai/submit.mjs --url <result の URL> --token <合言葉> --fail "<理由（短く。社名・個人名を書かない）>"
// Worker の POST /hook/ai/jobs/<id>/result へ送る。形が違うとき（HTTP 400）は、どこが違うかが出るので、直して送り直す。手順は ai/session.md
import { readFileSync } from 'node:fs';
import { checkHookUrl, checkToken, die, parseArgs, scrub } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (!args.url || !args.token || (!args.file && !args.fail)) die('使い方: node scripts/ai/submit.mjs --url <result の URL> --token <合言葉> (--file <結果の JSON> | --fail "<理由>")');

let target;
let token;
try {
  target = checkHookUrl(args.url, 'result');
  token = checkToken(args.token);
} catch (e) {
  die(e.message);
}

let payload;
if (args.fail) {
  payload = { ok: false, error: String(args.fail).slice(0, 500) };
} else {
  try {
    payload = JSON.parse(readFileSync(String(args.file), 'utf8'));
  } catch (e) {
    die(`結果のファイルを読めません（${e.message}）`);
  }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.drafts) || !payload.insight) die('結果の形が違います（insight と drafts が必要。ai/scout/guide.md）');
}

const res = await fetch(target.url, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify(payload), redirect: 'error' }).catch((e) => die(`接続できませんでした（${scrub(e.message)}）`));
const text = await res.text();
if (res.ok) {
  console.log(`[ai] 送りました（HTTP ${res.status}）: ${scrub(text)}`);
  process.exit(0);
}
console.error(`[ai] 受け取られませんでした（HTTP ${res.status}）: ${scrub(text)}`);
if (res.status === 400) console.error('[ai] details の箇所を直して、同じコマンドで送り直してください（合言葉はまだ使えます）');
if (res.status === 401) console.error('[ai] 合言葉が違う・期限切れ・すでに受け取り済みです。送り直しても通りません');
process.exit(1);
