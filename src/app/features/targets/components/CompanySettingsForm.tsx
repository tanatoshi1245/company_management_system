import { useEffect, useState } from 'react';
import type { CompanySettings } from '../../../../shared/schema/company';
import { apiSend } from '../../../lib/api';
import { invalidate } from '../../../lib/useResource';
import { Button } from '../../../components/ui/Button';
import { Help } from '../../../components/ui/Help';
import { fmtInt } from '../../../lib/format';
import { isoToJstDisplay } from '../../../../shared/calendar/periods';
import { tc } from '../../../i18n/common';
import { t as tTargets } from '../locale';

interface Form {
  csOwnerEmail: string;
  csOwnerName: string;
  scoutLimitPeriod: 'month' | 'contract';
  scoutLimitOverride: string;
  jobLimitOverride: string;
  memo: string;
}
const fromRecord = (s: CompanySettings | null): Form => ({ csOwnerEmail: s?.csOwnerEmail ?? '', csOwnerName: s?.csOwnerName ?? '', scoutLimitPeriod: s?.scoutLimitPeriod ?? 'month', scoutLimitOverride: s?.scoutLimitOverride === null || s?.scoutLimitOverride === undefined ? '' : String(s.scoutLimitOverride), jobLimitOverride: s?.jobLimitOverride === null || s?.jobLimitOverride === undefined ? '' : String(s.jobLimitOverride), memo: s?.memo ?? '' });

/** 企業設定: 担当の上書き・スカウト枠の期間・枠の上書き・メモ（D1 company_settings） */
export function CompanySettingsForm({ companyId, settings, defaults, canEdit, onSaved }: { companyId: string; settings: CompanySettings | null; defaults: { ownerName: string | null; ownerSrc: string; scoutLimit: number | null; jobLimit: number | null }; canEdit: boolean; onSaved: () => void }) {
  const t = tTargets().settings;
  const [form, setForm] = useState<Form>(() => fromRecord(settings));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  useEffect(() => setForm(fromRecord(settings)), [settings]);
  const num = (s: string): number | null | 'invalid' => (s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s.trim()) : 'invalid');
  const save = async () => {
    const so = num(form.scoutLimitOverride);
    const jo = num(form.jobLimitOverride);
    if (so === 'invalid' || jo === 'invalid') {
      setMsg({ tone: 'err', text: t.invalidLimit });
      return;
    }
    setSaving(true);
    setMsg(null);
    try {
      await apiSend('PUT', `/api/companies/${companyId}/settings`, { csOwnerEmail: form.csOwnerEmail.trim() || null, csOwnerName: form.csOwnerName.trim() || null, scoutLimitPeriod: form.scoutLimitPeriod, scoutLimitOverride: so, jobLimitOverride: jo, memo: form.memo.trim() || null });
      invalidate('/api/companies/');
      invalidate('/api/board');
      invalidate('/api/me');
      invalidate('/api/settings/');
      setMsg({ tone: 'ok', text: t.saved });
      onSaved();
    } catch (e) {
      setMsg({ tone: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };
  return (
    <section className="card" id="settings">
      <div className="card-head">
        <h2>
          {t.heading} <Help text={t.help} />
        </h2>
        {settings?.updatedBy ? (
          <span className="lead">{t.lastUpdated(settings.updatedBy, isoToJstDisplay(settings.updatedAt) ?? '')}</span>
        ) : null}
      </div>
      <div className="form-grid">
        <label className="field col">
          <span>{t.ownerEmail}</span>
          <input className="ctl" type="email" value={form.csOwnerEmail} disabled={!canEdit} placeholder={t.ownerEmailPlaceholder(defaults.ownerName ?? tc().notSet, defaults.ownerSrc)} onChange={(e) => setForm({ ...form, csOwnerEmail: e.target.value })} aria-label={t.ownerEmailAria} />
        </label>
        <label className="field col">
          <span>{t.ownerName}</span>
          <input className="ctl" value={form.csOwnerName} disabled={!canEdit} onChange={(e) => setForm({ ...form, csOwnerName: e.target.value })} aria-label={t.ownerName} />
        </label>
        <label className="field col">
          <span>{t.scoutPeriod}</span>
          <select className="ctl" value={form.scoutLimitPeriod} disabled={!canEdit} onChange={(e) => setForm({ ...form, scoutLimitPeriod: e.target.value as 'month' | 'contract' })} aria-label={t.scoutPeriod}>
            <option value="month">{t.periodMonth}</option>
            <option value="contract">{t.periodContract}</option>
          </select>
        </label>
        <label className="field col">
          <span>{t.scoutLimit}</span>
          <input className="ctl num" inputMode="numeric" value={form.scoutLimitOverride} disabled={!canEdit} placeholder={defaults.scoutLimit === null ? t.noLimit : fmtInt(defaults.scoutLimit)} onChange={(e) => setForm({ ...form, scoutLimitOverride: e.target.value })} aria-label={t.scoutLimitAria} />
        </label>
        <label className="field col">
          <span>{t.jobLimit}</span>
          <input className="ctl num" inputMode="numeric" value={form.jobLimitOverride} disabled={!canEdit} placeholder={defaults.jobLimit === null ? t.noLimit : fmtInt(defaults.jobLimit)} onChange={(e) => setForm({ ...form, jobLimitOverride: e.target.value })} aria-label={t.jobLimitAria} />
        </label>
        <label className="field col wide">
          <span>{t.memo}</span>
          <textarea className="ctl" rows={2} maxLength={500} value={form.memo} disabled={!canEdit} onChange={(e) => setForm({ ...form, memo: e.target.value })} aria-label={t.memo} />
        </label>
      </div>
      <div className="form-actions">
        <Button variant="primary" onClick={save} loading={saving} disabled={!canEdit}>
          {t.save}
        </Button>
        {msg ? (
          <span className={`small ${msg.tone === 'err' ? 'err' : 'muted'}`} role="status">
            {msg.text}
          </span>
        ) : null}
        {!canEdit ? <span className="small muted">{t.readOnly}</span> : null}
      </div>
    </section>
  );
}
