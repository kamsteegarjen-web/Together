import type { Key } from '../lib/dictionary';
import { useState } from 'react';
import { useStore, today, type Row } from '../lib/store';
import { useI18n } from '../lib/i18n';
import { Empty, Field, Icon, PageHead, PersonSelect, Sheet, confirmDelete } from '../components/ui';

const KINDS = ['income', 'expense', 'saving', 'investment'] as const;
const ASSETS = ['cash', 'emergency', 'investment', 'pension', 'property', 'debt'] as const;
const num = (v: unknown) => Number(v) || 0;

export default function Money() {
  const { t, fmtMoney, fmtDate } = useI18n();
  const { data, me, household, update, remove, nameOf } = useStore();
  const cur = me?.currency ?? 'EUR';
  const money = (n: number) => fmtMoney(n, cur);
  const [line, setLine] = useState<Row | { kind: string } | null>(null);
  const [asset, setAsset] = useState<Row | 'new' | null>(null);
  const [mult, setMult] = useState<string>(String(household?.fi_multiplier ?? 25));

  const sum = (k: string) => data.budget_items.filter((b) => b.kind === k).reduce((s, b) => s + num(b.monthly_amount), 0);
  const income = sum('income'), expenses = sum('expense'), saving = sum('saving') + sum('investment');
  const left = income - expenses - saving;
  const bal = (k: string) => data.assets.filter((a) => a.kind === k).reduce((s, a) => s + num(a.balance), 0);
  const netWorth = data.assets.reduce((s, a) => s + (a.kind === 'debt' ? -1 : 1) * num(a.balance), 0);
  const reserveMonths = expenses > 0 ? bal('emergency') / expenses : null;
  const multiplier = num(household?.fi_multiplier) || 25;
  const fiTarget = expenses * 12 * multiplier;
  const invested = bal('investment') + bal('pension');
  const fiPct = fiTarget > 0 ? Math.min(100, (invested / fiTarget) * 100) : 0;

  const saveMult = () => {
    const v = Math.min(60, Math.max(5, Number(mult) || 25));
    if (household && v !== multiplier) update('households', { ...household, version: undefined }, { fi_multiplier: v });
  };

  return (
    <div className="stack">
      <PageHead title={t('nav_money')} intro={t('moneyIntro')} />

      <section className="card overview">
        <h2>{t('monthlyOverview')}</h2>
        <div className="stats">
          <div><small>{t('combinedIncome')}</small><b>{money(income)}</b></div>
          <div><small>{t('totalExpenses')}</small><b>{money(expenses)}</b></div>
          <div><small>{t('savingInvesting')}</small><b>{money(saving)}</b></div>
          <div><small>{left < 0 ? t('overAllocated') : t('unallocated')}</small><b className={left < 0 ? 'warn' : ''}>{money(left)}</b></div>
        </div>
      </section>

      <div className="grid-2">
        {KINDS.map((k) => {
          const items = data.budget_items.filter((b) => b.kind === k).sort((a, b) => num(b.monthly_amount) - num(a.monthly_amount));
          return (
            <section key={k} className="card">
              <div className="card-head"><h2>{t(`kind_${k}` as Key)}</h2><b>{money(sum(k))}</b></div>
              {items.length ? (
                <ul className="lines">{items.map((b) => (
                  <li key={b.id}>
                    <button className="line-btn" onClick={() => setLine(b)}>
                      <span>{b.label}<small>{b.owner_id ? nameOf(b.owner_id) : t('shared')}</small></span>
                      <span>{money(num(b.monthly_amount))}</span>
                    </button>
                  </li>))}
                </ul>) : <Empty />}
              <button className="link" onClick={() => setLine({ kind: k })}><Icon name="plus" size={14} /> {t('addLine')}</button>
            </section>
          );
        })}
      </div>

      <div className="grid-2">
        <section className="card">
          <h2>{t('reserve')}</h2>
          <p className="big-soft">{reserveMonths === null ? t('needExpenses') : t('monthsCovered', { n: reserveMonths.toFixed(1) })}</p>
        </section>
        <section className="card">
          <h2>{t('fiTitle')}</h2>
          {fiTarget > 0 ? (<>
            <p className="big-soft">{t('fiInvested', { a: money(invested), b: money(fiTarget) })}</p>
            <div className="bar"><span style={{ width: `${fiPct}%` }} /></div>
          </>) : <p className="big-soft">{t('needExpenses')}</p>}
          <div className="row tight">
            <Field label={t('multiplier')} hint={t('fiTarget', { x: multiplier })}>{(id) => (
              <input id={id} type="number" min={5} max={60} step={0.5} inputMode="decimal" value={mult} onChange={(e) => setMult(e.target.value)} onBlur={saveMult} />)}</Field>
          </div>
          <p className="muted small">{t('fiExplain')}</p>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>{t('balances')}</h2><b>{t('netWorth')}: {money(netWorth)}</b></div>
        {data.assets.length ? (
          <ul className="lines">{data.assets.slice().sort((a, b) => ASSETS.indexOf(a.kind) - ASSETS.indexOf(b.kind)).map((a) => (
            <li key={a.id}>
              <button className="line-btn" onClick={() => setAsset(a)}>
                <span>{a.label}<small>{t(`asset_${a.kind}` as Key)} · {a.owner_id ? nameOf(a.owner_id) : t('shared')} · {t('asOf')} {fmtDate(a.as_of)}</small></span>
                <span className={a.kind === 'debt' ? 'warn' : ''}>{a.kind === 'debt' ? '−' : ''}{money(num(a.balance))}</span>
              </button>
            </li>))}
          </ul>) : <Empty />}
        <button className="link" onClick={() => setAsset('new')}><Icon name="plus" size={14} /> {t('addBalance')}</button>
      </section>

      {line && <LineForm item={'id' in line ? line : null} kind={line.kind} onClose={() => setLine(null)} onDelete={(r) => remove('budget_items', r)} />}
      {asset && <AssetForm item={asset === 'new' ? null : asset} onClose={() => setAsset(null)} onDelete={(r) => remove('assets', r)} />}
    </div>
  );
}

function LineForm({ item, kind, onClose, onDelete }: { item: Row | null; kind: string; onClose: () => void; onDelete: (r: Row) => Promise<boolean> }) {
  const { t } = useI18n();
  const { insert, update } = useStore();
  const [f, setF] = useState({ kind: item?.kind ?? kind, label: item?.label ?? '', monthly_amount: String(item?.monthly_amount ?? ''), owner_id: item?.owner_id ?? null });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, label: f.label.trim(), monthly_amount: Math.max(0, Number(f.monthly_amount) || 0) };
    if (!values.label) return;
    const ok = item ? await update('budget_items', item, values) : await insert('budget_items', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={t(`kind_${f.kind}` as 'kind_income')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('label')}>{(id) => <input id={id} required maxLength={120} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />}</Field>
        <div className="row">
          <Field label={t('monthlyAmount')}>{(id) => <input id={id} type="number" min={0} step="0.01" inputMode="decimal" value={f.monthly_amount} onChange={(e) => setF({ ...f, monthly_amount: e.target.value })} />}</Field>
          <Field label={t('owner')}>{(id) => <PersonSelect id={id} value={f.owner_id} bothLabel={t('shared')} onChange={(v) => setF({ ...f, owner_id: v })} />}</Field>
        </div>
        <div className="actions">
          {item && <button type="button" className="ghost danger" onClick={async () => { if (confirmDelete(t('confirmDelete')) && await onDelete(item)) onClose(); }}>{t('delete')}</button>}
          <button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button>
        </div>
      </form>
    </Sheet>
  );
}

function AssetForm({ item, onClose, onDelete }: { item: Row | null; onClose: () => void; onDelete: (r: Row) => Promise<boolean> }) {
  const { t } = useI18n();
  const { insert, update } = useStore();
  const [f, setF] = useState({ kind: item?.kind ?? 'emergency', label: item?.label ?? '', balance: String(item?.balance ?? ''), owner_id: item?.owner_id ?? null, as_of: item?.as_of ?? today() });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const values = { ...f, label: f.label.trim(), balance: Math.max(0, Number(f.balance) || 0) };
    if (!values.label) return;
    const ok = item ? await update('assets', item, values) : await insert('assets', values);
    if (ok) onClose();
  };
  return (
    <Sheet title={item ? t('edit') : t('addBalance')} onClose={onClose}>
      <form onSubmit={submit}>
        <Field label={t('kind')}>{(id) => (
          <select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
            {ASSETS.map((a) => <option key={a} value={a}>{t(`asset_${a}` as Key)}</option>)}
          </select>)}</Field>
        <Field label={t('label')}>{(id) => <input id={id} required maxLength={120} value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />}</Field>
        <div className="row">
          <Field label={t('balance')}>{(id) => <input id={id} type="number" min={0} step="0.01" inputMode="decimal" value={f.balance} onChange={(e) => setF({ ...f, balance: e.target.value })} />}</Field>
          <Field label={t('asOf')}>{(id) => <input id={id} type="date" value={f.as_of} onChange={(e) => setF({ ...f, as_of: e.target.value })} />}</Field>
        </div>
        <Field label={t('owner')}>{(id) => <PersonSelect id={id} value={f.owner_id} bothLabel={t('shared')} onChange={(v) => setF({ ...f, owner_id: v })} />}</Field>
        <div className="actions">
          {item && <button type="button" className="ghost danger" onClick={async () => { if (confirmDelete(t('confirmDelete')) && await onDelete(item)) onClose(); }}>{t('delete')}</button>}
          <button type="button" className="ghost" onClick={onClose}>{t('cancel')}</button><button className="primary">{t('save')}</button>
        </div>
      </form>
    </Sheet>
  );
}
