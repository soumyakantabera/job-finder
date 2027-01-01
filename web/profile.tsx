import { useRef, useState } from 'react';
import { advise, body, FIELDS, slotName, SLOTS, type Advice, type Cv, type ReadCv, type Slot } from '../shared/cv';
import type { Job } from '../shared/keywords';
import { cvFile, removeCv, uploadCv } from './data';
import { Icon } from './icon';

const pct = (n: number) => `${Math.round(n * 100)}%`;
async function download(slot: Slot, fail: (e: unknown) => void) {
  try { const f = await cvFile(slot); if (f.file) Object.assign(document.createElement('a'), { href: URL.createObjectURL(await (await fetch(f.file)).blob()), download: f.name }).click(); } catch (e) { fail(e); }
}

/** The coloured flag on an ad: full colour for an uploaded CV, outline while that CV is missing. */
export function CvFlag({ a }: { a: Advice }) {
  const s = a.best.slot;
  return <span className={`cv ${s.split('-')[0]}${a.uploaded ? '' : ' empty'}`} title={a.uploaded ? undefined : 'You have not uploaded this CV yet'}><Icon n="read" />Send {slotName(s)}{a.best.share !== null && <em>{a.best.share < .3 ? 'weak, ' : ''}{pct(a.best.share)} match</em>}{a.byTitle && <em>by title</em>}</span>;
}

export function CvPanel({ j, cvs, fail }: { j: Job; cvs: ReadCv[]; fail(e: unknown): void }) {
  const a = advise(j, cvs), b = a.best;
  return <section className="cvpanel"><h4>Which CV to send</h4>
    <p><CvFlag a={a} /> {a.uploaded && <button className="btn small" onClick={() => download(b.slot, fail)}><Icon n="download" />Download this CV</button>}</p>
    {!a.uploaded && <p>You have not uploaded this CV yet. Add it under Profile.{a.all[0] && ` The closest one you have is ${slotName(a.all[0].slot)}${a.all[0].share !== null ? `, ${pct(a.all[0].share)} match` : ''}.`}</p>}
    {a.uploaded && a.ideal !== b.slot && <p>A {slotName(a.ideal)} CV would fit better, but it is not uploaded.</p>}
    {a.byTitle && <p>This ad has too little text, so the choice comes from the job title.</p>}
    {b.has.length > 0 && <p><b>In the ad and in your CV:</b> {b.has.join(', ')}</p>}
    {b.lacks.length > 0 && a.uploaded && <p><b>In the ad, not in your CV:</b> {b.lacks.join(', ')}. Add one only if you have really done it.</p>}
    {a.uploaded && a.all.length > 1 && <p><b>Your other CVs:</b> {a.all.filter(f => f.slot !== b.slot).slice(0, 3).map(f => `${slotName(f.slot)}${f.share !== null ? ` ${pct(f.share)}` : ''}`).join(', ')}</p>}</section>;
}

export function Profile({ cvs, read, reload, fail }: { cvs: Cv[] | null; read: ReadCv[]; reload(): Promise<unknown>; fail(e: unknown, what: string): void }) {
  const [busy, setBusy] = useState<Slot | ''>(''), [asking, setAsking] = useState<Slot | ''>(''), [shown, setShown] = useState<Slot | ''>(''), pick = useRef<HTMLInputElement>(null), slot = useRef<Slot>('general-it');
  const add = async (f: File, s: Slot) => { setBusy(s); try { await uploadCv(s, f); await reload(); setShown(''); } catch (e) { fail(e, 'CV not saved'); } setBusy(''); };
  const drop = async (s: Slot) => { setAsking(''); setBusy(s); try { await removeCv(s); await reload(); } catch (e) { fail(e, 'CV not removed'); } setBusy(''); };
  return <>
    <h2 className="sub first">My CVs</h2>
    <p className="note">Upload a PDF or Word file for each type. The site reads the text and shows on every ad which CV to send. The percentage is how many of the ad’s skills and topics your CV also names, not your chance of getting the job. Your CVs stay in your own database, behind your passcode. Cloudflare converts the files to text.</p>
    <input ref={pick} type="file" hidden accept=".pdf,.docx,.odt,.md,.txt" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) add(f, slot.current); }} />
    {FIELDS.map(([f, name]) => <section className="box" key={f}><header><span className={`dot ${f}`} /><h2>{name}</h2></header><div className="slots">
      {SLOTS.filter(s => s.startsWith(`${f}-`)).map(s => { const c = cvs?.find(x => x.slot === s), r = read.find(x => x.slot === s), choose = () => { slot.current = s; pick.current?.click(); };
        return <div className="slot" key={s} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const x = e.dataTransfer.files[0]; if (x && !busy) add(x, s); }}>
          <b>{s.endsWith('it') ? 'Italian' : 'English'}</b>
          {busy === s ? <span className="hint" role="status">Reading the file…</span> : c ? <><span className="file">{c.name}</span>
            <span className="hint">added {new Date(c.added).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, {body(c.md).split(/\s+/).length} words, {r?.terms.size ?? 0} skills and topics found</span>
            <div className="links">{c.file ? <button className="btn small" onClick={() => download(s, e => fail(e, 'Not downloaded'))}><Icon n="download" />Download</button> : null}<button className="btn small" aria-expanded={shown === s} onClick={() => setShown(shown === s ? '' : s)}><Icon n={shown === s ? 'hide' : 'read'} />{shown === s ? 'Hide text' : 'Check text'}</button>
              <button className="btn small" onClick={choose}><Icon n="upload" />Replace</button>{asking === s ? <><button className="btn small danger" onClick={() => drop(s)}>Delete this CV</button><button className="btn small" onClick={() => setAsking('')}>Keep</button></> : <button className="btn small" onClick={() => setAsking(s)}><Icon n="close" />Delete</button>}</div>
            {shown === s && <div className="cvtext"><p><b>Found:</b> {[...(r?.terms ?? [])].join(', ') || 'nothing yet'}</p><pre>{body(c.md)}</pre></div>}</>
            : <><span className="hint">No CV yet. Choose a file or drop it here.</span><div className="links"><button className="btn small" disabled={!!busy || !cvs} onClick={choose}><Icon n="upload" />Upload</button></div></>}
        </div>; })}</div></section>)}
  </>;
}
