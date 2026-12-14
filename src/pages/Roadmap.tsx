import { useState } from 'react';
import { useStore, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { SEED_ROADMAP } from '../lib/dictionary';
import { Empty, Field, Icon, PageHead, PersonSelect, Sheet, confirmDelete } from '../components/ui';

const CATS = ['relocation', 'residence', 'housing', 'family', 'work', 'other'] as const;

export default function Roadmap() {
  const { t, fmtDate, lang } = useI18n();
  const { data, insert, update, remove, nameOf } = useStore();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const items = data.roadmap_items;

  const seed = async () => {
    const idx = { en: 0, ru: 1, nl: 2 }[lang];
    for (const [i, s] of SEED_ROADMAP.entries()) await insert('roadmap_items', { category: s.category, title: s.t[idx], position: i });
  };

  return (
    <div className="stack">
      <PageHead title={t('nav_roadmap')} intro={t('roadmapIntro')}
        action={<button className="primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t('addStep')}</button>} />
      {items.length === 0 && (
        <section className="card"><Empty /><button className="secondary" onClick={seed}>{t('seedRoadmap')}</button></section>
      )}
      {CATS.map((c) => {
        const list = items.filter((i) => i.category === c)
          .sort((a, b) => Number(a.done) - Number(b.done) || (a.due_date ?? '9').localeCompare(b.due_date ?? '9') || a.position - b.position);
        if (!list.length) return null;
        return (
          <section key={c} className="card">
            <h2>{t(`cat_${c}` as const)}</h2>
            <ul className="items">
              {list.map((it) => (
                <li key={it.id} className={it.done ? 'done' : ''}>
                  <label className="check">
                    <input type="checkbox" checked={!!it.done} onChange={(e) => update('roadmap_items', it, { done: e.target.checked })} />
                    <span>{it.title}</span>
                  </label>
                  <div className="meta">
                    <span>{it.assignee_id ? nameOf(it.assignee_id) : t('both')}</span>
                    {it.due_date && <span>{fmtDate(it.due_date)}</span>}
                    <button className="icon-btn" aria-label={t('edit')} onClick={() => setEditing(it)}><Icon name="pencil" size={16} /></button>
                    <button className="icon-btn" aria-label={t('delete')} onClick={() => confirmDelete(t('confirmDelete')) && remove('roadmap_items', it)}><Icon name="trash" size={16} /></button>
                  </div>
                  {it.notes && <p className="item-notes">{it.notes}</p>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {editing && <RoadmapForm item={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function RoadmapForm({ item, onClose }: { item: Row | null; onClose: () => void }) {
  const { t } = useI18n();
  const { insert, update } = useStore();
  const [f, setF] = useState({
    title: item?.title ?? '', category: item?.category ?? 'relocation', notes: item?.notes ?? '',
    assignee_id: item?.assignee_id ?? null, due_date: item?.due_date ?? '',
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, title: f.title.trim(), due_date: f.due_date || null };
    if (!values.title) return;
    const ok = item ? await update('roadmap_items', item, values) : await insert('roadmap_items', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={item ? t('edit') : t('addStep')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('title')}>{(id) => <input id={id} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label={t('category')}>{(id) => (
          <select id={id} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {CATS.map((c) => <option key={c} value={c}>{t(`cat_${c}` as const)}</option>)}
          </select>)}</Field>
        <div className="row">
          <Field label={t('assignee')}>{(id) => <PersonSelect id={id} value={f.assignee_id} onChange={(v) => setF({ ...f, assignee_id: v })} />}</Field>
          <Field label={t('dueDate')}>{(id) => <input id={id} type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} />}</Field>
        </div>
        <Field label={t('notes')}>{(id) => <textarea id={id} maxLength={4000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
        <div className="actions"><button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button></div>
      </form>
    </Sheet>
  );
}
