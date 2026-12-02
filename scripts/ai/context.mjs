#!/usr/bin/env node
// 依頼の内容を受け取る: node scripts/ai/context.mjs --url <context の URL> --token <合言葉> --out <保存先のファイル>
// Worker の GET /hook/ai/jobs/<id>/context を読み、JSON をファイルに書く（合言葉は書かない）。手順は ai/session.md
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { checkHookUrl, checkToken, die, parseArgs, scrub } from './lib.mjs';

const args = parseArgs(process.argv.slice(2));
if (!args.url || !args.token || !args.out) die('使い方: node scripts/ai/context.mjs --url <context の URL> --token <合言葉> --out <ファイル>');

let target;
let token;
try {
  target = checkHookUrl(args.url, 'context');
  token = checkToken(args.token);
} catch (e) {
  die(e.message);
}

const res = await fetch(target.url, { headers: { authorization: `Bearer ${token}`, accept: 'application/json' }, redirect: 'error' }).catch((e) => die(`接続できませんでした（${scrub(e.message)}）。ネットワークの設定で、このアプリのホストが許可されているかを確かめてください`));
const text = await res.text();
if (!res.ok) die(`受け取れませんでした（HTTP ${res.status}）: ${scrub(text)}`);
let body;
try {
  body = JSON.parse(text);
} catch {
  die('応答が JSON ではありません');
}
mkdirSync(dirname(String(args.out)), { recursive: true });
writeFileSync(String(args.out), `${JSON.stringify(body, null, 2)}\n`);
const a = body.analysis ?? {};
console.log(`[ai] context を保存しました: ${args.out}`);
console.log(`[ai] job ${body.jobId} / kind ${body.kind} / 目的 ${body.request?.purpose} / 言語 ${body.request?.lang} / 求人 ${body.job ? 'あり' : 'なし'} / 上位の文面 ${(a.templates ?? []).length} 件 / モデル ${(body.models ?? []).map((m) => m.id).join(',')}`);
