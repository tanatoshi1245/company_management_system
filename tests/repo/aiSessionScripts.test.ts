import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
// @ts-expect-error 依存なしの .mjs（型定義なし）
import { checkHookUrl, checkToken, parseArgs, scrub } from '../../scripts/ai/lib.mjs';

/** セッションが使う道具（scripts/ai/*.mjs）と、手順書（ai/）・許可の設定（.claude/settings.json）の対応 */
const root = process.cwd();
const TOKEN = 'a'.repeat(64);
const JOB = 'abcdefghij0123456789';

const run = (script: string, args: string[], env: Record<string, string> = {}) =>
  new Promise<{ code: number; out: string; err: string }>((resolve) => {
    execFile(process.execPath, [join(root, 'scripts/ai', script), ...args], { env: { ...process.env, ...env } }, (e, out, err) => resolve({ code: e ? ((e as { code?: number }).code ?? 1) : 0, out, err }));
  });

describe('AI 機能のセッションの道具（scripts/ai）', () => {
  it('送り先は、このアプリの Worker の /hook/ai/jobs/<id>/(context|result) だけ', () => {
    const ok = (u: string, what: string) => checkHookUrl(u, what, {});
    expect(ok(`https://company-management-system-staging.example-1a2.workers.dev/hook/ai/jobs/${JOB}/context`, 'context').jobId).toBe(JOB);
    expect(ok(`https://company-management-system.example-1a2.workers.dev/hook/ai/jobs/${JOB}/result`, 'result').jobId).toBe(JOB);
    for (const u of [
      `https://evil.example.com/hook/ai/jobs/${JOB}/context`,
      `https://company-management-system.example.workers.dev.evil.com/hook/ai/jobs/${JOB}/context`,
      `https://evil-company-management-system.example.workers.dev/hook/ai/jobs/${JOB}/context`,
      `http://company-management-system.example.workers.dev/hook/ai/jobs/${JOB}/context`,
      `https://company-management-system.example.workers.dev/hook/ai/jobs/${JOB}/context?x=1`,
      `https://user:pw@company-management-system.example.workers.dev/hook/ai/jobs/${JOB}/context`,
      `https://company-management-system.example.workers.dev/api/board`,
      `https://company-management-system.example.workers.dev/hook/ai/jobs/../../api/me/context`,
      `http://127.0.0.1:8788/hook/ai/jobs/${JOB}/context`,
      'not a url',
    ])
      expect(() => ok(u, 'context'), u).toThrow();
    // context の URL を result として使えない（逆も）
    expect(() => ok(`https://company-management-system.example.workers.dev/hook/ai/jobs/${JOB}/result`, 'context')).toThrow();
    // 手元での確認だけ、明示したときに 127.0.0.1 を許す
    expect(checkHookUrl(`http://127.0.0.1:8788/hook/ai/jobs/${JOB}/context`, 'context', { AI_HOOK_ALLOW_LOCAL: '1' }).jobId).toBe(JOB);
    expect(() => checkHookUrl(`http://example.com/hook/ai/jobs/${JOB}/context`, 'context', { AI_HOOK_ALLOW_LOCAL: '1' })).toThrow();
  });

  it('合言葉の形・引数・表示の後始末', () => {
    expect(checkToken(` ${TOKEN} `)).toBe(TOKEN);
    for (const t of ['', 'abc', 'g'.repeat(64), 'a'.repeat(63)]) expect(() => checkToken(t)).toThrow();
    expect(parseArgs(['--url', 'u', '--token', 't', '--flag', '--out', 'o'])).toEqual({ url: 'u', token: 't', flag: true, out: 'o' });
    expect(scrub(`x ${TOKEN} y`)).toBe('x [token] y');
  });

  describe('Worker の代わりの小さなサーバーと通しで', () => {
    let server: Server;
    let base: string;
    const seen: { method: string; url: string; auth: string; body: string }[] = [];
    const dir = mkdtempSync(join(tmpdir(), 'ai-scripts-'));
    beforeAll(async () => {
      server = createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
          seen.push({ method: req.method ?? '', url: req.url ?? '', auth: req.headers.authorization ?? '', body });
          res.setHeader('content-type', 'application/json');
          if (req.headers.authorization !== `Bearer ${TOKEN}`) {
            res.statusCode = 401;
            return res.end(JSON.stringify({ error: 'unauthorized', code: 'unauthorized' }));
          }
          if (req.method === 'GET') return res.end(JSON.stringify({ jobId: JOB, kind: 'scout', request: { purpose: 'template', lang: 'ja' }, job: null, analysis: { templates: [{ rank: 1 }] }, models: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }));
          const parsed = JSON.parse(body) as { drafts?: unknown[]; ok?: boolean };
          if (parsed.ok === false) return res.end(JSON.stringify({ ok: true, status: 'failed' }));
          if ((parsed.drafts ?? []).length < 3) {
            res.statusCode = 400;
            return res.end(JSON.stringify({ error: '結果の形が違います', code: 'badRequest', details: [{ path: 'drafts', message: '3 案が必要' }] }));
          }
          res.end(JSON.stringify({ ok: true, status: 'done', drafts: 3 }));
        });
      });
      await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
      base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    });
    afterAll(() => server.close());
    const local = { AI_HOOK_ALLOW_LOCAL: '1' };

    it('context.mjs: 受け取ってファイルに書く。合言葉はファイルにも出力にも書かない。違う合言葉・許可の無い宛先は失敗', async () => {
      const out = join(dir, 'context.json');
      const r = await run('context.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/context`, '--token', TOKEN, '--out', out], local);
      expect(r.code, r.err).toBe(0);
      expect(JSON.parse(readFileSync(out, 'utf8'))).toMatchObject({ jobId: JOB, kind: 'scout' });
      expect(readFileSync(out, 'utf8')).not.toContain(TOKEN);
      expect(r.out + r.err).not.toContain(TOKEN);
      expect(r.out).toContain('モデル a,b,c');
      const bad = await run('context.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/context`, '--token', 'b'.repeat(64), '--out', join(dir, 'x.json')], local);
      expect(bad.code).toBe(1);
      expect(bad.err).toContain('HTTP 401');
      // 許可していない宛先には、送る前に止まる（サーバーに届かない）
      const n = seen.length;
      const blocked = await run('context.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/context`, '--token', TOKEN, '--out', join(dir, 'y.json')]);
      expect(blocked.code).toBe(1);
      expect(seen).toHaveLength(n);
      expect((await run('context.mjs', [])).code).toBe(1);
    });

    it('submit.mjs: 結果を送る。形が違えば 400 と details を表示して失敗。失敗の報告（--fail）も送れる', async () => {
      const file = join(dir, 'result.json');
      const insight = { subjectPatterns: ['x'], structure: ['a', 'b'], volume: 'v', traits: [], avoid: [] };
      writeFileSync(file, JSON.stringify({ insight, drafts: [{ modelId: 'a' }] }));
      const bad = await run('submit.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/result`, '--token', TOKEN, '--file', file], local);
      expect(bad.code).toBe(1);
      expect(bad.err).toContain('HTTP 400');
      expect(bad.err).toContain('3 案が必要');
      expect(bad.err).toContain('送り直してください');
      writeFileSync(file, JSON.stringify({ insight, drafts: [{ modelId: 'a' }, { modelId: 'b' }, { modelId: 'c' }] }));
      const ok = await run('submit.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/result`, '--token', TOKEN, '--file', file], local);
      expect(ok.code, ok.err).toBe(0);
      expect(ok.out).toContain('"status":"done"');
      expect(ok.out + ok.err).not.toContain(TOKEN);
      const last = seen[seen.length - 1]!;
      expect(last).toMatchObject({ method: 'POST', url: `/hook/ai/jobs/${JOB}/result`, auth: `Bearer ${TOKEN}` });
      const fail = await run('submit.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/result`, '--token', TOKEN, '--fail', '上位の文面が 0 件でした'], local);
      expect(fail.code).toBe(0);
      expect(JSON.parse(seen[seen.length - 1]!.body)).toEqual({ ok: false, error: '上位の文面が 0 件でした' });
      // 形の合わないファイル（insight / drafts が無い）は、送る前に止まる
      writeFileSync(file, JSON.stringify({ foo: 1 }));
      const n = seen.length;
      expect((await run('submit.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/result`, '--token', TOKEN, '--file', file], local)).code).toBe(1);
      expect(seen).toHaveLength(n);
      // context の URL には送らない
      expect((await run('submit.mjs', ['--url', `${base}/hook/ai/jobs/${JOB}/context`, '--token', TOKEN, '--file', file], local)).code).toBe(1);
    });
  });

  it('手順書・許可の設定・.gitignore が、道具と合っている', () => {
    const session = readFileSync(join(root, 'ai/session.md'), 'utf8');
    const guide = readFileSync(join(root, 'ai/scout/guide.md'), 'utf8');
    for (const t of ['node scripts/ai/context.mjs', 'node scripts/ai/submit.mjs', '.ai-work/context.json', '.ai-work/result.json', '--fail', 'git checkout --detach origin/staging']) expect(session, t).toContain(t);
    for (const t of ['subjectPatterns', 'structure', 'volume', 'traits', 'avoid', 'modelId', 'rationale', 'changes', 'playbook', '{{企業名}}']) expect(guide, t).toContain(t);
    // 人の確認を待たずに進められるよう、セッションの 3 つの操作（受け取る・書く・送り返す）と、テスト環境のブランチへの切り替えを許可してある
    const settings = JSON.parse(readFileSync(join(root, '.claude/settings.json'), 'utf8')) as { permissions: { allow: string[]; defaultMode?: string } };
    expect(settings.permissions.allow).toEqual(['Bash(node scripts/ai/context.mjs *)', 'Bash(node scripts/ai/submit.mjs *)', 'Bash(git fetch origin staging)', 'Bash(git checkout --detach origin/staging)', 'Edit(.ai-work/**)']);
    // リポジトリの設定で、全体の許可のしかた（モード）を変えない（開発のセッションにも効いてしまうため）
    expect(settings.permissions.defaultMode).toBeUndefined();
    expect(readFileSync(join(root, '.gitignore'), 'utf8')).toContain('.ai-work/');
  });
});
