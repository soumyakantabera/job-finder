import type { Stored } from '../shared/keywords.ts';
import { flags, matchRoles } from './match.ts';
import { locate, locateTail, near } from './geo.ts';
import { giContract, readAd, toJob } from './parse.ts';
import { agencyError } from '../shared/errors.ts';
import { analyse, VERSION } from '../shared/text.ts';
import { queueAds } from './ai.ts';
import { build, renew, setTidied, tidied } from './cache.ts';
import { API, town, type Keys } from './apis.ts';
import { SOURCE, UA } from './sources.ts';

// A refresh is a list of small steps, because Cloudflare limits the work in one call.
// The timer and the Refresh button both move the same refresh forward.
const DAILY_HOUR = 6;      // Italian time
const PER_AGENCY = 5;      // ads opened per agency in one step, one after another
const ADS_PER_STEP = 20;   // with PAGES_PER_STEP, keeps one step light: the free plan allows little computing per call
const PAGES_PER_STEP = 2;  // for Michael Page, which has many small pages and limits fast readers
const CALLS_PER_STEP = 5;  // for Jooble and Adzuna
const ONCE_A_DAY = ['michaelpage', 'gigroup']; // slow to read, so a second refresh on the same day skips it. Jooble and Adzuna do the same.
const UNSEEN_DAYS = 14;    // search engines show only part of their ads, so wait before calling one closed
const WAIT_MIN = 15;       // after a site fails or says "too many requests"
const BUILDING = 'Preparing your list';
const GONE = 'no job data';
const MAX_FAILS = 3;       // then that agency is left for the next refresh

export type Progress = { running: boolean; did: string; waiting?: boolean; agenciesLeft: number; adsLeft: number; agencies?: Agency[] };
export type Agency = { source: string; listed: boolean; page: number; pages: number; opened: number; total: number };
type Env = Keys & { CACHE?: KVNamespace };
type Feed = { source: string; run: number; cursor: number; found: number; fails: number; error: string | null; wait_until: string | null; day: string | null };

/** Agencies, plus the search engines that have a key. */
export const enabled = (k: Keys) => [...Object.keys(SOURCE), ...Object.keys(API).filter(s => API[s].ready(k))];

const get = (url: string) => fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'it-IT,it' }, signal: AbortSignal.timeout(25_000) });
const now = () => new Date().toISOString();
const later = (ms: number) => new Date(Date.now() + ms).toISOString();
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const italy = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'Europe/Rome' }); // 2027-01-31 06:00:00

/** Starts a refresh unless one is running. */
export const start = (db: D1Database, kind: 'daily' | 'manual') =>
  db.prepare(`INSERT INTO runs (kind, started) SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM runs WHERE finished IS NULL)`).bind(kind, now()).run();

/** Called by the timer: starts the daily refresh when it is due, and moves any refresh forward. */
export async function tick(db: D1Database, keys: Env) {
  const last = await db.prepare(`SELECT max(started) s FROM runs WHERE kind='daily'`).first<{ s: string | null }>();
  const here = italy(now());
  if (+here.slice(11, 13) >= DAILY_HOUR && (!last?.s || italy(last.s).slice(0, 10) < here.slice(0, 10))) await start(db, 'daily');
  if (!(await tidied(db)) && !(await db.prepare('SELECT 1 FROM runs WHERE finished IS NULL').first())) await reread(db);
  const p = await step(db, keys);
  return p;
}

export async function step(db: D1Database, keys: Env): Promise<Progress> {
  const run = await db.prepare('SELECT id, started FROM runs WHERE finished IS NULL').first<{ id: number; started: string }>();
  const idle = { running: false, did: 'Up to date', agenciesLeft: 0, adsLeft: 0 };
  if (!run) return (await build(db, keys.CACHE)) ? { ...idle, running: true, did: BUILDING } : idle;
  // One step at a time, also when the timer and the button meet.
  const mine = later(60_000);
  const lock = await db.prepare('UPDATE busy SET until=? WHERE id=1 AND until<?').bind(mine, now()).run();
  if (!lock.meta.changes) return { ...(await left(db, run.id, keys)), running: true, waiting: true, did: 'Already reading' };
  try {
    const feeds = (await db.prepare('SELECT * FROM feeds').all<Feed>()).results;
    const quick = (s: string) => Number(s === 'michaelpage'); // the slowest one last
    const todo = enabled(keys).sort((a, b) => quick(a) - quick(b)).filter(s => { const f = feeds.find(x => x.source === s); return !f || f.run < run.id; });
    const source = todo.find(s => (feeds.find(x => x.source === s)?.wait_until ?? '') < now());
    let did = '';
    const f = feeds.find(x => x.source === source);
    if (source) did = source in API ? await readApi(db, source, keys, run, f) : await readFeed(db, source, run, f);
    // Sitemaps are big and get a step to themselves. Small pages share a step with ads.
    const opened = !source || source in API || SOURCE[source].pages.length > 5 ? await openAds(db, source) : -1;
    if (opened > 0) did = `${did}${did ? ', ' : ''}${opened} ads opened`;
    const l = await left(db, run.id, keys), old = run.started < later(-20 * 36e5);
    if ((!l.agenciesLeft && !l.adsLeft) || old) { await finish(db, run.id); return { ...idle, running: !!keys.CACHE, did: keys.CACHE ? BUILDING : idle.did }; }
    return { ...l, running: true, did, waiting: !source && opened === 0 };
  } finally {
    await db.prepare(`UPDATE busy SET until='' WHERE id=1 AND until=?`).bind(mine).run();
  }
}

async function left(db: D1Database, run: number, keys: Keys) {
  const on = enabled(keys);
  const [feeds, ads] = await db.batch<any>([
    db.prepare('SELECT source, run, cursor FROM feeds'),
    db.prepare(`SELECT source, count(*) total, sum(state<>'queued') opened FROM jobs WHERE run=? OR state='queued' GROUP BY source`).bind(run),
  ]);
  const agencies: Agency[] = on.map(source => {
    const f = feeds.results.find(x => x.source === source), a = ads.results.find(x => x.source === source);
    return { source, listed: f?.run === run, page: f?.run === run ? 0 : f?.cursor ?? 0, pages: SOURCE[source]?.pages.length ?? API[source].count, opened: a?.opened ?? 0, total: a?.total ?? 0 };
  });
  return { agencies, agenciesLeft: agencies.filter(a => !a.listed).length, adsLeft: agencies.reduce((n, a) => n + a.total - a.opened, 0) };
}

async function finish(db: D1Database, run: number) {
  await queueAds(db);
  await db.batch([
    // Jooble brought some of these ads before the agency was read directly. The copy goes when the original is here, unless you marked it.
    ...[['gigroup', 'Gi Group%'], ['lhh', 'LHH%'], ['umana', 'Umana%'], ['axl', 'AxL%']].map(([source, name]) => db.prepare(`UPDATE jobs SET state='closed', closed_on=?1 WHERE source='jooble' AND state='open' AND data->>'company' LIKE ?2 AND id NOT IN (SELECT id FROM marks)
      AND lower(data->>'title') IN (SELECT lower(data->>'title') FROM jobs WHERE source=?3 AND state='open')`).bind(now().slice(0, 10), name, source)),
    db.prepare(`UPDATE jobs SET state='closed', closed_on=?1 WHERE state='open' AND closes < ?1`).bind(now().slice(0, 10)),
    db.prepare(`UPDATE runs SET finished=?2, added=(SELECT count(*) FROM jobs WHERE run=?1 AND data IS NOT NULL),
      closed=(SELECT count(*) FROM jobs WHERE state='closed' AND data IS NOT NULL AND closed_on >= substr(runs.started,1,10)) WHERE id=?1`).bind(run, now()),
  ]);
  await renew(db);
}

async function readFeed(db: D1Database, source: string, run: { id: number; started: string }, f?: Feed): Promise<string> {
  const { pages, read } = SOURCE[source], t = now(), cursor = f?.cursor ?? 0;
  if (!cursor && f?.day === t.slice(0, 10) && ONCE_A_DAY.includes(source)) {
    await db.prepare('UPDATE feeds SET run=?, fails=0, error=NULL, wait_until=NULL WHERE source=?').bind(run.id, source).run();
    return `${source} was already read today`;
  }
  const batch = pages.slice(cursor, cursor + (pages.length > 5 ? PAGES_PER_STEP : 5));
  try {
    const found = new Map<string, { id: string; url: string }>();
    for (const [i, url] of batch.entries()) {
      if (i) await wait(1000);
      const r = await get(url);
      if (r.status === 404 && pages.length > 5) { await r.body?.cancel(); continue; } // no ads for this word and region
      if (!r.ok) { await r.body?.cancel(); throw new Error(String(r.status)); }
      for (const x of read(await r.text())) found.set(x.id, x);
    }
    const total = (cursor ? f!.found : 0) + found.size, done = cursor + batch.length >= pages.length;
    // An empty feed means the site changed, not that every job closed.
    if (done && !total) throw new Error('EMPTY');
    if (found.size) await db.prepare(
      `INSERT INTO jobs (id, source, url, state, run, first_seen, last_seen)
       SELECT json_extract(value,'$.id'), ?1, json_extract(value,'$.url'), 'queued', ?4, ?2, ?2 FROM json_each(?3) WHERE true
       ON CONFLICT(id) DO UPDATE SET last_seen=?2,
         tries = CASE WHEN state='closed' THEN 0 ELSE tries END,
         closed_on = CASE WHEN state='closed' AND (closes IS NULL OR closes >= substr(?2,1,10)) THEN NULL ELSE closed_on END,
         state = CASE WHEN state='closed' AND (closes IS NULL OR closes >= substr(?2,1,10)) THEN 'queued' ELSE state END`
    ).bind(source, t, JSON.stringify([...found.values()].map(({ id, url }) => ({ id, url }))), run.id).run();
    await db.prepare(
      `INSERT INTO feeds (source, run, cursor, found) VALUES (?1,?2,?3,?4)
       ON CONFLICT(source) DO UPDATE SET run=CASE WHEN ?2>0 THEN ?2 ELSE run END, cursor=?3, found=?4, fails=CASE WHEN ?2>0 THEN 0 ELSE fails END, error=NULL, wait_until=NULL`
    ).bind(source, done ? run.id : 0, done ? 0 : cursor + batch.length, total).run();
    if (done && ONCE_A_DAY.includes(source)) await db.prepare('UPDATE feeds SET day=? WHERE source=?').bind(t.slice(0, 10), source).run();
    // Manpower's list keeps expired ads, so each open ad is looked at again every 4 days.
    if (done && source === 'manpower') await db.prepare(`UPDATE jobs SET state='queued', tries=0 WHERE source='manpower' AND state='open' AND run<?1 AND rowid%4=?2`).bind(run.id, Math.floor(Date.now() / 864e5) % 4).run();
    // An ad that left the list is closed only when its own page confirms it, so it is opened again. Hays pages
    // cannot be read: there, an ad counts as closed after two days without it.
    if (done) await db.batch([
      db.prepare(`UPDATE jobs SET state='closed', closed_on=?1 WHERE source=?2 AND last_seen < ?3 AND ((state='queued' AND data IS NULL) OR (state='open' AND source='hays' AND last_seen < ?4))`).bind(t.slice(0, 10), source, run.started, later(-44 * 36e5)),
      db.prepare(`UPDATE jobs SET state='queued', tries=0 WHERE source=?1 AND source<>'hays' AND state='open' AND last_seen < ?2`).bind(source, run.started),
    ]);
    return `${source} read`;
  } catch (e) { return failed(db, source, run, f, agencyError(e)); }
}

async function failed(db: D1Database, source: string, run: { id: number }, f: Feed | undefined, message: string) {
    const giveUp = (f?.fails ?? 0) + 1 >= MAX_FAILS;
    await db.prepare(
      `INSERT INTO feeds (source, fails, error, wait_until) VALUES (?1,1,?2,?3)
       ON CONFLICT(source) DO UPDATE SET fails=CASE WHEN ?4>0 THEN 0 ELSE fails+1 END, run=CASE WHEN ?4>0 THEN ?4 ELSE run END,
         cursor=CASE WHEN ?4>0 THEN 0 ELSE cursor END, error=?2, wait_until=?3`
    ).bind(source, message, later(WAIT_MIN * 6e4), giveUp ? run.id : 0).run();
    return `${source} did not answer`;
}

async function readApi(db: D1Database, source: string, keys: Keys, run: { id: number; started: string }, f?: Feed): Promise<string> {
  const api = API[source], t = now(), today = t.slice(0, 10), cursor = f?.cursor ?? 0;
  const save = (at: number, found: number, done: boolean) => db.prepare(
    `INSERT INTO feeds (source, run, cursor, found, day) VALUES (?1,?2,?3,?4,?5)
     ON CONFLICT(source) DO UPDATE SET run=CASE WHEN ?2>0 THEN ?2 ELSE run END, cursor=?3, found=?4, fails=CASE WHEN ?2>0 THEN 0 ELSE fails END, error=NULL, wait_until=NULL, day=COALESCE(?5, day)`
  ).bind(source, done ? run.id : 0, done ? 0 : at, found, done ? today : null).run();
  if (!cursor && f?.day === today) { await save(0, f.found, true); return `${source} was already read today`; }
  const items = new Map<string, { job: Stored; text: string }>();
  // Move on first: if this call is cut off, its searches are skipped and the daily requests are not spent twice.
  await save(Math.min(api.count, cursor + CALLS_PER_STEP), cursor ? f!.found : 0, false);
  let i = cursor, problem = '';
  for (; i < Math.min(api.count, cursor + CALLS_PER_STEP); i++) {
    if (i > cursor) await wait(500);
    try {
      const r = await fetch(api.request(i, keys), { signal: AbortSignal.timeout(25_000) });
      if (!r.ok) { await r.body?.cancel(); problem = r.status === 429 ? 'LIMIT' : r.status === 401 || r.status === 403 ? 'KEY' : String(r.status); break; }
      for (const x of api.read(await r.text())) items.set(x.job.id, x);
    } catch { problem = 'FORMAT'; break; } // the address holds the key, so the original message is not kept
  }
  // Save what arrived before any problem.
  for (const x of items.values()) understand(x.job, x.text);
  const rows = [...items.values()].map(({ job, text }) => ({ id: job.id, url: job.url, posted: job.posted, data: JSON.stringify(job), text }));
  for (let n = 0; n < rows.length; n += 100) await db.prepare(
    `INSERT INTO jobs (id, source, url, state, run, first_seen, last_seen, posted, data, full_text)
     SELECT json_extract(value,'$.id'), ?1, json_extract(value,'$.url'), 'open', ?4, ?2, ?2, json_extract(value,'$.posted'), json_extract(value,'$.data'), json_extract(value,'$.text') FROM json_each(?3) WHERE true
     ON CONFLICT(id) DO UPDATE SET last_seen=?2, state='open', closed_on=NULL, url=excluded.url, data=excluded.data, full_text=excluded.full_text`
  ).bind(source, t, JSON.stringify(rows.slice(n, n + 100)), run.id).run();
  const found = (cursor ? f!.found : 0) + rows.length, done = i >= api.count;
  await save(i, found, done);
  if (problem) return failed(db, source, run, f, problem);
  if (done) await db.prepare(`UPDATE jobs SET state='closed', closed_on=?1 WHERE source=?2 AND state='open' AND last_seen < ?3`).bind(today, source, later(-UNSEEN_DAYS * 864e5)).run();
  return `${source} read`;
}

async function openAds(db: D1Database, skip = ''): Promise<number> {
  const rows = (await db.prepare(
    `SELECT id, source, url FROM (SELECT j.*, row_number() OVER (PARTITION BY j.source ORDER BY j.tries, j.id DESC) n FROM jobs j
       LEFT JOIN feeds f ON f.source=j.source WHERE j.state='queued' AND j.source<>?1 AND (f.wait_until IS NULL OR f.wait_until<?2))
     WHERE n<=CASE source WHEN 'axl' THEN 12 ELSE ?3 END ORDER BY n LIMIT ?4`).bind(skip, now(), PER_AGENCY, ADS_PER_STEP).all<{ id: string; source: string; url: string }>()).results;
  const save: D1PreparedStatement[] = [], today = now().slice(0, 10), stop = Date.now() + 25_000;
  /** Returns false when the site asks for a pause. */
  const one = async ({ id, source, url }: (typeof rows)[number]): Promise<boolean> => {
    try {
      let job: Stored, text = '';
      if (source === 'hays') understand(job = haysJob(id, url), ''); // Hays draws the ad in the browser: only the address is readable
      else {
        const r = await get(url);
        if (r.status === 404 || r.status === 410) { await r.body?.cancel(); save.push(db.prepare(`UPDATE jobs SET state='closed', closed_on=? WHERE id=?`).bind(today, id)); return true; }
        if (r.status === 429) {
          await r.body?.cancel();
          save.push(db.prepare(`UPDATE feeds SET wait_until=? WHERE source=?`).bind(later(WAIT_MIN * 6e4), source));
          return false;
        }
        if (!r.ok) { await r.body?.cancel(); throw new Error(String(r.status)); }
        const html = await r.text();
        if (/<title[^>]*>\s*Scaduto\b/.test(html)) { // Manpower keeps expired ads online and in its list. A past closing date stops them from being opened again.
          save.push(db.prepare(`UPDATE jobs SET state=CASE WHEN data IS NULL THEN 'rejected' ELSE 'closed' END, closed_on=?1, closes=date(?1,'-1 day') WHERE id=?2`).bind(today, id));
          return true;
        }
        const ad = readAd(html);
        if (!ad) throw new Error(GONE);
        ({ job, text } = toJob(id, source, url, ad));
        if (source === 'gigroup') job.contract = [giContract(html, text), job.contract === 'Full time' ? '' : job.contract].filter(Boolean).join(', ') || job.contract;
        understand(job, text);
      }
      const keep = job.roles.length > 0 && (job.lat === null || Object.keys(job.near).length > 0), late = !!job.closes && job.closes < today;
      save.push(db.prepare(`UPDATE jobs SET state=?, closed_on=?, posted=?, closes=?, data=?, full_text=? WHERE id=?`)
        .bind(!keep ? 'rejected' : late ? 'closed' : 'open', keep && late ? today : null, job.posted, job.closes, keep ? JSON.stringify(job) : null, keep ? text : null, id));
    } catch (e) {
      // Third try: a page that loads without the ad means closed. A page that does not load proves nothing, so the ad stays.
      const gone = (e as Error).message === GONE ? 'closed' : 'open';
      save.push(db.prepare(`UPDATE jobs SET tries=tries+1, state=CASE WHEN tries<2 THEN state WHEN data IS NULL THEN 'rejected' ELSE ?1 END, closed_on=CASE WHEN tries>=2 AND data IS NOT NULL AND ?1='closed' THEN ?2 ELSE closed_on END WHERE id=?3`).bind(gone, today, id));
    }
    return true;
  };
  await Promise.all([...new Set(rows.map(r => r.source))].map(async source => {
    for (const r of rows.filter(x => x.source === source)) if (Date.now() > stop || !(await one(r))) break;
  }));
  if (save.length) await db.batch(save);
  return save.length;
}

/** Adds what the text says about experience, languages and tools. */
export function understand(job: Stored, text: string) {
  job.nlp = analyse(text, job.title);
  if (text) job.years = job.nlp.years;
}
/** Processes stored ads again after the text rules changed. Returns how many are left. */
export async function reread(db: D1Database, most = 20): Promise<number> {
  if (await tidied(db)) return 0; // the timer calls this all day long, and looking through every ad would use up the free database reads
  const old = `data IS NOT NULL AND COALESCE(json_extract(data,'$.nlp.v'),0) < ${VERSION}`;
  const rows = (await db.prepare(`SELECT id, data, full_text t FROM jobs WHERE ${old} ORDER BY run DESC LIMIT ?`).bind(most).all<{ id: string; data: string; t: string | null }>()).results;
  if (!rows.length) { await setTidied(db); await renew(db); return 0; }
  await db.batch(rows.map(r => { const job = JSON.parse(r.data) as Stored; understand(job, r.t ?? '');
    if (job.source === 'jooble' && job.lat === null) { // stored before towns like "Moncalieri (TO)" were understood
      const [place, province] = town(job.place), at = locate([place], province), close = at ? near(at) : {};
      if (at && !Object.keys(close).length) return db.prepare(`UPDATE jobs SET state='rejected', data=NULL WHERE id=?`).bind(r.id);
      if (at) Object.assign(job, { place, lat: at.lat, lon: at.lon, approx: at.approx, near: close });
    }
    return db.prepare('UPDATE jobs SET data=? WHERE id=?').bind(JSON.stringify(job), r.id); }));
  return (await db.prepare(`SELECT count(*) n FROM jobs WHERE ${old}`).first<{ n: number }>())!.n;
}

export function haysJob(id: string, url: string): Stored {
  const slug = decodeURIComponent(new URL(url).pathname.split('/').pop()!).replace(/_\d+$/, '');
  const t = locateTail(slug), text = t?.rest ?? slug.replace(/-+/g, ' ');
  const title = text.charAt(0).toUpperCase() + text.slice(1);
  return {
    id, source: 'hays', url, title, company: '', roles: matchRoles(title), place: t?.place ?? '', lat: t?.point.lat ?? null, lon: t?.point.lon ?? null,
    approx: !t, near: t ? near(t.point) : {}, pay: '', contract: '', posted: null, closes: null, ...flags(slug.replace(/-+/g, ' '), ''), english: false,
  };
}
