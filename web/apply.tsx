import { useContext, useEffect, useRef, useState } from 'react';
import { SLOTS, slotName } from '../shared/cv';
import { SOURCES, type Job } from '../shared/keywords';
import { blocks } from '../shared/text';
import { texts } from './data';
import { brief, closest, day, inDays, Site, STAGES, stageOf, toFollowUp, waiting } from './help';
import { Icon } from './icon';
import { CvFlag } from './profile';

type Set = (id: string, m: string | null, again?: boolean) => void;
export const Brief = ({ j }: { j: Job }) => <dl className="brief">{brief(j).map(([k, v]) => <div key={k}><dt>{k}</dt><dd className={v === 'not stated' ? 'dim' : ''}>{v}</dd></div>)}</dl>;

/** After "Apply": the ad is open in another tab, so ask how it went. */
export function Ask({ inside }: { inside?: string }) {
  const site = useContext(Site), p = inside ? site.pending.find(x => x.id === inside) : site.pending[site.pending.length - 1];
  if (!p) return null;
  return <div className="ask" role="status"><div><b>Did you apply?</b><span>{p.title}</span>{p.cv && <span className="hint">CV: {slotName(p.cv)}, in your downloads</span>}</div>
    <div className="askacts"><button className="btn go" onClick={() => site.answer(p.id, 'yes')}><Icon n="check" />Yes, applied</button><button className="btn" onClick={() => site.answer(p.id, 'later')}><Icon n="save" />Save for later</button><button className="btn" onClick={() => site.answer(p.id, 'no')}>No</button></div></div>;
}

/** Stage, notes and CV of a job you applied to. */
export function Stage({ j }: { j: Job }) {
  const site = useContext(Site);
  return <select className="stage" aria-label={`Status of ${j.title}`} value={stageOf(j)} onChange={e => site.track(j.id, { stage: e.target.value as any })}>{STAGES.map(([s, n]) => <option key={s} value={s}>{n}</option>)}</select>;
}
export function Late({ j }: { j: Job }) {
  const site = useContext(Site);
  return toFollowUp(j) ? <div className="late"><span>{waiting(j)} days without an answer. Write or call them.</span><button className="btn small" onClick={() => site.track(j.id, { stage: 'sent' })}><Icon n="check" />I followed up</button></div> : null;
}
export function Notes({ j, set }: { j: Job; set: Set }) {
  const site = useContext(Site), [note, setNote] = useState(j.app?.note ?? ''), saved = note === (j.app?.note ?? '');
  return <section className="cvpanel"><h4>Your application</h4>
    <label>CV you sent <select value={j.app?.cv ?? ''} onChange={e => site.track(j.id, { cv: e.target.value || null })}><option value="">Not noted</option>{SLOTS.map(s => <option key={s} value={s}>{slotName(s)}</option>)}</select></label>
    <label>Notes<textarea rows={3} maxLength={2000} placeholder="Who you spoke to, the interview date, the pay they named" value={note} onChange={e => setNote(e.target.value)} onBlur={() => saved || site.track(j.id, { note })} /></label>
    <div className="askacts"><button className="btn small" disabled={saved} onClick={() => site.track(j.id, { note })}>{saved ? 'Notes saved' : 'Save notes'}</button><button className="btn small" onClick={() => set(j.id, null)}><Icon n="undo" />I did not apply</button></div></section>;
}

const meta = (j: Job) => { const c = closest(j); return [j.company, j.place && `${j.place}${c && c[1] > 0 ? ` (${c[1]} km)` : ''}`, SOURCES[j.source], j.posted && `posted ${day(j.posted)}`].filter(Boolean).join(', '); };

/** One ad at a time. Keys: left skip, right save, Enter apply, down next, Z back. On a phone: swipe. */
export function Review({ ids, find, set, close }: { ids: string[]; find(id: string): Job | undefined; set: Set; close(): void }) {
  const site = useContext(Site), box = useRef<HTMLDialogElement>(null), [i, setI] = useState(0), [text, setText] = useState<Record<string, string>>({}), [drag, setDrag] = useState(0), from = useRef<[number, number] | null>(null);
  const past = useRef<{ id: string; was: string | null }[]>([]), [tally, setTally] = useState({ saved: 0, skipped: 0, applied: 0 });
  const j = find(ids[i] ?? ''), end = i >= ids.length, asked = !!j && site.pending.some(p => p.id === j.id);
  useEffect(() => { const d = box.current!; d.showModal(); return () => d.close(); }, []);
  useEffect(() => { // this ad and the next three
    const need = ids.slice(i, i + 4).filter(x => !(x in text)); if (!need.length) return;
    let on = true; texts(need).then(t => { if (on) setText(o => ({ ...o, ...Object.fromEntries(need.map(x => [x, t[x] ?? ''])) })); }, () => {}); return () => { on = false; };
  }, [i, ids, text]);
  useEffect(() => { if (!asked) box.current?.querySelector('article')?.focus({ preventScroll: true }); }, [i, asked]); // so the keys work at once
  const go = (m: 'saved' | 'skipped' | null) => { if (!j) return; past.current.push({ id: j.id, was: j.mark }); if (m) { set(j.id, m, false); setTally(t => ({ ...t, [m]: t[m] + 1 })); } setDrag(0); setI(i + 1); };
  const back = () => { const p = past.current.pop(); if (!p) return; const now = find(p.id)?.mark as keyof typeof tally | null; if (now !== p.was) { set(p.id, p.was, false); if (now) setTally(t => ({ ...t, [now]: Math.max(0, t[now] - 1) })); } setI(i - 1); };
  const applied = useRef<{ id: string; was: string | null } | null>(null); // once you answer "yes", go on
  useEffect(() => { if (j && j.mark === 'applied' && applied.current?.id === j.id) { past.current.push(applied.current); applied.current = null; setTally(t => ({ ...t, applied: t.applied + 1 })); setI(i + 1); } });
  const apply = () => { if (j) { applied.current = { id: j.id, was: j.mark }; site.apply(j); } };
  const key = (e: React.KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(SELECT|TEXTAREA|INPUT)$/.test((e.target as HTMLElement).tagName)) return;
    const f = ({ ArrowLeft: () => go('skipped'), ArrowRight: () => go('saved'), ArrowDown: () => go(null), z: back, Z: back } as Record<string, () => void>)[e.key] ?? (e.key === 'Enter' && !/^(BUTTON|A)$/.test((e.target as HTMLElement).tagName) ? apply : null);
    if (f && !e.repeat) { e.preventDefault(); f(); }
  };
  return <dialog ref={box} className="review" aria-label="Review one by one" onCancel={e => { e.preventDefault(); close(); }} onKeyDown={key}>
    <header><span>{end ? 'Finished' : `${i + 1} of ${ids.length}`}</span><div className="bar2"><i style={{ width: `${100 * Math.min(i, ids.length) / ids.length}%` }} /></div><button className="btn small" disabled={!i} onClick={back}><Icon n="undo" />Back</button><button className="btn small" onClick={close}><Icon n="close" />Close</button></header>
    {end || !j ? <div className="finish"><h2>{end ? 'All done' : 'This ad is no longer there'}</h2><p>{`Saved ${tally.saved}, applied ${tally.applied}, skipped ${tally.skipped}.`}</p>{end ? <button className="btn go" onClick={close}>Close</button> : <button className="btn" onClick={() => setI(i + 1)}>Next</button>}</div> : <>
      <article key={j.id} tabIndex={-1} style={drag ? { transform: `translateX(${drag}px) rotate(${drag / 40}deg)` } : undefined} className={drag > 90 ? 'willsave' : drag < -90 ? 'willskip' : ''}
        onPointerDown={e => { if (e.pointerType === 'touch') from.current = [e.clientX, e.clientY]; }} onPointerMove={e => { if (from.current) { const dx = e.clientX - from.current[0], dy = Math.abs(e.clientY - from.current[1]); setDrag(Math.abs(dx) > 12 && Math.abs(dx) > dy ? dx : 0); } }}
        onPointerUp={() => { if (from.current) { from.current = null; if (drag > 90) go('saved'); else if (drag < -90) go('skipped'); else setDrag(0); } }} onPointerCancel={() => { from.current = null; setDrag(0); }}>
        <h2>{j.title}</h2><p className="where">{meta(j)}{j.closes && <b className={j.closes <= inDays(3) ? 'soon' : ''}>{`, closes ${day(j.closes)}`}</b>}</p>
        <p><CvFlag a={site.of(j)} /></p><Brief j={j} />
        <div className="cardtext text">{!(j.id in text) ? 'Loading…' : text[j.id] ? blocks(text[j.id]).map((b, k) => b.kind === 'head' ? <h4 key={k}>{b.text}</h4> : <p key={k} className={b.kind}>{b.text}</p>) : 'The full text is only on the agency’s site. Press Apply to open it.'}</div>
      </article>
      {asked ? <Ask inside={j.id} /> : <footer><button className="btn" onClick={() => go('skipped')}><Icon n="skip" />Skip<kbd>←</kbd></button><button className="btn" onClick={() => go(null)}>Next<kbd>↓</kbd></button><button className="btn" onClick={() => go('saved')}><Icon n="save" />Save<kbd>→</kbd></button><button className="btn go" onClick={apply}><Icon n="sent" />Apply<kbd>Enter</kbd></button></footer>}</>}
  </dialog>;
}
