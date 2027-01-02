import { useState } from 'react';
import { store, type Progress } from './data';
import { SOURCES } from '../shared/keywords';
import { Icon } from './icon';

/** Shown while the ads arrive: the shape of the page, so nothing jumps when they are there. */
export const Loading = ({ n }: { n: number }) => <div className="loading" aria-busy="true"><div className="loadhead"><span className="ring" aria-hidden="true" /><div><b role="status">Loading your jobs…</b><span className="hint">{n ? `${n.toLocaleString('en-GB')} ads so far` : 'Connecting'}</span></div></div>
  <div className="box" aria-hidden="true">{[62, 48, 70, 55, 40].map((w, i) => <div key={i} className="ghost"><i style={{ width: `${w}%` }} /><i style={{ width: `${w - 22}%` }} /><i style={{ width: 130 }} /></div>)}</div></div>;

type Agency = NonNullable<Progress['agencies']>[number];
const done = (a: Agency) => a.listed && a.opened === a.total;
/** How far one agency is, from 0 to 1: first its list, then its new ads. */
const part = (a: Agency) => (done(a) ? 1 : a.listed ? .5 + .5 * (a.total ? a.opened / a.total : 1) : a.pages > 1 ? .5 * a.page / a.pages : 0);

export function Refreshing({ p }: { p: Progress }) {
  const [open, setOpen] = useState(store.get('sources') === 'open');
  const l = p.agencies ?? [], ready = l.filter(done).length, pct = p.did === 'Preparing your list' ? 99 : l.length ? Math.round(100 * l.reduce((n, a) => n + part(a), 0) / l.length) : 0, now = l.find(a => !done(a));
  const last = !l.length && p.did === 'Preparing your list', what = last ? 'Preparing your list…' : !l.length ? 'Starting…' : p.waiting && now ? `Waiting for ${SOURCES[now.source]}, it asked for a short pause` : now ? (now.listed ? `Checking ads from ${SOURCES[now.source]}, ${now.total - now.opened} left` : `Reading ${SOURCES[now.source]}${now.page ? `, page ${now.page} of ${now.pages}` : ''}`) : 'Finishing…';
  const toggle = () => { store.set('sources', open ? '' : 'open'); setOpen(!open); };
  return <section className="refreshing" aria-label="Refresh"><div>
    <div className="slim"><span className="ring" aria-hidden="true" /><b role="status">{what}</b>{l.length > 0 && <button className="drop-btn" aria-expanded={open} onClick={toggle}>{ready} of {l.length} sources<Icon n={open ? 'hide' : 'more'} /></button>}<strong>{pct}%</strong></div>
    {open && l.length > 0 && <ul className="sources">{l.map(a => <li key={a.source} className={done(a) ? 'done' : a === now ? 'now' : ''}><Icon n={done(a) ? 'check' : 'refresh'} spin={a === now} /><b>{SOURCES[a.source]}</b><span>{done(a) ? (a.total ? `${a.total} checked` : 'nothing new') : a === now ? (a.listed ? `${a.total - a.opened} left` : 'reading the list') : a.listed ? `${a.total - a.opened} left` : 'waiting'}</span></li>)}</ul>}
  </div><div className="track" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Refresh progress"><i style={{ width: `${Math.max(3, pct)}%` }} /></div></section>;
}
