import type { Key } from '../lib/dictionary';
import { useState } from 'react';
import { useStore, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { PILLARS, PILLAR_GLYPH } from '../lib/constants';
import { Empty, Field, Icon, PageHead, Segmented, Sheet, confirmDelete } from '../components/ui';

const HORIZONS = ['90d', '1y', '5y'] as const;
const STATUSES = ['active', 'achieved', 'paused', 'released'] as const;
type Who = 'all' | 'joint' | 'mine' | 'partner';

export default function Goals() {
  const { t, fmtDate } = useI18n();
  const { data, userId, partner, remove, nameOf } = useStore();
  const [horizon, setHorizon] = useState<(typeof HORIZONS)[number]>('90d');
  const [who, setWho] = useState<Who>('all');
  const [editing, setEditing] = useState<Row | 'new' | null>(null);

  const list = data.goals.filter((g) => g.horizon === horizon).filter((g) =>
    who === 'all' ? true : who === 'joint' ? !g.owner_id : who === 'mine' ? g.owner_id === userId : g.owner_id && g.owner_id !== userId);

  return (
    <div className="stack">
      <PageHead title={t('nav_goals')} intro={t('goalsIntro')}
        action={<button className="primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t('addGoal')}</button>} />
      <Segmented label={t('nav_goals')} value={horizon} onChange={setHorizon}
        options={HORIZONS.map((h) => ({ value: h, label: t(`horizon_${h}` as const) }))} />
      <Segmented label={t('whose')} value={who} onChange={setWho} options={[
        { value: 'all', label: t('all') }, { value: 'joint', label: t('joint') },
        { value: 'mine', label: t('mine') }, ...(partner ? [{ value: 'partner' as Who, label: partner.display_name }] : []),
      ]} />
      {PILLARS.map((p) => {
        const items = list.filter((g) => g.pillar === p);
        if (!items.length) return null;
        return (
          <section key={p} className="card">
            <h2><span className="glyph">{PILLAR_GLYPH[p]}</span> {t(`pillar_${p}`)}</h2>
            <ul className="items">
              {items.map((g) => {
                const editable = !g.owner_id || g.owner_id === userId;
                return (
                  <li key={g.id} className={`goal status-${g.status}`}>
                    <div className="goal-main">
                      <strong>{g.title}</strong>
                      <span className="pill">{g.owner_id ? nameOf(g.owner_id) : t('joint')}</span>
                      {g.is_private && <span className="pill pill-private"><Icon name="lock" size={12} /> {t('private')}</span>}
                      <span className={`pill status`}>{t(`status_${g.status}` as Key)}</span>
                    </div>
                    {g.description && <p className="item-notes">{g.description}</p>}
                    <div className="meta">
                      {g.target_date && <span>{t('targetDate')}: {fmtDate(g.target_date)}</span>}
                      {editable && <>
                        <button className="icon-btn" aria-label={t('edit')} onClick={() => setEditing(g)}><Icon name="pencil" size={16} /></button>
                        <button className="icon-btn" aria-label={t('delete')} onClick={() => confirmDelete(t('confirmDelete')) && remove('goals', g)}><Icon name="trash" size={16} /></button>
                      </>}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {list.length === 0 && <section className="card"><Empty /></section>}
      {editing && <GoalForm goal={editing === 'new' ? null : editing} horizon={horizon} onClose={() => setEditing(null)} />}
    </div>
  );
}

function GoalForm({ goal, horizon, onClose }: { goal: Row | null; horizon: string; onClose: () => void }) {
  const { t } = useI18n();
  const { insert, update, userId } = useStore();
  const [f, setF] = useState({
    title: goal?.title ?? '', description: goal?.description ?? '', pillar: goal?.pillar ?? 'home',
    horizon: goal?.horizon ?? horizon, status: goal?.status ?? 'active', target_date: goal?.target_date ?? '',
    owner_id: goal ? goal.owner_id : null as string | null, is_private: goal?.is_private ?? false,
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, title: f.title.trim(), target_date: f.target_date || null, is_private: f.owner_id ? f.is_private : false };
    if (!values.title) return;
    // owner cannot be changed after creation (database rule); omit it on edit
    const ok = goal ? await update('goals', goal, { ...values, owner_id: undefined }) : await insert('goals', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={goal ? t('edit') : t('addGoal')} onClose={onClose}>
      <form onSubmit={submit}>
        {!goal && (
          <Field label={t('whose')}>{() => (
            <Segmented label={t('whose')} value={f.owner_id ? 'mine' : 'joint'}
              onChange={(v) => setF({ ...f, owner_id: v === 'mine' ? userId : null })}
              options={[{ value: 'joint', label: t('joint') }, { value: 'mine', label: t('mine') }]} />)}</Field>
        )}
        <Field label={t('title')}>{(id) => <input id={id} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <div className="row">
          <Field label={t('pillar')}>{(id) => (
            <select id={id} value={f.pillar} onChange={(e) => setF({ ...f, pillar: e.target.value })}>
              {PILLARS.map((p) => <option key={p} value={p}>{t(`pillar_${p}`)}</option>)}
            </select>)}</Field>
          <Field label={t('nav_goals')}>{(id) => (
            <select id={id} value={f.horizon} onChange={(e) => setF({ ...f, horizon: e.target.value })}>
              {HORIZONS.map((h) => <option key={h} value={h}>{t(`horizon_${h}` as const)}</option>)}
            </select>)}</Field>
        </div>
        <div className="row">
          <Field label={t('status')}>{(id) => (
            <select id={id} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {STATUSES.map((s) => <option key={s} value={s}>{t(`status_${s}` as Key)}</option>)}
            </select>)}</Field>
          <Field label={t('targetDate')}>{(id) => <input id={id} type="date" value={f.target_date} onChange={(e) => setF({ ...f, target_date: e.target.value })} />}</Field>
        </div>
        <Field label={t('description')}>{(id) => <textarea id={id} maxLength={4000} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />}</Field>
        {f.owner_id && (
          <label className="check"><input type="checkbox" checked={f.is_private} onChange={(e) => setF({ ...f, is_private: e.target.checked })} /> <span>{t('keepPrivate')}</span></label>
        )}
        <div className="actions"><button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button></div>
      </form>
    </Sheet>
  );
}
