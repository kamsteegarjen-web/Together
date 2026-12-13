import type { Key } from '../lib/dictionary';
import { useState } from 'react';
import { useStore, today, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Empty, Field, Icon, PageHead, PersonSelect, Sheet, confirmDelete } from '../components/ui';

const KINDS = ['visit', 'milestone', 'commitment', 'event'] as const;

function icsEscape(s: string) { return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => '\\' + m); }
function icsDate(d: string) { return d.replace(/-/g, ''); }
function nextDay(d: string) { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + 1); return x.toLocaleDateString('sv-SE'); }

export function buildIcs(events: Row[]) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Together//Our Next Chapter//EN', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@together`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`);
    if (e.start_time) {
      lines.push(`DTSTART:${icsDate(e.starts_on)}T${e.start_time.replace(/:/g, '').slice(0, 6).padEnd(6, '0')}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${icsDate(e.starts_on)}`, `DTEND;VALUE=DATE:${icsDate(nextDay(e.ends_on ?? e.starts_on))}`);
    }
    lines.push(`SUMMARY:${icsEscape(e.title)}`);
    if (e.notes) lines.push(`DESCRIPTION:${icsEscape(e.notes)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export default function Calendar() {
  const { t, fmtDate } = useI18n();
  const { data, remove, nameOf } = useStore();
  const [editing, setEditing] = useState<Row | 'new' | null>(null);
  const [showPast, setShowPast] = useState(false);
  const now = today();
  const sorted = data.events.slice().sort((a, b) => a.starts_on.localeCompare(b.starts_on) || (a.start_time ?? '').localeCompare(b.start_time ?? ''));
  const upcoming = sorted.filter((e) => (e.ends_on ?? e.starts_on) >= now);
  const past = sorted.filter((e) => (e.ends_on ?? e.starts_on) < now).reverse();

  const months = new Map<string, Row[]>();
  for (const e of upcoming) {
    const k = e.starts_on.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), e]);
  }

  const download = () => {
    const blob = new Blob([buildIcs(upcoming)], { type: 'text/calendar' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'together.ics'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const renderEvent = (e: Row) => (
    <li key={e.id} className={`event kind-${e.kind}`}>
      <time>{fmtDate(e.starts_on, { day: 'numeric', month: 'short' })}{e.ends_on && e.ends_on !== e.starts_on ? ` – ${fmtDate(e.ends_on, { day: 'numeric', month: 'short' })}` : ''}{e.start_time ? ` · ${e.start_time.slice(0, 5)}` : ''}</time>
      <div>
        <strong>{e.title}</strong>
        <div className="meta"><span className="pill">{t(`kind_${e.kind}` as Key)}</span><span>{e.assignee_id ? nameOf(e.assignee_id) : t('both')}</span></div>
        {e.notes && <p className="item-notes">{e.notes}</p>}
      </div>
      <div className="row-actions">
        <button className="icon-btn" aria-label={t('edit')} onClick={() => setEditing(e)}><Icon name="pencil" size={16} /></button>
        <button className="icon-btn" aria-label={t('delete')} onClick={() => confirmDelete(t('confirmDelete')) && remove('events', e)}><Icon name="trash" size={16} /></button>
      </div>
    </li>
  );

  return (
    <div className="stack">
      <PageHead title={t('nav_calendar')} intro={t('calendarIntro')}
        action={<button className="primary" onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t('addEvent')}</button>} />
      {upcoming.length === 0 && <section className="card"><Empty /></section>}
      {[...months.entries()].map(([m, list]) => (
        <section key={m} className="card">
          <h2>{fmtDate(m + '-01', { month: 'long', year: 'numeric' })}</h2>
          <ul className="events">{list.map(renderEvent)}</ul>
        </section>
      ))}
      <div className="actions left">
        {upcoming.length > 0 && <button className="secondary" onClick={download}><Icon name="download" size={16} /> {t('exportIcs')}</button>}
        {past.length > 0 && <button className="ghost" onClick={() => setShowPast(!showPast)}>{t('past')} ({past.length})</button>}
      </div>
      {showPast && <section className="card muted-card"><ul className="events">{past.map(renderEvent)}</ul></section>}
      {editing && <EventForm ev={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function EventForm({ ev, onClose }: { ev: Row | null; onClose: () => void }) {
  const { t } = useI18n();
  const { insert, update } = useStore();
  const [f, setF] = useState({
    title: ev?.title ?? '', kind: ev?.kind ?? 'visit', starts_on: ev?.starts_on ?? today(), ends_on: ev?.ends_on ?? '',
    start_time: ev?.start_time?.slice(0, 5) ?? '', assignee_id: ev?.assignee_id ?? null, notes: ev?.notes ?? '',
  });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, title: f.title.trim(), ends_on: f.ends_on && f.ends_on >= f.starts_on ? f.ends_on : null, start_time: f.start_time || null };
    if (!values.title) return;
    const ok = ev ? await update('events', ev, values) : await insert('events', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={ev ? t('edit') : t('addEvent')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('title')}>{(id) => <input id={id} required maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <div className="row">
          <Field label={t('kind')}>{(id) => (
            <select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {KINDS.map((k) => <option key={k} value={k}>{t(`kind_${k}` as Key)}</option>)}
            </select>)}</Field>
          <Field label={t('assignee')}>{(id) => <PersonSelect id={id} value={f.assignee_id} onChange={(v) => setF({ ...f, assignee_id: v })} />}</Field>
        </div>
        <div className="row">
          <Field label={t('startDate')}>{(id) => <input id={id} type="date" required value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} />}</Field>
          <Field label={`${t('endDate')} (${t('optional')})`}>{(id) => <input id={id} type="date" min={f.starts_on} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} />}</Field>
          <Field label={`${t('time')} (${t('optional')})`}>{(id) => <input id={id} type="time" value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} />}</Field>
        </div>
        <Field label={t('notes')}>{(id) => <textarea id={id} maxLength={4000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />}</Field>
        <div className="actions"><button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button></div>
      </form>
    </Sheet>
  );
}
