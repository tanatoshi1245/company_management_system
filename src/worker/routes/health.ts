import { Hono } from 'hono';
import type { AppEnv } from '../types';
import { isMock } from '../env';
import { googleConfig } from '../auth/middleware';
import { parseAllowList } from '../auth/allowlist';
import { todayJst } from '../../shared/calendar/periods';
import { DATA_VERSION } from '../../shared/schema/common';
import { BUILD_ID } from '../../shared/build';
import { csDeckEnabled } from '../csDeck/enabled';
import type { HealthResponse } from '../../shared/schema/me';
import { vertexConfigured } from '../ai/vertex';
import { aiFireDiagnostics } from '../ai/fire';
import { scoutEngineOf } from '../ai/scout/session';
import { defaultNotebookUrl, notebookAllowCount } from '../services/notebookAccess';

export const healthRoutes = new Hono<AppEnv>();

/** 設定の診断。値は返さず「設定されているか」だけを返す（ログイン後にだけ見える）。変数・Secret の名前も出さない */
healthRoutes.get('/health', (c) => {
  const allow = parseAllowList(c.env.ALLOWED_EMAILS, c.env.ALLOWED_EMAIL_DOMAINS);
  const body: HealthResponse = {
    ok: true,
    asOf: todayJst(),
    mock: isMock(c.env),
    bqKeyConfigured: Boolean(c.env.BQ_SA_KEY?.trim()),
    d1Configured: Boolean(c.env.CMS_DB),
    authMode: c.get('authMode'),
    googleLoginConfigured: Boolean(googleConfig(c.env).cfg),
    allowedDomains: Array.from(allow.domains),
    allowedEmailsCount: allow.emails.size,
    dataVersion: DATA_VERSION,
    ai: { vertex: vertexConfigured(c.env), store: Boolean(c.env.CMS_DB), admins: parseAllowList(c.env.AI_ADMIN_EMAILS).emails.size, engine: scoutEngineOf(c.env), session: aiFireDiagnostics(c.env) },
    build: BUILD_ID,
    appEnv: c.env.APP_ENV?.trim() || 'production',
    csDeck: csDeckEnabled(c.env),
    notebook: { urlConfigured: defaultNotebookUrl(c.env) !== null, allowCount: notebookAllowCount(c.env) },
  };
  return c.json(body);
});
