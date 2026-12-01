import { useMemo, useState } from 'react';
import type { ScoutJobOption } from '../../../../../shared/ai/scout';
import { SCOUT_TEXT } from '../../../../../shared/ai/options';
import { ComboboxCore } from '../../common/Combobox';

/** 掲載中の求人の一覧の状態（企業ごとに読む。読むだけで AI は動かない） */
export interface ScoutJobOptionsState {
  jobs: ScoutJobOption[];
  loading: boolean;
  error: string | null;
  /** 上限（SCOUT_JOB_OPTIONS_MAX 件）で切ったか */
  truncated: boolean;
}

/** 候補に小さく添える説明（求人 ID・職種・勤務地）。絞り込みの対象にもなる（ID・職種・勤務地でも探せる） */
export const jobOptionHint = (j: ScoutJobOption): string => [`ID ${j.jobId}`, j.occupation, j.location].filter(Boolean).join('・');

/**
 * 掲載中の求人を選ぶ（テキストの予測変換 + プルダウン。2026-12-01 ユーザー指示）。
 * 求人名・求人 ID・職種・勤務地で絞り込み、選ぶと求人 ID の欄に入って、そのまま内容を確かめる（onPick。AI は動かない）。
 * 一覧に無い求人（掲載が終わった求人など）は、下の求人 ID の欄に ID を入れて使う。
 */
export function ScoutJobPicker({ id, options, selectedId, onPick, disabled }: { id?: string; options: ScoutJobOptionsState; /** いま求人 ID の欄に入っている ID（一覧にあれば、選択中として添える） */ selectedId: string | null; onPick: (jobId: string) => void; disabled?: boolean }) {
  const [text, setText] = useState('');
  const items = useMemo(() => options.jobs.map((j) => ({ key: j.jobId, label: j.title, hint: jobOptionHint(j) })), [options.jobs]);
  const selected = selectedId ? options.jobs.find((j) => j.jobId === selectedId) ?? null : null;
  const none = !options.loading && !options.error && options.jobs.length === 0;
  return (
    <div className="ai-job-picker">
      <ComboboxCore
        id={id}
        text={text}
        onText={setText}
        items={items}
        onPick={(it) => {
          setText('');
          onPick(it.key);
        }}
        onBlur={() => setText('')}
        placeholder={options.loading ? SCOUT_TEXT.jobPickLoading : none ? SCOUT_TEXT.jobPickNone : SCOUT_TEXT.jobPickPlaceholder}
        disabled={disabled || options.loading || none || Boolean(options.error)}
        allowFree={false}
        ariaLabel={SCOUT_TEXT.jobPickLabel}
      />
      {selected ? (
        <p className="ai-job-picked small" data-picked={selected.jobId}>
          {SCOUT_TEXT.jobPicked}: <b>{selected.title}</b> <span className="muted num">（{jobOptionHint(selected)}）</span>
        </p>
      ) : null}
    </div>
  );
}
