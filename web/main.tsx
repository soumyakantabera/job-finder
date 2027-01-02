import { createRoot } from 'react-dom/client';
import { Component, useContext, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ARCHIVE_DAYS, CITIES, fromMain, MAIN, SMALL, CLEAR_DAYS, clearing, isInternship, periods, RADIUS_KM, ROLES, SOURCES, type App, type Job } from '../shared/keywords';
import { blocks, LEVEL_NAME, TOOLS, VERSION } from '../shared/text';
import { agencyReason, type Problem } from '../shared/errors';
import { load, mark, reread, problems, sortNext, loadCvs, saveApp, ServerError, runAds, nextStep, refreshNow, store, texts, PREVIEW, WrongPasscode, type Data, type Progress } from './data';
import { Icon, type IconName } from './icon';
import { advise, readCv, slotName, SLOTS, type Advice, type Cv } from '../shared/cv';
import { FACT_NAMES, TOPICS } from '../shared/topics';
import { Ask, Brief, Late, Notes, Review, Stage } from './apply';
import { brief, closest, day, distance, expOf, inDays, inLocal, old, sameKey, SEEN, Site, STAGES, stageOf, time, toFollowUp, type Pending, type Seen } from './help';
import { CvFlag, CvPanel, download as getCv, Profile } from './profile';
import { Loading, Refreshing } from './loading';
import { Today } from './today';
import './style.css';

type Tab = 'today' | 'home' | 'new' | 'best' | 'saved' | 'applied' | 'archive' | 'skipped' | 'indeed' | 'history' | 'profile';
const TABS: [Tab, string][] = [['today', 'Home'], ['new', 'New'], ['best', 'Best for you'], ['home', 'All jobs'], ['saved', 'Saved'], ['applied', 'Applied'], ['archive', 'Archive'], ['skipped', 'Skipped'], ['indeed', 'Indeed'], ['history', 'Refreshes'], ['profile', 'Profile']];
const TAB_ICON: Record<Tab, IconName> = { today: 'home', home: 'list', new: 'star', best: 'check', saved: 'save', applied: 'sent', archive: 'closed', skipped: 'skip', indeed: 'search', history: 'refresh', profile: 'user' };
// Your own lists ignore the filters, so a job you marked never seems to be missing.
const OWN: Tab[] = ['saved', 'applied', 'archive', 'skipped'];
// Interviews and offers stay under Applied, however old they are.
const inTab: Record<string, (j: Job) => boolean> = {
  new: j => inTab.home(j) && j.isNew, best: j => inTab.home(j) && isBest(j),
  home: j => !j.mark && !j.closedOn && new Date(j.firstSeen) >= clearing().last, // a mark, closing, or the two-week clearing takes an ad off Home
  saved: j => j.mark === 'saved' && !j.closedOn, applied: j => j.mark === 'applied' && !old(j), archive: j => j.mark === 'applied' && old(j), skipped: j => j.mark === 'skipped' && !j.closedOn,
};
const EMPTY: Record<string, string> = {
  home: 'No ads match these filters. Press Clear all to see everything again. Older ads are under Refreshes.',
  saved: 'Press Save on an ad to keep it here.', applied: `Press Apply on an ad: it opens the ad, downloads your CV and then asks if you applied. After ${ARCHIVE_DAYS} days it moves to Archive.`, archive: `Jobs you applied to more than ${ARCHIVE_DAYS} days ago move here, grouped by month, with their full text.`, skipped: 'Ads you skip go here.', new: 'Nothing new with these filters. The next refresh is from 6:00, or press Refresh.', best: 'No ads fit right now. Clear the filters, or look at All jobs.',
};
const score = (j: Job) => (j.isNew ? 3 : 0) + (j.junior && !isInternship(j) ? 4 : 0) + ({ none: 3, short: 2, plus: 1, some: -1, years: 0 }[j.nlp?.exp ?? 'years']) + (j.beginner ? 2 : 0) + (j.posted && j.posted >= inDays(-7) ? 2 : 0) - ((j.years ?? 0) >= 2 ? 3 : 0) - (j.fluentItalian ? 1 : 0) - (j.senior ? 6 : 0);
/** Junior work you can start now: little or no experience asked, no internship, no fluent Italian. */
const isBest = (j: Job) => (j.junior || !!j.beginner || j.nlp?.exp === 'none' || j.nlp?.exp === 'short') && !isInternship(j) && !j.senior && (j.years ?? 0) < 2 && !j.fluentItalian;
function kept<T>(key: string, start: T) {
  const [v, set] = useState<T>(() => { try { return JSON.parse(store.get(key)!) ?? start; } catch { return start; } });
  useEffect(() => store.set(key, JSON.stringify(v)), [key, v]);
  return [v, set] as const;
}
const flip = (list: string[], x: string) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
const USUAL = ROLES.filter(r => r.on).map(r => r.id);

const QUICK = ['Remote or hybrid', 'Part time', 'Temporary cover'];
const order: App['stage'][] = ['offer', 'interview', 'sent', 'rejected'];
const Row = memo(function Row({ j, set }: { j: Job; set(id: string, m: string | null): void }) {
  const [text, setText] = useState<string | null>(null), [open, setOpen] = useState(false), [copied, setCopied] = useState('');
  const cv = useContext(Site), mine = j.mark === 'applied', also = cv.also(j), far = distance(j);
  const details = () => { setOpen(!open); if (text === null) texts([j.id]).then(t => setText(t[j.id] || ''), e => setText(`Could not load the text: ${e.message}`)); };
  const copy = () => navigator.clipboard.writeText(`${j.title}\n${SOURCES[j.source]}, ${j.place}\n${j.url}\n\n${text}`).then(() => setCopied('Copied'), () => setCopied('Copy blocked: select the text'));
  return (
    <li className="job">
      <div><h3><a href={j.url} target="_blank" rel="noopener noreferrer">{j.title}</a></h3>
        {j.isNew && <span className="tag new">New</span>}{isInternship(j) ? <span className="tag intern">Internship</span> : j.junior && <span className="tag ok">Junior</span>}{j.english && <span className="tag">English ad</span>}
        {j.nlp?.exp === 'none' && !isInternship(j) && <span className="tag new">No experience needed</span>}{j.beginner && !isInternship(j) && <span className="tag new">Good for beginners</span>}{j.nlp?.exp === 'short' && !isInternship(j) && <span className="tag ok">Short experience</span>}{(j.years ?? 0) >= 1 && <span className={j.years! >= 2 ? 'tag warn' : 'tag'}>{j.years}+ {j.years === 1 ? 'year' : 'years'}</span>}{j.nlp?.exp === 'some' && <span className="tag">Experience asked</span>}{j.fluentItalian && <span className="tag warn">Strong Italian</span>}{j.senior && <span className="tag warn">Senior</span>}{j.protectedOnly && <span className="tag warn">L. 68/99 only</span>}
      </div>
      <div className="meta">
        <b>{j.place || 'Place not clear'}</b>{far && <span>{far}</span>}
        {j.pay && <b>{j.pay}</b>}{j.company && <b>{j.company}</b>}<span>{SOURCES[j.source]}</span>{j.contract && !(isInternship(j) && j.contract === 'Internship') && <span>{j.contract}</span>}
        {j.posted && <span>posted {day(j.posted)}</span>}
        {mine && j.markedOn && <b>applied {day(j.markedOn)}{j.app?.cv && ` with ${slotName(j.app.cv)}`}</b>}{also.length > 0 && <span>also in {[...new Set(also.map(x => x.place))].filter(x => x !== j.place).slice(0, 4).join(', ') || 'a second ad'}</span>}
        {j.closedOn ? <span>closed {day(j.closedOn)}</span> : j.closes && <span className={j.closes <= inDays(3) ? 'soon' : ''}>closes {day(j.closes)}</span>}
      </div>
      <div className="skills">{!mine && <CvFlag a={cv.of(j)} />}{j.nlp && <>{(j.nlp.facts ?? []).filter(f => QUICK.includes(f)).map(f => <span key={f}>{f}</span>)}{Object.entries(j.nlp.lang).map(([l, v]) => <span key={l} className={v === 'strong' ? 'hard' : ''}>{l}{LEVEL_NAME[v] && ` ${LEVEL_NAME[v]}`}</span>)}{j.nlp.tools.slice(0, 6).map(t => <span key={t}>{t}</span>)}</>}</div>
      <div className="acts">
        {mine ? <Stage j={j} /> : <><button className="btn small go" onClick={() => cv.apply(j)}><Icon n="sent" />Apply</button>
          {([['saved', 'Save', 'save'], ['skipped', 'Skip', 'skip']] as const).map(([m, n, icon]) => <button key={m} className="btn small" aria-pressed={j.mark === m} onClick={() => set(j.id, j.mark === m ? null : m)}><Icon n={icon} />{n}</button>)}</>}
        <button className="btn small" aria-expanded={open} onClick={details}><Icon n={open ? 'hide' : 'read'} />{open ? 'Hide' : 'Read'}</button>
      </div>
      {mine && <Late j={j} />}{mine && !open && j.app?.note && <p className="mynote">{j.app.note}</p>}
      {open && <div className="full">{mine ? <Notes j={j} set={set} /> : <p className="already">Applied somewhere else already? <button className="clear" onClick={() => { set(j.id, 'applied'); cv.track(j.id, { stage: 'sent' }); }}>Move to Applied</button></p>}<Brief j={j} />{also.length > 0 && <p><b>Same job, other ads:</b> {also.map(x => <a key={x.id} className="other" href={x.url} target="_blank" rel="noopener noreferrer">{x.place || SOURCES[x.source]}</a>)}</p>}{!mine && <CvPanel j={j} cvs={cv.read} fail={cv.fail} />}{text === null ? 'Loading…' : text ? <><button className="btn small" onClick={copy}><Icon n={copied === 'Copied' ? 'check' : 'copy'} />{copied || 'Copy ad for CV'}</button><div className="text">{blocks(text).map((b, i) => b.kind === 'head' ? <h4 key={i}>{b.text}</h4> : <p key={i} className={b.kind}>{b.text}</p>)}</div>{(j.source === 'jooble') && <p>{SOURCES[j.source]} gives only the start. Open the ad for the full text.</p>}</> : `${SOURCES[j.source]} shows the text only on its own site. Open the ad to read it.`}</div>}
    </li>);
});

const skillsOf = (j: Job) => [...Object.keys(j.nlp?.lang ?? {}), ...(j.nlp?.tools ?? []), ...(j.nlp?.topics ?? []), ...(j.nlp?.facts ?? [])];
type Search = { name: string; cities: string[]; roles: string[]; exps: string[]; sends: string[]; skills: string[]; agencies: string[]; q: string };
type Section = { id: string; name: string; hint?: string; icon?: IconName; jobs: Job[]; none?: string; first?: number };
function Group({ g, set }: { g: Section; set(id: string, m: string | null): void }) {
  const first = g.first ?? (g.icon ? 5 : 10), [max, setMax] = useState(first);
  return <section className={g.icon ? `box smart ${g.id}` : 'box'}><header>{g.icon && <Icon n={g.icon} />}<h2>{g.name}</h2><span className="n" style={{ margin: 0 }}>{g.jobs.length}</span>{g.hint && <span className="hint">{g.hint}</span>}</header>
    {g.jobs.length ? <ol>{g.jobs.slice(0, max).map(j => <Row key={j.id} j={j} set={set} />)}</ol> : <p className="none">{g.none}</p>}
    {g.jobs.length > max && <button className="more" onClick={() => setMax(max + 30)}><Icon n="more" />Show more ({g.jobs.length - max})</button>}</section>;
}

function Facet({ name, hint, on = 0, clear, most = Infinity, children }: { name: string; hint?: string; on?: number; clear?(): void; most?: number; children: ReactNode[] }) {
  const [all, setAll] = useState(false), max = all ? Infinity : Math.max(most, on), rest = children.length - max;
  return <fieldset className="facet"><legend>{name}{hint && <small>{hint}</small>}</legend>{on > 0 && clear && <button className="clear" aria-label={`Clear ${name}`} onClick={clear}>Clear</button>}
    {children.slice(0, max)}{(rest > 0 || (all && children.length > most)) && <button className="clear rest" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${rest} more`}</button>}</fieldset>;
}

const Opt = ({ on, flip: f, n, children }: { on: boolean; flip(): void; n?: number; children: ReactNode }) =>
  <label className={`opt${on ? " on" : n === 0 ? " zero" : ""}`}><input type="checkbox" checked={!!on} onChange={f} /><span>{children}</span>{n !== undefined && <em>{n}</em>}</label>;

const asProblem = (e: unknown, what = ''): string | Problem => (e instanceof ServerError ? { ...e.problem, title: what ? `${what}: ${e.problem.title.toLowerCase()}` : e.problem.title } : `${what ? `${what}: ` : ''}${(e as Error).message}`);
const ErrorNote = ({ e, close }: { e: string | Problem; close?: () => void }) => <div className="note err problem" role="alert"><div>{typeof e === 'string' ? e : <><b>Error {e.code}: {e.title}</b><span>Reason: {e.reason}</span><span>What to do: {e.fix}</span></>}</div>{close && <button className="btn small" onClick={close}>Close</button>}</div>;

function Problems() {
  const [list, setList] = useState(problems);
  return list.length ? <details className="box log"><summary>Recent problems <span className="n">{list.length}</span></summary>
    {list.map((p, i) => <div key={i} className="backup"><div><b>{time(p.at)}, error {p.code}: {p.title}</b><span className="hint">{p.what}. {p.reason} {p.fix}</span></div></div>)}
    <button className="more" onClick={() => { store.set('problems', '[]'); setList([]); }}>Clear this list</button></details> : null;
}

function App() {
  const [data, setData] = useState<Data | null>(null), [backup, setBackup] = useState<{ id: number; jobs: Job[] } | null>(null), [err, setErr] = useState<string | Problem>(''), [gate, setGate] = useState(!PREVIEW && !store.get('passcode')), [code, setCode] = useState(''), [opening, setOpening] = useState(false), [loaded, setLoaded] = useState(0), [result, setResult] = useState<number | null>(null);
  const [tab, setTab] = useState<Tab>('today'), [q, setQ] = useState(''), [prog, setProg] = useState<Progress | null>(null);
  const [cities, setCities] = kept<string[]>('pick.cities', []), [roles, setRoles] = kept<string[]>('pick.roles', []), [agencies, setAgencies] = kept<string[]>('pick.sources', []);
  const [group, setGroup] = kept('group', 'role'), [sort, setSort] = kept('sort', 'best');
  const [sortLeft, setSortLeft] = useState(0);
  const [hide, setHide] = kept<{ senior: boolean; protectedOnly: boolean; years: boolean; unclear: boolean; intern: boolean; other?: boolean }>('hide', { senior: true, protectedOnly: true, years: false, unclear: true, intern: false });
  const [skills, setSkills] = kept<string[]>('skills', []), [exps, setExps] = kept<string[]>('exps', []);
  const [sends, setSends] = kept<string[]>('pick.cvs', []), [cvs, setCvs] = useState<Cv[] | null>(null);
  const read = useMemo(() => (cvs ?? []).map(readCv), [cvs]);
  const [pending, setPending] = kept<Pending[]>('applying', []), [review, setReview] = useState<string[] | null>(null), [more, setMore] = useState(false);
  const [searches, setSearches] = kept<Search[]>('searches', []);
  const info = useMemo(() => { const seen = new WeakMap<Job, Advice>(); return { read, fail: (e: unknown) => setErr(asProblem(e, 'Not downloaded')), of: (j: Job) => { let a = seen.get(j); if (!a) seen.set(j, a = advise(j, read)); return a; } }; }, [read]);
  const reloadCvs = useCallback(() => loadCvs().then(setCvs), []);
  const loop = useRef(false), next = useRef<(() => Promise<Progress>) | null>(null), [undo, setUndo] = useState<{ id: string; title: string; was: string | null; now: string | null } | null>(null);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);

  useEffect(() => { if (result === null) return; const t = setTimeout(() => setResult(null), 10_000); return () => clearTimeout(t); }, [result]);

  const reload = useCallback(async () => {
    try { const d = await load(setLoaded); setData(d); setGate(false); setErr(''); return d; }
    catch (e) { if (e instanceof WrongPasscode) { setGate(true); if (store.get('passcode')) setErr('That passcode is not right.'); } else setErr(asProblem(e)); }
  }, []);
  // Moves the refresh forward while the page is open. If it is closed, the timer finishes the work.
  const run = useCallback(async (first: () => Promise<Progress>, quiet = false) => { // quiet: only the list is renewed, no refresh
    if (loop.current) { if (!quiet) next.current = first; return; } // a click while the list is renewed waits for it
    loop.current = true;
    let failed: string | Problem = '';
    try {
      for (let p = await first(); ; p = await nextStep()) {
        if (!p.running) break;
        if (!quiet) setProg(p);
        if (p.waiting) await new Promise(r => setTimeout(r, 20_000));
      }
    } catch (e) { failed = asProblem(e); }
    const d = await reload(); loop.current = false; setProg(null); if (!failed && d && !quiet) setResult(d.runs[0]?.added ?? 0);
    const f = next.current; next.current = null; if (f && !failed) { setProg({ running: true, did: '', agenciesLeft: 6, adsLeft: 0 }); run(f); }
    if (failed) setErr(typeof failed === 'string' ? failed : { ...failed, fix: `${failed.fix} The refresh goes on by itself every 5 minutes.` });
  }, [reload]);
  useEffect(() => { if (!PREVIEW && !store.get('passcode')) return; reload().then(d => { if (d && !PREVIEW && !d.stale && (d.building || (d.runs[0] && !d.runs[0].finished))) run(nextStep, !!d.runs[0]?.finished); }); }, [reload, run]);
  const open = !!data && !gate;
  useEffect(() => { if (open && !data?.stale) reloadCvs().catch(e => setErr(asProblem(e, 'CVs not loaded'))); }, [open, data?.stale, reloadCvs]);
  // After the text rules change, stored ads are processed again in small groups.
  const tidying = useRef(false);
  useEffect(() => {
    if (PREVIEW || prog || data?.stale || tidying.current || !data?.jobs.some(j => (j.nlp?.v ?? 0) < VERSION)) return;
    tidying.current = true;
    (async () => { try { for (let i = 0; i < 200 && (await reread()).left > 0; i++); await reload(); } catch { /* the timer finishes it */ } })();
  }, [data, prog, reload]);

  const sorting = useRef(false);
  useEffect(() => { // ads waiting for the AI
    if (PREVIEW || prog || sorting.current || !data?.toSort) return;
    sorting.current = true;
    (async () => { let paused = false; try { setSortLeft(data.toSort!); for (let i = 1; i < 600; i++) { const r = await sortNext(); setSortLeft(r.error ? 0 : r.left); if (r.error) { paused = true; break; } if (!r.left) break; } } catch { paused = true; /* the timer finishes it */ } setSortLeft(0); sorting.current = paused; await run(nextStep, true); })();
  }, [data, prog, run]);

  // The same job of one employer in several towns is one row. Saving, skipping or applying to one settles the others.
  const handled = useMemo(() => new Set((data?.jobs ?? []).filter(j => j.mark).map(sameKey).filter(k => k.includes('|'))), [data]);
  const twins = useMemo(() => { const m = new Map<string, Job[]>(); for (const j of data?.jobs ?? []) { const k = sameKey(j); if (k.includes('|') && !j.closedOn) m.set(k, [...(m.get(k) ?? []), j]); } return m; }, [data]);
  const once = (l: Job[]) => { const seen = new Set<string>(); return l.filter(j => { const k = sameKey(j); return !seen.has(k) && !!seen.add(k); }); };
  const size = (l: Job[]) => new Set(l.map(sameKey)).size;
  const clean = useMemo(() => { // without what you hide
    return (data?.jobs ?? []).filter(j => !(hide.senior && j.senior) && !(hide.protectedOnly && j.protectedOnly) && !(hide.years && (j.years ?? 0) >= 2) && !(hide.intern && isInternship(j))
      && !((hide.other ?? true) && j.other) && (!!j.mark || !handled.has(sameKey(j))));
  }, [data, hide, handled]);
  const base = useMemo(() => { const words = q.toLowerCase().split(/\s+/).filter(Boolean); return clean.filter(j => words.every(w => `${j.title} ${j.company} ${j.place} ${SOURCES[j.source]}`.toLowerCase().includes(w))); }, [clean, q]);
  const okSkill = (j: Job) => skills.every(s => skillsOf(j).includes(s)), okExp = (j: Job) => !exps.length || exps.includes(expOf(j)), okSend = (j: Job) => !sends.length || sends.includes(info.of(j).best.slot), okText = (j: Job) => okSkill(j) && okExp(j) && okSend(j);
  // In every group, nothing ticked means everything. Roles under "Other fields" show only when ticked.
  const shownRoles = roles.length ? roles : USUAL;
  const okCity = (j: Job) => (j.lat === null ? !hide.unclear && !cities.length : !cities.length || cities.some(c => c in j.near)), okRole = (j: Job) => j.roles.some(r => shownRoles.includes(r)), okAgency = (j: Job) => !agencies.length || agencies.includes(j.source);
  const found = (j: Job) => { const t = `${j.title} ${j.company} ${j.place} ${SOURCES[j.source]}`.toLowerCase(); return q.toLowerCase().split(/\s+/).every(w => t.includes(w)); };
  const pick = (t: Tab) => OWN.includes(t) ? (data?.jobs ?? []).filter(j => inTab[t](j) && found(j)) : base.filter(j => inTab[t](j) && okCity(j) && okRole(j) && okAgency(j) && okText(j));
  const count = (t: Tab) => size(pick(t)), mine = OWN.includes(tab);
  const here = inTab[tab] ? base.filter(inTab[tab]) : [];
  const bestScore = (j: Job) => score(j) + 3 * (info.of(j).best.share ?? .3); // here the CV counts too
  const daily = useMemo(() => (tab === 'today' ? once(clean.filter(j => inTab.best(j) && j.lat !== null && j.roles.some(x => USUAL.includes(x))).sort((a, b) => bestScore(b) - bestScore(a) || (b.posted ?? '').localeCompare(a.posted ?? ''))) : []), [clean, tab, info]);
  const groups = useMemo((): Section[] => {
    if (!inTab[tab]) return [];
    const fit = (j: Job) => (tab === 'best' ? bestScore(j) : score(j));
    const all = pick(tab).sort((a, b) =>
      (sort === 'closes' ? (a.closes ?? '9').localeCompare(b.closes ?? '9') : sort === 'best' ? fit(b) - fit(a) : 0) || (b.posted ?? '').localeCompare(a.posted ?? ''));
    let list = mine ? all : once(all);
    const smart: Section[] = [];
    if (tab === 'home' && all.length) { // each ad shows once, in the first section it fits
      const take = (x: Omit<Section, 'jobs'>, ok: (j: Job) => boolean, most = Infinity) => { const jobs = list.filter(ok).slice(0, most), ids = new Set(jobs.map(j => j.id)); list = list.filter(j => !ids.has(j.id)); if (jobs.length || x.none) smart.push({ ...x, jobs }); };
      take({ id: 'closing', name: 'Closing soon', hint: 'in the next 3 days', icon: 'history' }, j => !!j.closes && j.closes <= inDays(3));
    }
    if (tab === 'applied') return [{ id: 'late', name: 'Follow up', hint: 'no answer for 10 days or more', jobs: list.filter(toFollowUp) }, ...[...STAGES].sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([id, name]) => ({ id, name, jobs: list.filter(j => stageOf(j) === id && !toFollowUp(j)) }))].filter(g => g.jobs.length);
    if (tab === 'archive') {
      const months = [...new Set(list.map(j => j.markedOn!.slice(0, 7)))].sort().reverse();
      return months.map(m => ({ id: m, name: new Date(`${m}-15T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), jobs: list.filter(j => j.markedOn!.startsWith(m)) }));
    }
    if (tab === 'best') return list.length ? [{ id: 'all', name: 'Best first', hint: 'junior jobs with little or no experience asked, no internships, no fluent Italian', icon: 'check', jobs: list, first: 30 }] : [];
    // An ad shows once: under its first ticked role, or its closest ticked city.
    const key = (j: Job) => group === 'role' ? j.roles.find(r => shownRoles.includes(r)) ?? j.roles[0] : group === 'city' ? Object.entries(j.near).filter(([c]) => mine || !cities.length || cities.includes(c)).sort((a, b) => a[1] - b[1])[0]?.[0] ?? '' : group === 'agency' ? j.source : 'all';
    const names: [string, string][] = group === 'role' ? ROLES.map(r => [r.id, r.name]) : group === 'city' ? [...CITIES.map(c => [c.id, fromMain(c).km ? `${c.name}, ${fromMain(c).km} km from ${fromMain(c).city.name}` : c.name] as [string, string]), ['', 'Place not clear']] : group === 'agency' ? Object.entries(SOURCES) : [['all', 'All ads']];
    return [...smart, ...names.map(([id, name]) => ({ id, name, jobs: list.filter(j => key(j) === id) })).filter(g => g.jobs.length)];
  }, [data, q, base, tab, cities, roles, agencies, hide, sort, group, skills, exps, sends, info]);

  const jobs = useRef<Job[]>([]); jobs.current = [...(data?.jobs ?? []), ...(backup?.jobs ?? [])];
  const change = useCallback((j: Job, fields: Partial<Job>) => {
    const swap = (l: Job[]) => l.map(y => (y.id === j.id ? { ...y, ...fields } : y));
    setData(x => x && { ...x, jobs: x.jobs.some(y => y.id === j.id) ? swap(x.jobs) : [...x.jobs, { ...j, ...fields }] });
    setBackup(x => x && { ...x, jobs: swap(x.jobs) });
  }, []);
  const set = useCallback((id: string, m: string | null, again = true) => {
    const j = jobs.current.find(x => x.id === id);
    if (!j) return;
    const was = j.mark, on = j.markedOn;
    change(j, { mark: m, markedOn: m ? inDays(0) : null }); setUndo(again ? { id, title: j.title, was, now: m } : null);
    mark(id, m).catch(e => { change(j, { mark: was, markedOn: on }); setUndo(null); setErr(asProblem(e, 'Not saved')); });
  }, [change]);
  const track = useCallback((id: string, patch: Partial<App>) => {
    const j = jobs.current.find(x => x.id === id), was = j?.app ?? null;
    if (!j) return;
    change(j, { app: { ...(was ?? { stage: 'sent', note: '', cv: null, changed: '' }), ...patch, ...(patch.stage && { changed: inDays(0) }) } });
    saveApp(id, patch).catch(e => { change(j, { app: was }); setErr(asProblem(e, 'Not saved')); });
  }, [change]);
  const site = useMemo(() => ({ ...info, pending, track, also: (j: Job) => (twins.get(sameKey(j)) ?? []).filter(x => x.id !== j.id),
    apply: (j: Job) => {
      window.open(j.url, '_blank', 'noopener'); // first, so that the browser does not block it
      const b = info.of(j).best, cv = info.of(j).uploaded ? b.slot : null;
      if (cv) getCv(cv, info.fail);
      setPending(l => [...l.filter(x => x.id !== j.id), { id: j.id, title: j.title, cv }]);
    },
    answer: (id: string, a: 'yes' | 'later' | 'no') => {
      const p = pending.find(x => x.id === id); setPending(l => l.filter(x => x.id !== id));
      if (a !== 'no' && !jobs.current.some(j => j.id === id)) { // the ad has left the list meanwhile: save it all the same
        Promise.all([mark(id, a === 'yes' ? 'applied' : 'saved'), a === 'yes' && saveApp(id, { stage: 'sent', cv: p?.cv ?? null })]).then(reload, e => setErr(asProblem(e, 'Not saved'))); return;
      }
      if (a === 'yes') { set(id, 'applied'); track(id, { stage: 'sent', cv: p?.cv ?? null }); } else if (a === 'later') set(id, 'saved');
    } }), [info, pending, track, twins, set, reload]);
  const download = async (list: Job[], name: string, about: object = {}, step?: (n: number) => void) => {
    try {
      const t: Record<string, string> = {};
      for (let i = 0; i < list.length; i += 100) { step?.(i); Object.assign(t, await texts(list.slice(i, i + 100).map(j => j.id))); }
      const ads = list.map(j => ({ title: j.title, company: j.company, source: SOURCES[j.source], roles: j.roles.map(r => ROLES.find(x => x.id === r)?.name), place: j.place, kmFrom: Object.fromEntries(Object.entries(j.near).map(([c, km]) => [CITIES.find(x => x.id === c)?.name, km])),
        pay: j.pay, contract: j.contract, internship: isInternship(j), junior: j.junior, yearsAsked: j.years, experience: SEEN[expOf(j)], languages: j.nlp?.lang ?? {}, topics: j.nlp?.topics ?? [], facts: j.nlp?.facts ?? [], cvToSend: slotName(info.of(j).best.slot), tools: j.nlp?.tools ?? [], strongItalian: j.fluentItalian, found: inLocal(new Date(j.firstSeen)), posted: j.posted, closes: j.closes, closed: j.closedOn,
        status: j.mark ? `${j.mark[0].toUpperCase()}${j.mark.slice(1)}` : '', statusDate: j.markedOn, answer: j.mark === 'applied' ? stageOf(j) : '', notes: j.app?.note ?? '', cvSent: j.app?.cv ? slotName(j.app.cv) : '', url: j.url, text: t[j.id] ?? '' }));
      const url = URL.createObjectURL(new Blob([JSON.stringify({ ...about, exported: inLocal(new Date()), count: ads.length, ads }, null, 1)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: `jobs-${name}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { setErr(asProblem(e, 'Not downloaded')); }
  };

  if (gate) return <form className="gate" onSubmit={async e => { e.preventDefault(); if (opening || !code) return; setErr(''); setOpening(true); store.set('passcode', code); const d = await reload(); setOpening(false); if (d && d.runs[0] && !d.runs[0].finished) run(nextStep); }}>
    <h1>JobFinder by Soumyakanta Bera</h1><label htmlFor="code">Passcode</label><input id="code" type="password" autoComplete="current-password" value={code} disabled={opening} onChange={e => setCode(e.target.value)} /><button className="btn go" disabled={opening}><Icon n={opening ? 'refresh' : 'enter'} spin={opening} />{opening ? (loaded ? `Loading, ${loaded.toLocaleString('en-GB')} ads` : 'Checking the passcode…') : 'Open'}</button>{opening && <div className="track slide" aria-hidden="true"><i /></div>}{err && <ErrorNote e={err} />}</form>;

  const last = data?.runs.find(r => r.finished), fields = (on: boolean) => ROLES.filter(r => r.on === on).map(r =>
    <Opt key={r.id} on={roles.includes(r.id)} flip={() => setRoles(flip(roles, r.id))} n={tab === 'indeed' ? undefined : size(here.filter(j => okCity(j) && okAgency(j) && okText(j) && j.roles.includes(r.id)))}>{r.name}</Opt>);
  // Ads must have every ticked one.
  const wants = (name: string, names: string[], most: number) => { const mineNow = skills.filter(x => names.includes(x)); return <Facet name={name} hint={mineNow.length > 1 ? 'ads with all of them' : undefined} on={mineNow.length} clear={() => setSkills(skills.filter(x => !names.includes(x)))} most={most}>
    {names.map(s => ({ s, n: size(here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okText(j) && skillsOf(j).includes(s))) })).filter(x => x.n || skills.includes(x.s))
      .sort((a, b) => Number(skills.includes(b.s)) - Number(skills.includes(a.s)) || b.n - a.n).map(({ s, n }) => <Opt key={s} on={skills.includes(s)} flip={() => setSkills(flip(skills, s))} n={n}>{s}</Opt>)}</Facet>; };
  const picked: [string, () => void][] = tab === 'indeed' ? [] : [
    ...cities.map(c => [CITIES.find(x => x.id === c)?.name ?? c, () => setCities(flip(cities, c))] as [string, () => void]),
    ...roles.map(x => [ROLES.find(y => y.id === x)?.name ?? x, () => setRoles(flip(roles, x))] as [string, () => void]),
    ...exps.map(x => [SEEN[x as Seen], () => setExps(flip(exps, x))] as [string, () => void]),
    ...sends.map(x => [`CV: ${slotName(x)}`, () => setSends(flip(sends, x))] as [string, () => void]),
    ...skills.map(x => [x, () => setSkills(flip(skills, x))] as [string, () => void]),
    ...agencies.map(x => [SOURCES[x], () => setAgencies(flip(agencies, x))] as [string, () => void]),
  ];
  const now: Search = { name: picked.map(x => x[0]).concat(q.trim() ? `“${q.trim()}”` : []).join(', '), cities, roles, exps, sends, skills, agencies, q: q.trim() };
  const openSearch = (x: Search) => { setCities(x.cities); setRoles(x.roles); setExps(x.exps); setSends(x.sends); setSkills(x.skills); setAgencies(x.agencies); setQ(x.q); setTab('home'); };
  const passes = (x: Search) => (j: Job) => inTab.home(j) && (!x.cities.length || x.cities.some(c => c in j.near)) && j.roles.some(y => (x.roles.length ? x.roles : USUAL).includes(y)) && (!x.exps.length || x.exps.includes(expOf(j))) && (!x.sends.length || x.sends.includes(info.of(j).best.slot))
    && x.skills.every(y => skillsOf(j).includes(y)) && (!x.agencies.length || x.agencies.includes(j.source)) && x.q.toLowerCase().split(/\s+/).every(w => `${j.title} ${j.company} ${j.place} ${SOURCES[j.source]}`.toLowerCase().includes(w)) && (j.lat !== null || !hide.unclear);
  const shelf = searches.length > 0 && <div className="picked"><span>My searches</span>{searches.map(x => { const l = clean.filter(passes(x)), fresh = size(l.filter(j => j.isNew)); return <span key={x.name} className="chip two"><button onClick={() => openSearch(x)}>{x.name} <em>{size(l)}{fresh > 0 && `, ${fresh} new`}</em></button><button aria-label={`Delete search ${x.name}`} onClick={() => setSearches(searches.filter(y => y.name !== x.name))}><Icon n="close" /></button></span>; })}</div>;
  const clearAll = () => { setCities([]); setRoles([]); setExps([]); setSkills([]); setSends([]); setAgencies([]); setQ(''); };
  const total0 = size((inTab[tab] ? clean.filter(inTab[tab]) : []).filter(j => j.roles.some(x => USUAL.includes(x)) && (j.lat !== null || !hide.unclear)));
  return <Site.Provider value={site}>
    <div className="top"><div>
      <h1>JobFinder by Soumyakanta Bera</h1>
      <span className="status" role="status">{PREVIEW ? `Preview with real ads, read ${last ? time(last.finished!) : ''}` : prog ? '' : sortLeft > 0 ? `AI is sorting the ads, ${sortLeft.toLocaleString('en-GB')} left` : last ? `Last refresh ${time(last.finished!)}` : data ? 'Not refreshed yet' : err ? 'Not loaded' : 'Loading…'}</span>
      <button className="btn go" disabled={PREVIEW || !!prog || !data || data.stale} title={PREVIEW ? 'Works after you put the site online' : undefined} onClick={() => { setProg({ running: true, did: '', agenciesLeft: 6, adsLeft: 0 }); run(refreshNow); }}><Icon n="refresh" spin={!!prog} />{prog ? 'Refreshing…' : 'Refresh'}</button>
    </div>
      <div className="tabs" role="tablist">{TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon n={TAB_ICON[id]} />{name}{data && inTab[id] && <span className="n">{count(id)}</span>}</button>)}</div>
    </div>
    {prog && <Refreshing p={prog} />}
    {data?.stale && <div className="stale" role="status"><div><Icon n="history" /><span><b>Showing your last saved list.</b> Today’s free database limit is reached. Saving, applying and refreshing work again at {resetAt()}.</span></div></div>}
    <div className={mine || tab === 'today' || tab === 'history' || tab === 'profile' ? 'page wide' : 'page'}>
      {!mine && tab !== 'today' && tab !== 'history' && tab !== 'profile' && <details className="side" open={matchMedia('(min-width:861px)').matches}><summary>Filters{picked.length > 0 && <span className="n">{picked.length}</span>}</summary>
        <p className="tip">Nothing ticked shows everything. Tick to see only those ads.</p>
        {tab !== 'indeed' && <Facet name={`Cities, ${RADIUS_KM} km around`} on={cities.length} clear={() => setCities([])}>
          {[...MAIN, ...[...SMALL].sort((a, b) => fromMain(a).km - fromMain(b).km)].map(c => { const m = fromMain(c); return <Opt key={c.id} on={cities.includes(c.id)} flip={() => setCities(flip(cities, c.id))} n={size(here.filter(j => okRole(j) && okAgency(j) && okText(j) && c.id in j.near))}>{c.name}{m.km > 0 && <small>{m.km} km from {m.city.name}</small>}</Opt>; })}</Facet>}
        <Facet name="Roles" on={roles.length} clear={() => setRoles([])}>{fields(true)}</Facet>
        <Facet name="Other fields" hint="shown only when ticked">{fields(false)}</Facet>
        {tab !== 'indeed' && <>
          <Facet name="Experience" on={exps.length} clear={() => setExps([])}>
            {(Object.keys(SEEN) as Seen[]).map(e => <Opt key={e} on={exps.includes(e)} flip={() => setExps(flip(exps, e))} n={size(here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okSkill(j) && okSend(j) && expOf(j) === e))}>{SEEN[e]}</Opt>)}</Facet>
          <Facet name="CV to send" on={sends.length} clear={() => setSends([])}>
            {SLOTS.map(x => <Opt key={x} on={sends.includes(x)} flip={() => setSends(flip(sends, x))} n={size(here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okSkill(j) && okExp(j) && info.of(j).best.slot === x))}>{slotName(x)}</Opt>)}</Facet>
          {wants('Work topics', TOPICS.map(t => t.name), 6)}
          {wants('Languages and tools', ['English', 'German', 'French', 'Spanish', ...TOOLS.map(t => t[0])], 6)}
          {wants('Good to know', FACT_NAMES, 7)}
          <Facet name="Sources" on={agencies.length} clear={() => setAgencies([])}>
            {Object.entries(SOURCES).filter(([id]) => agencies.includes(id) || !data?.noKey.includes(id)).map(([id, n]) => <Opt key={id} on={agencies.includes(id)} flip={() => setAgencies(flip(agencies, id))} n={size(here.filter(j => okCity(j) && okRole(j) && okText(j) && j.source === id))}>{n}</Opt>)}</Facet>
          <Facet name="Hide these ads" hint="ticked ads are left out">
            {([['intern', 'Internships'], ['senior', 'Senior and manager'], ['years', '2 or more years asked'], ['protectedOnly', 'Protected categories only'], ['unclear', 'Place not clear'], ['other', 'Not in these fields (AI)']] as const).map(([k, n]) => <Opt key={k} on={hide[k] ?? true} flip={() => setHide({ ...hide, [k]: !(hide[k] ?? true) })}>{n}</Opt>)}</Facet>
        </>}
      </details>}
      <main>
        {err && <ErrorNote e={err} close={() => setErr('')} />}
        {tab === 'today' ? (data ? <Today jobs={data.jobs} best={daily} fresh={size(clean.filter(j => inTab.new(j) && j.roles.some(x => USUAL.includes(x)) && j.lat !== null))} hasCvs={!cvs || cvs.length > 0} set={set} review={l => setReview(l.map(j => j.id))} go={setTab}
          top={<>{shelf}{daily.length > 0 && <Group g={{ id: 'daily', name: 'Top 10 for today', hint: 'junior jobs that fit your CVs best', icon: 'star', jobs: daily.slice(0, 10), first: 10 }} set={set} />}</>} /> : !err && <Loading n={loaded} />) : tab === 'indeed' ? <Indeed cities={cities} roles={shownRoles} /> : tab === 'profile' ? <Profile cvs={cvs} read={read} reload={reloadCvs} fail={(e, what) => setErr(asProblem(e, what))} /> : tab === 'history' ? <History data={data} backup={backup} setBackup={setBackup} set={set} download={download} fail={setErr} /> : <>
          <div className="bar">
            <input id="search" type="search" aria-label="Search title, town or agency" placeholder="Search title, town or agency" value={q} onChange={e => setQ(e.target.value)} />
            {tab !== 'best' && tab !== 'applied' && tab !== 'archive' && <select id="group" aria-label="Group by" value={group} onChange={e => setGroup(e.target.value)}><option value="role">Group by role</option><option value="city">Group by city</option><option value="agency">Group by source</option><option value="none">No groups</option></select>}
            {tab !== 'applied' && tab !== 'archive' && groups.length > 0 && <button className="btn" onClick={() => setReview([...new Set(groups.flatMap(g => g.jobs.map(j => j.id)))])}><Icon n="list" />Review one by one</button>}
            <select id="sort" aria-label="Order" value={sort} onChange={e => setSort(e.target.value)}><option value="best">Best match</option><option value="new">Newest</option><option value="closes">Closing soon</option></select>
          </div>
          {!mine && shelf}
          {!mine && data && (picked.length > 0 || q.trim()) && <div className="picked"><span><b>{count(tab).toLocaleString('en-GB')}</b> of {total0.toLocaleString('en-GB')} ads</span>
            {picked.map(([name, drop]) => <button key={name} className="chip" aria-label={`Remove filter ${name}`} onClick={drop}>{name}<Icon n="close" /></button>)}<button className="clear" onClick={clearAll}>Clear all</button>{now.name && !searches.some(x => x.name === now.name) && <button className="clear" onClick={() => setSearches([...searches, now])}>Save this search</button>}</div>}
          {!data && !err && <Loading n={loaded} />}
          {groups.map(g => <Group key={`${tab}${group}${g.id}`} g={g} set={set} />)}
          {data && !groups.length && <div className="box empty">{tab === 'home' && data.runs.length === 1 && !data.runs[0].finished ? 'Reading the agencies for the first time. Ads appear here in a few minutes, while this page stays open.' : data.runs.length ? EMPTY[tab] : 'No ads yet. Press Refresh to read the agencies. The first time takes a while.'}</div>}
          {tab === 'home' && data && <p className="foot">This list clears every {CLEAR_DAYS / 7} weeks. Next: {day(inLocal(clearing().next))}. Cleared ads stay under Refreshes.</p>}
          {!PREVIEW && groups.length > 0 && <button className="btn" onClick={() => download(groups.flatMap(g => g.jobs), `${tab}-${inDays(0)}`)}><Icon n="download" />Download these ads with full text</button>}
        </>}
      </main>
    </div>
    {review && <Review ids={review} find={id => jobs.current.find(j => j.id === id)} set={set} close={() => setReview(null)} />}
    <nav className="nav" aria-label="Main">{([['today', 'Home'], ['best', 'Best'], ['saved', 'Saved'], ['applied', 'Applied']] as [Tab, string][]).map(([id, n]) => <button key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => { setTab(id); setMore(false); scrollTo(0, 0); }}><Icon n={TAB_ICON[id]} />{n}</button>)}
      <button aria-expanded={more} aria-current={!more && !['today', 'best', 'saved', 'applied'].includes(tab) ? 'page' : undefined} onClick={() => setMore(!more)}><Icon n="list" />More</button></nav>
    {more && <div className="sheet" onClick={() => setMore(false)}><div>{TABS.filter(([id]) => !['today', 'best', 'saved', 'applied'].includes(id)).map(([id, n]) => <button key={id} onClick={() => { setTab(id); scrollTo(0, 0); }}><Icon n={TAB_ICON[id]} />{n}{data && inTab[id] && <span className="n">{count(id)}</span>}</button>)}</div></div>}
    {!review && data && <Ask />}
    <div className="toast" role="status">{!undo && result !== null && <div><span>{result ? `Refresh finished: ${result.toLocaleString('en-GB')} new ${result === 1 ? 'ad' : 'ads'}` : 'Refresh finished: nothing new'}</span><button className="btn small" onClick={() => { if (result) setTab('new'); setResult(null); }}>{result ? 'Show' : 'OK'}</button></div>}{undo && <div><span>{undo.now ? `Moved to ${undo.now[0].toUpperCase()}${undo.now.slice(1)}` : 'Back in the list'}: {undo.title}</span><button className="btn small" onClick={() => set(undo.id, undo.was, false)}><Icon n="undo" />Undo</button></div>}</div>
  </Site.Provider>;
}

function Indeed({ cities, roles }: { cities: string[]; roles: string[] }) {
  const [pick, setPick] = useState<string>(cities[0] ?? 'milano'), city = CITIES.find(c => c.id === pick)!;
  const link = (k: string) => `https://it.indeed.com/jobs?${new URLSearchParams({ q: k, l: city.it, radius: String(RADIUS_KM), fromage: '7', sort: 'date' })}`;
  return <>
    <p className="note">Indeed does not let other sites copy its ads. These links open the search on Indeed: {RADIUS_KM} km, last 7 days.</p>
    <div className="bar"><select id="indeed-city" aria-label="City" value={pick} onChange={e => setPick(e.target.value)}>{CITIES.map(c => <option key={c.id} value={c.id}>{c.name}{fromMain(c).km > 0 && `, ${fromMain(c).km} km from ${fromMain(c).city.name}`}</option>)}</select></div>
    {ROLES.filter(r => roles.includes(r.id)).map(r => <section className="box" key={r.id}><header><h2>{r.name}</h2></header><div className="links">{r.search.map(k =>
      <a key={k} target="_blank" rel="noopener noreferrer" href={link(k)}>{k}</a>)}</div></section>)}
  </>;
}

const dayMonth = (d: Date, year = false) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(year && { year: 'numeric' }) });
function Backups({ data, download, fail }: { data: Data; download(l: Job[], name: string, about?: object, step?: (n: number) => void): Promise<void>; fail(m: string | Problem): void }) {
  const [busy, setBusy] = useState(''), [note, setNote] = useState('');
  const list = periods().map(p => ({ ...p, name: `${inLocal(p.from)}-to-${inLocal(p.lastDay)}`, runs: data.runs.filter(r => new Date(r.started) >= p.from && new Date(r.started) < p.to) })).filter(p => p.runs.length);
  const get = async (p: (typeof list)[number]) => {
    setBusy(p.name); setNote('Collecting ads…');
    try {
      const ads: Job[] = [];
      for (const r of [...p.runs].reverse()) if (r.added !== 0) ads.push(...await runAds(r.id));
      await download(ads, p.name, { period: { from: inLocal(p.from), to: inLocal(p.lastDay) } }, n => setNote(`${n} of ${ads.length} ads…`));
    } catch (e) { fail(asProblem(e, 'Not downloaded')); }
    setBusy('');
  };
  return <section className="box"><header className="wrap"><h2>Backups</h2><span className="hint">one file for each {CLEAR_DAYS / 7} weeks, Monday to Sunday, all ads with full text and your Saved, Applied or Skipped status</span></header>
    {list.map(p => { const now = p.to > new Date(), live = p.runs.some(r => !r.finished), n = p.runs.reduce((a, r) => a + (r.added ?? data.jobs.filter(j => j.run === r.id).length), 0);
      return <div className="backup" key={p.name}><div><b>{dayMonth(p.from, p.from.getFullYear() !== p.lastDay.getFullYear())} to {dayMonth(p.lastDay, true)}</b><span className="hint">{n.toLocaleString('en-GB')} ads{live ? ' so far, a refresh is running' : ''}. {now ? `Growing until ${dayMonth(p.lastDay)}` : p.from >= clearing().last ? `Finished. Its ads stay in your lists until ${dayMonth(clearing().next)}` : 'Finished and cleared from your lists'}</span></div>
        <button className="btn" disabled={!!busy || PREVIEW} title={PREVIEW ? 'Works on your own site' : undefined} onClick={() => get(p)}><Icon n={busy === p.name ? 'refresh' : 'download'} spin={busy === p.name} />{busy === p.name ? note : 'Download JSON'}</button></div>; })}
    {!list.length && <p className="none">The first backup appears after the first refresh.</p>}</section>;
}

type Backup = { id: number; jobs: Job[] } | null;
/** The free database limits start again at midnight UTC. */
const resetAt = () => { const d = new Date(); d.setUTCHours(24, 0, 0, 0); return d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' }); };
function Usage({ list }: { list: NonNullable<Data['usage']> }) {
  const day = new Date().toISOString().slice(0, 10), now = list.find(u => u.day === day) ?? { day, reads: 0, writes: 0 };
  const share = (n: number, of: number) => 100 * n / of, pct = Math.max(share(now.reads, 5e6), share(now.writes, 1e5)), say = (p: number) => (p > 0 && p < 1 ? 'under 1' : String(Math.round(p))), high = pct >= 70;
  const rows: [string, number, number][] = [['Read', now.reads, 5e6], ['Written', now.writes, 1e5]];
  return <section className="box usage"><header className="wrap"><h2>Free database use today</h2><span className="hint">starts again at {resetAt()}</span></header>
    {high && <p className="note err"><b>{say(pct)}% of today’s free limit is used.</b> Avoid more refreshes until {resetAt()}. Your ads stay visible either way.</p>}
    {rows.map(([name, n, of]) => <div key={name} className="use"><b>{name}</b><div className="track" role="progressbar" aria-label={`${name} today`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share(n, of))}><i className={share(n, of) >= 70 ? 'high' : ''} style={{ width: `${Math.min(100, Math.max(1, share(n, of)))}%` }} /></div><span className="hint">{n.toLocaleString('en-GB')} of {of.toLocaleString('en-GB')} rows, {say(share(n, of))}%</span></div>)}
    {list.length > 1 && <details><summary>Last days</summary>{list.filter(u => u.day !== day).map(u => <p key={u.day} className="hint">{new Date(u.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'long' })}: {u.reads.toLocaleString('en-GB')} read ({say(share(u.reads, 5e6))}%), {u.writes.toLocaleString('en-GB')} written ({say(share(u.writes, 1e5))}%)</p>)}</details>}</section>;
}
function History({ data, backup, setBackup, set, download, fail }: { data: Data | null; backup: Backup; setBackup(b: Backup): void; set(id: string, m: string | null): void; download(l: Job[], name: string, about?: object, step?: (n: number) => void): Promise<void>; fail(m: string | Problem): void }) {
  const [busy, setBusy] = useState(0), bad = data?.feeds.filter(f => f.error) ?? [], last = clearing().last;
  const open = (id: number) => { if (backup?.id === id) return setBackup(null); setBusy(id); runAds(id).then(jobs => setBackup({ id, jobs }), e => fail(asProblem(e, 'Backup not loaded'))).finally(() => setBusy(0)); };
  return <>
    <p className="note">The site refreshes once a day, from 6:00 Italian time. Your job lists empty every {CLEAR_DAYS / 7} weeks, next on {dayMonth(clearing().next)}. Nothing is deleted: every ad stays here.</p>
    {bad.map(f => <p key={f.source} className="note err"><b>{SOURCES[f.source]} ({f.error}):</b> {agencyReason(f.error!)}. Its ads may be out of date. The site tries again at the next refresh.</p>)}
    {data?.noKey.map(s => <p key={s} className="note">{SOURCES[s]} is off because it has no key yet. The README shows how to add one.</p>)}
    {data?.usage && <Usage list={data.usage} />}
    {data && <Backups data={data} download={download} fail={fail} />}
    <h2 className="sub">Refresh by refresh</h2>
    {data?.runs.map(r => {
      const on = backup?.id === r.id, when = new Date(r.started).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
      const groups = on ? ROLES.map(x => ({ id: x.id, name: x.name, jobs: backup.jobs.filter(j => j.roles[0] === x.id) })).filter(g => g.jobs.length) : [];
      return <section key={r.id} className="run"><div className="box"><header><h2>{when}</h2><span className="hint">{r.finished ? `${r.added} new, ${r.closed} closed` : `Running, ${data.jobs.filter(j => j.run === r.id).length} ads so far`}, {r.kind === 'daily' ? 'daily refresh' : 'Refresh button'}{new Date(r.started) < last ? ', cleared from Home' : ''}</span>
        {(r.added !== 0) && <button className="btn small" aria-expanded={on} disabled={!!busy} onClick={() => open(r.id)}><Icon n={on ? 'hide' : 'closed'} />{busy === r.id ? 'Loading…' : on ? 'Close' : 'Open ads'}</button>}</header></div>
        {on && <div className="inside">{!PREVIEW && <p><button className="btn" onClick={() => download(backup.jobs, r.started.slice(0, 10))}><Icon n="download" />Download this refresh with full text</button></p>}
          {groups.map(g => <Group key={g.id} g={g} set={set} />)}{!groups.length && <div className="box empty">No ads here.</div>}</div>}
      </section>;
    })}
    <Problems />
  </>;
}

/** If something unexpected happens, say so instead of showing an empty page. */
class Safe extends Component<{ children: ReactNode }, { e: Error | null }> {
  state = { e: null as Error | null };
  static getDerivedStateFromError(e: Error) { return { e }; }
  render() { return this.state.e ? <div className="page wide"><ErrorNote e={{ code: 'PAGE', title: 'The page could not be shown', reason: this.state.e.message, fix: 'Press Ctrl + F5. If it comes back, send a screenshot to Claude. Your data is safe.' }} /></div> : this.props.children; }
}

createRoot(document.getElementById('root')!).render(<Safe><App /></Safe>);
