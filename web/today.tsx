import { useContext, type ReactNode } from 'react';
import { slotName } from '../shared/cv';
import type { Job } from '../shared/keywords';
import { day, inDays, Site, stageOf, toFollowUp, waiting } from './help';
import { Icon } from './icon';

const Line = ({ title, url, sub, children }: { title: string; url: string; sub: string; children: ReactNode }) => <div className="backup"><div><b><a href={url} target="_blank" rel="noopener noreferrer">{title}</a></b><span className="hint">{sub}</span></div><div className="askacts">{children}</div></div>;
const Box = ({ name, n, hint, children }: { name: string; n?: number; hint?: string; children: ReactNode }) => <section className="box"><header className="wrap"><h2>{name}</h2>{n !== undefined && <span className="n" style={{ margin: 0 }}>{n}</span>}{hint && <span className="hint">{hint}</span>}</header>{children}</section>;

/** The start page: what to do now, most urgent first. */
export function Today({ jobs, best, fresh, hasCvs, top, set, review, go }: { jobs: Job[]; best: Job[]; fresh: number; hasCvs: boolean; top: ReactNode; set(id: string, m: string | null): void; review(l: Job[]): void; go(t: 'new' | 'best' | 'saved' | 'applied' | 'profile'): void }) {
  const site = useContext(Site), applied = jobs.filter(j => j.mark === 'applied'), late = applied.filter(toFollowUp).sort((a, b) => waiting(b) - waiting(a)), talks = applied.filter(j => stageOf(j) === 'interview' || stageOf(j) === 'offer');
  const closing = jobs.filter(j => j.mark === 'saved' && !j.closedOn && j.closes && j.closes <= inDays(5)).sort((a, b) => a.closes!.localeCompare(b.closes!)), week = applied.filter(j => (j.markedOn ?? '') > inDays(-7)).length, open = applied.filter(j => stageOf(j) === 'sent').length;
  const facts = [week && `you applied to ${week} ${week === 1 ? 'job' : 'jobs'} in the last 7 days`, open && `${open} ${open === 1 ? 'waits' : 'wait'} for an answer`, talks.length && `${talks.length} in interview or offer`].filter(Boolean).join(', ');
  return <>
    <div className="hello"><div><h2>{best.length ? `${best.length} ${best.length === 1 ? 'job fits' : 'jobs fit'} you now` : 'Nothing new to check'}</h2><p>{facts ? `${facts[0].toUpperCase()}${facts.slice(1)}.` : 'Go through them one by one: skip, save or apply.'} {fresh > 0 && <button className="clear" onClick={() => go('new')}>{fresh.toLocaleString('en-GB')} new in the last 24 hours</button>}</p></div>
      {best.length > 0 && <button className="btn go big" onClick={() => review(best)}><Icon n="list" />Review one by one</button>}</div>
    {!hasCvs && <div className="note">Add your CVs under Profile, then every ad shows which one to send. <button className="clear" onClick={() => go('profile')}>Open Profile</button></div>}
    {site.pending.length > 0 && <Box name="Did you apply?" n={site.pending.length}>{site.pending.map(p => <div className="backup" key={p.id}><div><b>{p.title}</b>{p.cv && <span className="hint">CV: {slotName(p.cv)}</span>}</div><div className="askacts"><button className="btn small" onClick={() => site.answer(p.id, 'yes')}><Icon n="check" />Yes, applied</button><button className="btn small" onClick={() => site.answer(p.id, 'later')}><Icon n="save" />Save for later</button><button className="btn small" onClick={() => site.answer(p.id, 'no')}>No</button></div></div>)}</Box>}
    {closing.length > 0 && <Box name="Saved jobs closing soon" n={closing.length} hint="apply before they close">{closing.map(j => <Line key={j.id} title={j.title} url={j.url} sub={`closes ${day(j.closes!)}, ${[j.company, j.place].filter(Boolean).join(', ')}`}><button className="btn small go" onClick={() => site.apply(j)}><Icon n="sent" />Apply</button><button className="btn small" onClick={() => set(j.id, 'skipped')}><Icon n="skip" />Skip</button></Line>)}</Box>}
    {talks.length > 0 && <Box name="Interviews and offers" n={talks.length}>{talks.map(j => <Line key={j.id} title={j.title} url={j.url} sub={[stageOf(j) === 'offer' ? 'Offer' : 'Interview', j.company, j.place, j.app?.note].filter(Boolean).join(', ')}><button className="btn small" onClick={() => go('applied')}>Open in Applied</button></Line>)}</Box>}
    {late.length > 0 && <Box name="Follow up" n={late.length} hint="no answer for 10 days or more">{late.map(j => <Line key={j.id} title={j.title} url={j.url} sub={[`${waiting(j)} days without an answer`, j.company, j.place].filter(Boolean).join(', ')}><button className="btn small" onClick={() => site.track(j.id, { stage: 'sent' })}><Icon n="check" />I followed up</button><button className="btn small" onClick={() => site.track(j.id, { stage: 'rejected' })}>Rejected</button></Line>)}</Box>}
    {top}
    {best.length > 10 && <button className="btn" onClick={() => go('best')}>See all {best.length} under Best for you</button>}
  </>;
}
