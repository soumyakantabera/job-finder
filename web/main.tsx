import { createRoot } from 'react-dom/client';
import { Component, createContext, useContext, memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ARCHIVE_DAYS, CITIES, CLEAR_DAYS, clearing, isInternship, periods, RADIUS_KM, ROLES, SOURCES, type Job } from '../shared/keywords';
import { blocks, EXP_NAME, LEVEL_NAME, TOOLS, VERSION, type Exp } from '../shared/text';
import { agencyReason, type Problem } from '../shared/errors';
import { load, mark, reread, problems, sortNext, loadCvs, ServerError, runAds, nextStep, refreshNow, store, texts, PREVIEW, WrongPasscode, type Data, type Progress } from './data';
import { Icon, type IconName } from './icon';
import { advise, readCv, slotName, SLOTS, type Advice, type Cv, type ReadCv } from '../shared/cv';
import { FACT_NAMES, TOPICS } from '../shared/topics';
import { CvFlag, CvPanel, Profile } from './profile';
import './style.css';

const CvInfo = createContext<{ read: ReadCv[]; of(j: Job): Advice; fail(e: unknown): void }>({ read: [], of: j => advise(j, []), fail() {} });

type Tab = 'home' | 'new' | 'best' | 'saved' | 'applied' | 'archive' | 'skipped' | 'indeed' | 'history' | 'profile';
const TABS: [Tab, string][] = [['home', 'Home'], ['new', 'New'], ['best', 'Best for you'], ['saved', 'Saved'], ['applied', 'Applied'], ['archive', 'Archive'], ['skipped', 'Skipped'], ['indeed', 'Indeed'], ['history', 'Refreshes'], ['profile', 'Profile']];
const TAB_ICON: Record<Tab, IconName> = { home: 'home', new: 'star', best: 'check', saved: 'save', applied: 'sent', archive: 'closed', skipped: 'skip', indeed: 'search', history: 'refresh', profile: 'user' };
const old = (j: Job) => !!j.markedOn && j.markedOn < inDays(-ARCHIVE_DAYS);
// Your own lists ignore the filters, so a job you marked never seems to be missing.
const OWN: Tab[] = ['saved', 'applied', 'archive', 'skipped'];
const inTab: Record<string, (j: Job) => boolean> = {
  new: j => inTab.home(j) && j.isNew, best: j => inTab.home(j) && isBest(j),
  home: j => !j.mark && !j.closedOn && new Date(j.firstSeen) >= clearing().last, // a mark, closing, or the two-week clearing takes an ad off Home
  saved: j => j.mark === 'saved' && !j.closedOn, applied: j => j.mark === 'applied' && !old(j), archive: j => j.mark === 'applied' && old(j), skipped: j => j.mark === 'skipped' && !j.closedOn,
};
const EMPTY: Record<string, string> = {
  home: 'No ads match these filters. Press Clear all to see everything again. Older ads are under Refreshes.',
  saved: 'Press Save on an ad to keep it here.', applied: `Press Applied on an ad after you send your CV. After ${ARCHIVE_DAYS} days it moves to Archive.`, archive: `Jobs you applied to more than ${ARCHIVE_DAYS} days ago move here, grouped by month, with their full text.`, skipped: 'Ads you skip go here.', new: 'Nothing new with these filters. The next refresh is from 6:00, or press Refresh.', best: 'No ads fit right now. Clear the filters, or look at Home.',
};
const pad = (n: number) => String(n).padStart(2, '0');
const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const inLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const score = (j: Job) => (j.isNew ? 3 : 0) + (j.junior && !isInternship(j) ? 4 : 0) + ({ none: 3, short: 2, plus: 1, some: -1, years: 0 }[j.nlp?.exp ?? 'years']) + (j.beginner ? 2 : 0) + (j.posted && j.posted >= inDays(-7) ? 2 : 0) - ((j.years ?? 0) >= 2 ? 3 : 0) - (j.fluentItalian ? 1 : 0) - (j.senior ? 6 : 0);
/** Junior work you can start now: little or no experience asked, no internship, no fluent Italian. */
const isBest = (j: Job) => (j.junior || !!j.beginner || j.nlp?.exp === 'none' || j.nlp?.exp === 'short') && !isInternship(j) && !j.senior && (j.years ?? 0) < 2 && !j.fluentItalian;
const closest = (j: Job) => Object.entries(j.near).sort((a, b) => a[1] - b[1])[0];

function kept<T>(key: string, start: T) {
  const [v, set] = useState<T>(() => { try { return JSON.parse(store.get(key)!) ?? start; } catch { return start; } });
  useEffect(() => store.set(key, JSON.stringify(v)), [key, v]);
  return [v, set] as const;
}
const flip = (list: string[], x: string) => (list.includes(x) ? list.filter(y => y !== x) : [...list, x]);
const USUAL = ROLES.filter(r => r.on).map(r => r.id);

type Seen = Exp | 'open' | 'unknown';
const SEEN: Record<Seen, string> = { none: EXP_NAME.none, open: 'Good for beginners (AI)', short: EXP_NAME.short, plus: EXP_NAME.plus, some: EXP_NAME.some, years: EXP_NAME.years, unknown: EXP_NAME.unknown };
const QUICK = ['Remote or hybrid', 'Part time', 'Temporary cover'];
const Row = memo(function Row({ j, set }: { j: Job; set(id: string, m: string | null): void }) {
  const [text, setText] = useState<string | null>(null), [open, setOpen] = useState(false), [copied, setCopied] = useState('');
  const cv = useContext(CvInfo), c = closest(j), city = CITIES.find(x => x.id === c?.[0]);
  const details = () => { setOpen(!open); if (text === null) texts([j.id]).then(t => setText(t[j.id] || ''), e => setText(`Could not load the text: ${e.message}`)); };
  const copy = () => navigator.clipboard.writeText(`${j.title}\n${SOURCES[j.source]}, ${j.place}\n${j.url}\n\n${text}`).then(() => setCopied('Copied'), () => setCopied('Copy blocked: select the text'));
  return (
    <li className="job">
      <div><h3><a href={j.url} target="_blank" rel="noopener noreferrer">{j.title}</a></h3>
        {j.isNew && <span className="tag new">New</span>}{isInternship(j) ? <span className="tag intern">Internship</span> : j.junior && <span className="tag ok">Junior</span>}{j.english && <span className="tag">English ad</span>}
        {j.nlp?.exp === 'none' && !isInternship(j) && <span className="tag new">No experience needed</span>}{j.beginner && !isInternship(j) && <span className="tag new">Good for beginners</span>}{j.nlp?.exp === 'short' && !isInternship(j) && <span className="tag ok">Short experience</span>}{(j.years ?? 0) >= 1 && <span className={j.years! >= 2 ? 'tag warn' : 'tag'}>{j.years}+ {j.years === 1 ? 'year' : 'years'}</span>}{j.nlp?.exp === 'some' && <span className="tag">Experience asked</span>}{j.fluentItalian && <span className="tag warn">Strong Italian</span>}{j.senior && <span className="tag warn">Senior</span>}{j.protectedOnly && <span className="tag warn">L. 68/99 only</span>}
      </div>
      <div className="meta">
        <b>{j.place || 'Place not clear'}</b>{city && c[1] > 0 && !j.place.startsWith(city.it) && <span>{j.approx ? 'about ' : ''}{c[1]} km from {city.name}</span>}
        {j.pay && <b>{j.pay}</b>}{j.company && <b>{j.company}</b>}{j.source === 'adzuna' ? <a className="adzuna" href="https://www.adzuna.it" target="_blank" rel="noopener noreferrer">Jobs by Adzuna</a> : <span>{SOURCES[j.source]}</span>}{j.contract && !(isInternship(j) && j.contract === 'Internship') && <span>{j.contract}</span>}
        {j.posted && <span>posted {day(j.posted)}</span>}
        {j.mark === 'applied' && j.markedOn && <b>applied {day(j.markedOn)}</b>}
        {j.closedOn ? <span>closed {day(j.closedOn)}</span> : j.closes && <span className={j.closes <= inDays(3) ? 'soon' : ''}>closes {day(j.closes)}</span>}
      </div>
      <div className="skills"><CvFlag a={cv.of(j)} />{j.nlp && <>{(j.nlp.facts ?? []).filter(f => QUICK.includes(f)).map(f => <span key={f}>{f}</span>)}{Object.entries(j.nlp.lang).map(([l, v]) => <span key={l} className={v === 'strong' ? 'hard' : ''}>{l}{LEVEL_NAME[v] && ` ${LEVEL_NAME[v]}`}</span>)}{j.nlp.tools.slice(0, 6).map(t => <span key={t}>{t}</span>)}</>}</div>
      <div className="acts">
        {([['saved', 'Save', 'save'], ['applied', 'Applied', 'sent'], ['skipped', 'Skip', 'skip']] as const).map(([m, n, icon]) => <button key={m} className="btn small" aria-pressed={j.mark === m} onClick={() => set(j.id, j.mark === m ? null : m)}><Icon n={icon} />{n}</button>)}
        <button className="btn small" aria-expanded={open} onClick={details}><Icon n={open ? 'hide' : 'read'} />{open ? 'Hide' : 'Read'}</button>
      </div>
      {open && <div className="full"><CvPanel j={j} cvs={cv.read} fail={cv.fail} />{text === null ? 'Loading…' : text ? <><button className="btn small" onClick={copy}><Icon n={copied === 'Copied' ? 'check' : 'copy'} />{copied || 'Copy ad for CV'}</button><div className="text">{blocks(text).map((b, i) => b.kind === 'head' ? <h4 key={i}>{b.text}</h4> : <p key={i} className={b.kind}>{b.text}</p>)}</div>{(j.source === 'jooble' || j.source === 'adzuna') && <p>{SOURCES[j.source]} gives only the start. Open the ad for the full text.</p>}</> : 'Hays shows the text only on its own site. Open the ad to read it.'}</div>}
    </li>);
});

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
  const [data, setData] = useState<Data | null>(null), [backup, setBackup] = useState<{ id: number; jobs: Job[] } | null>(null), [err, setErr] = useState<string | Problem>(''), [gate, setGate] = useState(false), [code, setCode] = useState('');
  const [tab, setTab] = useState<Tab>('home'), [q, setQ] = useState(''), [prog, setProg] = useState<Progress | null>(null), [total, setTotal] = useState(0);
  const [cities, setCities] = kept<string[]>('pick.cities', []), [roles, setRoles] = kept<string[]>('pick.roles', []), [agencies, setAgencies] = kept<string[]>('pick.sources', []);
  const [group, setGroup] = kept('group', 'role'), [sort, setSort] = kept('sort', 'best');
  const [sortLeft, setSortLeft] = useState(0);
  const [hide, setHide] = kept<{ senior: boolean; protectedOnly: boolean; years: boolean; unclear: boolean; intern: boolean; other?: boolean }>('hide', { senior: true, protectedOnly: true, years: false, unclear: true, intern: false });
  const [skills, setSkills] = kept<string[]>('skills', []), [exps, setExps] = kept<string[]>('exps', []);
  const [sends, setSends] = kept<string[]>('pick.cvs', []), [cvs, setCvs] = useState<Cv[] | null>(null);
  const read = useMemo(() => (cvs ?? []).map(readCv), [cvs]);
  const info = useMemo(() => { const seen = new WeakMap<Job, Advice>(); return { read, fail: (e: unknown) => setErr(asProblem(e, 'Not downloaded')), of: (j: Job) => { let a = seen.get(j); if (!a) seen.set(j, a = advise(j, read)); return a; } }; }, [read]);
  const reloadCvs = useCallback(() => loadCvs().then(setCvs), []);
  const loop = useRef(false), [undo, setUndo] = useState<{ id: string; title: string; was: string | null; now: string | null } | null>(null);
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);

  const reload = useCallback(async () => {
    try { const d = await load(); setData(d); setGate(false); setErr(''); return d; }
    catch (e) { if (e instanceof WrongPasscode) { setGate(true); if (store.get('passcode')) setErr('That passcode is not right.'); } else setErr(asProblem(e)); }
  }, []);
  // Moves the refresh forward while the page is open. If it is closed, the timer finishes the work.
  const run = useCallback(async (first: () => Promise<Progress>) => {
    if (loop.current) return;
    loop.current = true;
    let failed: string | Problem = '';
    try {
      for (let p = await first(), i = 0; ; p = await nextStep()) {
        if (!p.running) break;
        setProg(p); setTotal(t => Math.max(t, p.adsLeft));
        if (++i % 3 === 0) await reload();
        if (p.waiting) await new Promise(r => setTimeout(r, 20_000));
      }
    } catch (e) { failed = asProblem(e); }
    loop.current = false; setProg(null); setTotal(0); await reload();
    if (failed) setErr(typeof failed === 'string' ? failed : { ...failed, fix: `${failed.fix} The refresh goes on by itself every 5 minutes.` });
  }, [reload]);
  useEffect(() => { reload().then(d => { if (d && !PREVIEW && d.runs[0] && !d.runs[0].finished) run(nextStep); }); }, [reload, run]);
  const open = !!data && !gate;
  useEffect(() => { if (open) reloadCvs().catch(e => setErr(asProblem(e, 'CVs not loaded'))); }, [open, reloadCvs]);
  // After the text rules change, stored ads are processed again in small groups.
  const tidying = useRef(false);
  useEffect(() => {
    if (PREVIEW || prog || tidying.current || !data?.jobs.some(j => (j.nlp?.v ?? 0) < VERSION)) return;
    tidying.current = true;
    (async () => { try { for (let i = 0; i < 200 && (await reread()).left > 0; i++); await reload(); } catch { /* the timer finishes it */ } })();
  }, [data, prog, reload]);

  const sorting = useRef(false);
  useEffect(() => { // ads waiting for the AI
    if (PREVIEW || prog || sorting.current || !data?.toSort) return;
    sorting.current = true;
    (async () => { let paused = false; try { setSortLeft(data.toSort!); for (let i = 1; i < 600; i++) { const r = await sortNext(); setSortLeft(r.error ? 0 : r.left); if (r.error) { paused = true; break; } if (!r.left) break; if (i % 40 === 0) await reload(); } } catch { paused = true; /* the timer finishes it */ } setSortLeft(0); sorting.current = paused; await reload(); })();
  }, [data, prog]);

  const base = useMemo(() => { // all filters except city, role and agency
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return (data?.jobs ?? []).filter(j => !(hide.senior && j.senior) && !(hide.protectedOnly && j.protectedOnly) && !(hide.years && (j.years ?? 0) >= 2) && !(hide.intern && isInternship(j))
      && !((hide.other ?? true) && j.other)
      && words.every(w => `${j.title} ${j.company} ${j.place} ${SOURCES[j.source]}`.toLowerCase().includes(w)));
  }, [data, q, hide]);
  const expOf = (j: Job): Seen => j.nlp?.exp ?? (j.beginner ? 'open' : 'unknown'), skillsOf = (j: Job) => [...Object.keys(j.nlp?.lang ?? {}), ...(j.nlp?.tools ?? []), ...(j.nlp?.topics ?? []), ...(j.nlp?.facts ?? [])];
  const okSkill = (j: Job) => skills.every(s => skillsOf(j).includes(s)), okExp = (j: Job) => !exps.length || exps.includes(expOf(j)), okSend = (j: Job) => !sends.length || sends.includes(info.of(j).best.slot), okText = (j: Job) => okSkill(j) && okExp(j) && okSend(j);
  // In every group, nothing ticked means everything. Roles under "Other fields" show only when ticked.
  const shownRoles = roles.length ? roles : USUAL;
  const okCity = (j: Job) => (j.lat === null ? !hide.unclear && !cities.length : !cities.length || cities.some(c => c in j.near)), okRole = (j: Job) => j.roles.some(r => shownRoles.includes(r)), okAgency = (j: Job) => !agencies.length || agencies.includes(j.source);
  const found = (j: Job) => { const t = `${j.title} ${j.company} ${j.place} ${SOURCES[j.source]}`.toLowerCase(); return q.toLowerCase().split(/\s+/).every(w => t.includes(w)); };
  const pick = (t: Tab) => OWN.includes(t) ? (data?.jobs ?? []).filter(j => inTab[t](j) && found(j)) : base.filter(j => inTab[t](j) && okCity(j) && okRole(j) && okAgency(j) && okText(j));
  const count = (t: Tab) => pick(t).length, mine = OWN.includes(tab);
  const here = inTab[tab] ? base.filter(inTab[tab]) : [];
  const groups = useMemo((): Section[] => {
    if (!inTab[tab]) return [];
    const fit = (j: Job) => score(j) + (tab === 'best' ? 3 * (info.of(j).best.share ?? .3) : 0); // here the CV counts too
    const all = pick(tab).sort((a, b) =>
      (sort === 'closes' ? (a.closes ?? '9').localeCompare(b.closes ?? '9') : sort === 'best' ? fit(b) - fit(a) : 0) || (b.posted ?? '').localeCompare(a.posted ?? ''));
    let list = all;
    const smart: Section[] = [];
    if (tab === 'home' && all.length) { // each ad shows once, in the first section it fits
      const take = (x: Omit<Section, 'jobs'>, ok: (j: Job) => boolean, most = Infinity) => { const jobs = list.filter(ok).slice(0, most), ids = new Set(jobs.map(j => j.id)); list = list.filter(j => !ids.has(j.id)); if (jobs.length || x.none) smart.push({ ...x, jobs }); };
      take({ id: 'closing', name: 'Closing soon', hint: 'in the next 3 days', icon: 'history' }, j => !!j.closes && j.closes <= inDays(3));
    }
    if (tab === 'archive') {
      const months = [...new Set(list.map(j => j.markedOn!.slice(0, 7)))].sort().reverse();
      return months.map(m => ({ id: m, name: new Date(`${m}-15T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }), jobs: list.filter(j => j.markedOn!.startsWith(m)) }));
    }
    if (tab === 'best') return list.length ? [{ id: 'all', name: 'Best first', hint: 'junior jobs with little or no experience asked, no internships, no fluent Italian', icon: 'check', jobs: list, first: 30 }] : [];
    // An ad shows once: under its first ticked role, or its closest ticked city.
    const key = (j: Job) => group === 'role' ? j.roles.find(r => shownRoles.includes(r)) ?? j.roles[0] : group === 'city' ? Object.entries(j.near).filter(([c]) => mine || !cities.length || cities.includes(c)).sort((a, b) => a[1] - b[1])[0]?.[0] ?? '' : group === 'agency' ? j.source : 'all';
    const names: [string, string][] = group === 'role' ? ROLES.map(r => [r.id, r.name]) : group === 'city' ? [...CITIES.map(c => [c.id, c.name] as [string, string]), ['', 'Place not clear']] : group === 'agency' ? Object.entries(SOURCES) : [['all', 'All ads']];
    return [...smart, ...names.map(([id, name]) => ({ id, name, jobs: list.filter(j => key(j) === id) })).filter(g => g.jobs.length)];
  }, [data, q, base, tab, cities, roles, agencies, hide, sort, group, skills, exps, sends, info]);

  const jobs = useRef<Job[]>([]); jobs.current = [...(data?.jobs ?? []), ...(backup?.jobs ?? [])];
  const set = useCallback((id: string, m: string | null, again = true) => {
    const j = jobs.current.find(x => x.id === id);
    if (!j) return;
    const was = j.mark, on = j.markedOn;
    const put = (v: string | null, d: string | null) => {
      const now = { ...j, mark: v, markedOn: d }, swap = (l: Job[]) => l.map(y => (y.id === id ? now : y));
      setData(x => x && { ...x, jobs: x.jobs.some(y => y.id === id) ? swap(x.jobs) : [...x.jobs, now] });
      setBackup(x => x && { ...x, jobs: swap(x.jobs) });
    };
    put(m, m ? inDays(0) : null); setUndo(again ? { id, title: j.title, was, now: m } : null);
    mark(id, m).catch(e => { put(was, on); setUndo(null); setErr(asProblem(e, 'Not saved')); });
  }, []);
  const download = async (list: Job[], name: string, about: object = {}, step?: (n: number) => void) => {
    try {
      const t: Record<string, string> = {};
      for (let i = 0; i < list.length; i += 100) { step?.(i); Object.assign(t, await texts(list.slice(i, i + 100).map(j => j.id))); }
      const ads = list.map(j => ({ title: j.title, company: j.company, source: SOURCES[j.source], roles: j.roles.map(r => ROLES.find(x => x.id === r)?.name), place: j.place, kmFrom: Object.fromEntries(Object.entries(j.near).map(([c, km]) => [CITIES.find(x => x.id === c)?.name, km])),
        pay: j.pay, contract: j.contract, internship: isInternship(j), junior: j.junior, yearsAsked: j.years, experience: SEEN[expOf(j)], languages: j.nlp?.lang ?? {}, topics: j.nlp?.topics ?? [], facts: j.nlp?.facts ?? [], cvToSend: slotName(info.of(j).best.slot), tools: j.nlp?.tools ?? [], strongItalian: j.fluentItalian, found: inLocal(new Date(j.firstSeen)), posted: j.posted, closes: j.closes, closed: j.closedOn,
        status: j.mark ? `${j.mark[0].toUpperCase()}${j.mark.slice(1)}` : '', statusDate: j.markedOn, url: j.url, text: t[j.id] ?? '' }));
      const url = URL.createObjectURL(new Blob([JSON.stringify({ ...about, exported: inLocal(new Date()), count: ads.length, ads }, null, 1)], { type: 'application/json' }));
      Object.assign(document.createElement('a'), { href: url, download: `jobs-${name}.json` }).click(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e) { setErr(asProblem(e, 'Not downloaded')); }
  };

  if (gate) return <form className="gate" onSubmit={e => { e.preventDefault(); store.set('passcode', code); reload(); }}>
    <h1>JobFinder by Soumyakanta Bera</h1><label htmlFor="code">Passcode</label><input id="code" type="password" autoComplete="current-password" value={code} onChange={e => setCode(e.target.value)} /><button className="btn go"><Icon n="enter" />Open</button>{err && <ErrorNote e={err} />}</form>;

  const last = data?.runs.find(r => r.finished), fields = (on: boolean) => ROLES.filter(r => r.on === on).map(r =>
    <Opt key={r.id} on={roles.includes(r.id)} flip={() => setRoles(flip(roles, r.id))} n={tab === 'indeed' ? undefined : here.filter(j => okCity(j) && okAgency(j) && okText(j) && j.roles.includes(r.id)).length}>{r.name}</Opt>);
  // Ads must have every ticked one.
  const wants = (name: string, names: string[], most: number) => { const mineNow = skills.filter(x => names.includes(x)); return <Facet name={name} hint={mineNow.length > 1 ? 'ads with all of them' : undefined} on={mineNow.length} clear={() => setSkills(skills.filter(x => !names.includes(x)))} most={most}>
    {names.map(s => ({ s, n: here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okText(j) && skillsOf(j).includes(s)).length })).filter(x => x.n || skills.includes(x.s))
      .sort((a, b) => Number(skills.includes(b.s)) - Number(skills.includes(a.s)) || b.n - a.n).map(({ s, n }) => <Opt key={s} on={skills.includes(s)} flip={() => setSkills(flip(skills, s))} n={n}>{s}</Opt>)}</Facet>; };
  const picked: [string, () => void][] = tab === 'indeed' ? [] : [
    ...cities.map(c => [CITIES.find(x => x.id === c)?.name ?? c, () => setCities(flip(cities, c))] as [string, () => void]),
    ...roles.map(x => [ROLES.find(y => y.id === x)?.name ?? x, () => setRoles(flip(roles, x))] as [string, () => void]),
    ...exps.map(x => [SEEN[x as Seen], () => setExps(flip(exps, x))] as [string, () => void]),
    ...sends.map(x => [`CV: ${slotName(x)}`, () => setSends(flip(sends, x))] as [string, () => void]),
    ...skills.map(x => [x, () => setSkills(flip(skills, x))] as [string, () => void]),
    ...agencies.map(x => [SOURCES[x], () => setAgencies(flip(agencies, x))] as [string, () => void]),
  ];
  const clearAll = () => { setCities([]); setRoles([]); setExps([]); setSkills([]); setSends([]); setAgencies([]); setQ(''); };
  const total0 = here.filter(j => j.roles.some(x => USUAL.includes(x)) && (j.lat !== null || !hide.unclear)).length;
  return <CvInfo.Provider value={info}>
    <div className="top"><div>
      <h1>JobFinder by Soumyakanta Bera</h1>
      <span className="status" role="status">{PREVIEW ? `Preview with real ads, read ${last ? time(last.finished!) : ''}` : prog ? (!prog.agencies ? 'Starting the refresh…' : prog.waiting ? `Waiting for an agency, ${prog.adsLeft} ads left` : `${prog.adsLeft.toLocaleString('en-GB')} ads left to open`) : sortLeft > 0 ? `AI is sorting the ads, ${sortLeft.toLocaleString('en-GB')} left` : last ? `Last refresh ${time(last.finished!)}` : data ? 'Not refreshed yet' : err ? 'Not loaded' : 'Loading…'}</span>
      <button className="btn go" disabled={PREVIEW || !!prog || !data} title={PREVIEW ? 'Works after you put the site online' : undefined} onClick={() => { setProg({ running: true, did: '', agenciesLeft: 6, adsLeft: 0 }); run(refreshNow); }}><Icon n="refresh" spin={!!prog} />{prog ? 'Refreshing…' : 'Refresh'}</button>
    </div>
      <div className="tabs" role="tablist">{TABS.map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}><Icon n={TAB_ICON[id]} />{name}{data && inTab[id] && <span className="n">{count(id)}</span>}</button>)}</div>
    </div>
    {prog?.agencies && <div className="agencies">{prog.agencies.map(a => { const done = a.listed && a.opened === a.total; return <span key={a.source} className={done ? 'done' : ''}><Icon n={done ? 'check' : 'refresh'} spin={!done} /><b>{SOURCES[a.source]}</b>{done ? (a.total ? `${a.total} done` : 'nothing new') : !a.listed && !a.total ? (a.page ? `list page ${a.page} of ${a.pages}` : 'waiting') : `${a.opened} of ${a.total}${a.listed ? '' : `, list page ${a.page} of ${a.pages}`}`}</span>; })}</div>}
    {prog && <div className="progress"><i style={{ width: `${total ? Math.max(4, 100 - 100 * prog.adsLeft / total) : 4}%` }} /></div>}
    <div className={mine || tab === 'history' || tab === 'profile' ? 'page wide' : 'page'}>
      {!mine && tab !== 'history' && tab !== 'profile' && <details className="side" open={matchMedia('(min-width:861px)').matches}><summary>Filters{picked.length > 0 && <span className="n">{picked.length}</span>}</summary>
        <p className="tip">Nothing ticked shows everything. Tick to see only those ads.</p>
        {tab !== 'indeed' && <Facet name={`Cities, ${RADIUS_KM} km around`} on={cities.length} clear={() => setCities([])}>
          {CITIES.map(c => <Opt key={c.id} on={cities.includes(c.id)} flip={() => setCities(flip(cities, c.id))} n={here.filter(j => okRole(j) && okAgency(j) && okText(j) && c.id in j.near).length}>{c.name}</Opt>)}</Facet>}
        <Facet name="Roles" on={roles.length} clear={() => setRoles([])}>{fields(true)}</Facet>
        <Facet name="Other fields" hint="shown only when ticked">{fields(false)}</Facet>
        {tab !== 'indeed' && <>
          <Facet name="Experience" on={exps.length} clear={() => setExps([])}>
            {(Object.keys(SEEN) as Seen[]).map(e => <Opt key={e} on={exps.includes(e)} flip={() => setExps(flip(exps, e))} n={here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okSkill(j) && okSend(j) && expOf(j) === e).length}>{SEEN[e]}</Opt>)}</Facet>
          <Facet name="CV to send" on={sends.length} clear={() => setSends([])}>
            {SLOTS.map(x => <Opt key={x} on={sends.includes(x)} flip={() => setSends(flip(sends, x))} n={here.filter(j => okCity(j) && okRole(j) && okAgency(j) && okSkill(j) && okExp(j) && info.of(j).best.slot === x).length}>{slotName(x)}</Opt>)}</Facet>
          {wants('Work topics', TOPICS.map(t => t.name), 6)}
          {wants('Languages and tools', ['English', 'German', 'French', 'Spanish', ...TOOLS.map(t => t[0])], 6)}
          {wants('Good to know', FACT_NAMES, 7)}
          <Facet name="Sources" on={agencies.length} clear={() => setAgencies([])}>
            {Object.entries(SOURCES).filter(([id]) => agencies.includes(id) || !data?.noKey.includes(id)).map(([id, n]) => <Opt key={id} on={agencies.includes(id)} flip={() => setAgencies(flip(agencies, id))} n={here.filter(j => okCity(j) && okRole(j) && okText(j) && j.source === id).length}>{n}</Opt>)}</Facet>
          <Facet name="Hide these ads" hint="ticked ads are left out">
            {([['intern', 'Internships'], ['senior', 'Senior and manager'], ['years', '2 or more years asked'], ['protectedOnly', 'Protected categories only'], ['unclear', 'Place not clear'], ['other', 'Not in these fields (AI)']] as const).map(([k, n]) => <Opt key={k} on={hide[k] ?? true} flip={() => setHide({ ...hide, [k]: !(hide[k] ?? true) })}>{n}</Opt>)}</Facet>
        </>}
      </details>}
      <main>
        {err && <ErrorNote e={err} close={() => setErr('')} />}
        {tab === 'indeed' ? <Indeed cities={cities} roles={shownRoles} /> : tab === 'profile' ? <Profile cvs={cvs} read={read} reload={reloadCvs} fail={(e, what) => setErr(asProblem(e, what))} /> : tab === 'history' ? <History data={data} backup={backup} setBackup={setBackup} set={set} download={download} fail={setErr} /> : <>
          <div className="bar">
            <input id="search" type="search" aria-label="Search title, town or agency" placeholder="Search title, town or agency" value={q} onChange={e => setQ(e.target.value)} />
            {tab !== 'best' && <select id="group" aria-label="Group by" value={group} onChange={e => setGroup(e.target.value)}><option value="role">Group by role</option><option value="city">Group by city</option><option value="agency">Group by source</option><option value="none">No groups</option></select>}
            <select id="sort" aria-label="Order" value={sort} onChange={e => setSort(e.target.value)}><option value="best">Best match</option><option value="new">Newest</option><option value="closes">Closing soon</option></select>
          </div>
          {!mine && data && (picked.length > 0 || q.trim()) && <div className="picked"><span><b>{count(tab).toLocaleString('en-GB')}</b> of {total0.toLocaleString('en-GB')} ads</span>
            {picked.map(([name, drop]) => <button key={name} className="chip" aria-label={`Remove filter ${name}`} onClick={drop}>{name}<Icon n="close" /></button>)}<button className="clear" onClick={clearAll}>Clear all</button></div>}
          {groups.map(g => <Group key={`${tab}${group}${g.id}`} g={g} set={set} />)}
          {data && !groups.length && <div className="box empty">{tab === 'home' && data.runs.length === 1 && !data.runs[0].finished ? 'Reading the agencies for the first time. Ads appear here in a few minutes, while this page stays open.' : data.runs.length ? EMPTY[tab] : 'No ads yet. Press Refresh to read the agencies. The first time takes a while.'}</div>}
          {tab === 'home' && data && <p className="foot">Home clears every {CLEAR_DAYS / 7} weeks. Next: {day(inLocal(clearing().next))}. Cleared ads stay under Refreshes.</p>}
          {!PREVIEW && groups.length > 0 && <button className="btn" onClick={() => download(groups.flatMap(g => g.jobs), `${tab}-${inDays(0)}`)}><Icon n="download" />Download these ads with full text</button>}
        </>}
      </main>
    </div>
    <div className="toast" role="status">{undo && <div><span>{undo.now ? `Moved to ${undo.now[0].toUpperCase()}${undo.now.slice(1)}` : 'Back on Home'}: {undo.title}</span><button className="btn small" onClick={() => set(undo.id, undo.was, false)}><Icon n="undo" />Undo</button></div>}</div>
  </CvInfo.Provider>;
}

function Indeed({ cities, roles }: { cities: string[]; roles: string[] }) {
  const [pick, setPick] = useState<string>(cities[0] ?? 'milano'), city = CITIES.find(c => c.id === pick)!;
  const link = (k: string) => `https://it.indeed.com/jobs?${new URLSearchParams({ q: k, l: city.it, radius: String(RADIUS_KM), fromage: '7', sort: 'date' })}`;
  return <>
    <p className="note">Indeed does not let other sites copy its ads. These links open the search on Indeed: {RADIUS_KM} km, last 7 days.</p>
    <div className="bar"><select id="indeed-city" aria-label="City" value={pick} onChange={e => setPick(e.target.value)}>{CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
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
  return <section className="box"><header className="wrap"><h2>Backups</h2><span className="hint">one file for each {CLEAR_DAYS / 7} weeks, all ads with full text and your Saved, Applied or Skipped status</span></header>
    {list.map(p => { const now = p.to > new Date(), live = p.runs.some(r => !r.finished), n = p.runs.reduce((a, r) => a + (r.added ?? data.jobs.filter(j => j.run === r.id).length), 0);
      return <div className="backup" key={p.name}><div><b>{dayMonth(p.from, p.from.getFullYear() !== p.lastDay.getFullYear())} to {dayMonth(p.lastDay, true)}</b><span className="hint">{n.toLocaleString('en-GB')} ads{live ? ' so far, a refresh is running' : ''}. {now ? `On Home until ${dayMonth(p.to)}, still growing` : 'Cleared from Home'}</span></div>
        <button className="btn" disabled={!!busy || PREVIEW} title={PREVIEW ? 'Works on your own site' : undefined} onClick={() => get(p)}><Icon n={busy === p.name ? 'refresh' : 'download'} spin={busy === p.name} />{busy === p.name ? note : 'Download JSON'}</button></div>; })}
    {!list.length && <p className="none">The first backup appears after the first refresh.</p>}</section>;
}

type Backup = { id: number; jobs: Job[] } | null;
function History({ data, backup, setBackup, set, download, fail }: { data: Data | null; backup: Backup; setBackup(b: Backup): void; set(id: string, m: string | null): void; download(l: Job[], name: string, about?: object, step?: (n: number) => void): Promise<void>; fail(m: string | Problem): void }) {
  const [busy, setBusy] = useState(0), bad = data?.feeds.filter(f => f.error) ?? [], last = clearing().last;
  const open = (id: number) => { if (backup?.id === id) return setBackup(null); setBusy(id); runAds(id).then(jobs => setBackup({ id, jobs }), e => fail(asProblem(e, 'Backup not loaded'))).finally(() => setBusy(0)); };
  return <>
    <p className="note">The site refreshes once a day, from 6:00 Italian time. Every {CLEAR_DAYS / 7} weeks Home is emptied, but nothing is deleted: every ad stays here.</p>
    {bad.map(f => <p key={f.source} className="note err"><b>{SOURCES[f.source]} ({f.error}):</b> {agencyReason(f.error!)}. Its ads may be out of date. The site tries again at the next refresh.</p>)}
    {data?.noKey.map(s => <p key={s} className="note">{SOURCES[s]} is off because it has no key yet. The README shows how to add one.</p>)}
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
