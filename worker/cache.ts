import { CLEAR_DAYS } from '../shared/keywords.ts';
import { VERSION } from '../shared/text.ts';
import { WAIT_INDEX } from './ai.ts';
import { ASK } from './ask.ts';

// Opening the site does not read the big jobs table. After each refresh the ads are written once, as ready-made pages,
// to Cloudflare KV, and every visit reads those. What you do yourself (Saved, Applied, notes, CVs) always comes from the database.
export const PAGE = 250;
const PAGES_PER_CALL = 3, KEEP_DAYS = 10;
export type List = { v: string; pages: number[]; made: string }; // pages: the "after" value each page starts from
const key = (v: string, i: number) => `ads/${v}/${i}`;

const row = (mine: boolean) => `json_object('data', json(j.data), 'run', j.run, 'first_seen', j.first_seen, 'posted', j.posted,
    'closed_on', COALESCE(j.closed_on, CASE WHEN j.closes < ?1 THEN j.closes END), 'mark', ${mine ? 'm.mark' : 'NULL'}, 'marked_on', ${mine ? 'substr(m.updated,1,10)' : 'NULL'},
    'ai', CASE WHEN s.answer IS NOT NULL THEN json_object('role', s.answer, 'sure', s.sure, 'entry', s.raw->>'entry', 'italian', s.raw->>'italian') END,
    'app', ${mine ? `CASE WHEN a.id IS NOT NULL THEN json_object('stage', a.stage, 'note', a.note, 'cv', a.cv, 'changed', substr(a.changed,1,10)) END` : 'NULL'}) x`;
const AI = `LEFT JOIN ai_sort s ON s.id=j.id AND s.model='${ASK}'`, MINE = `LEFT JOIN marks m ON m.id=j.id LEFT JOIN apps a ON a.id=j.id ${AI}`;
const page = (inner: string) => `SELECT '[' || COALESCE(group_concat(x), '') || ']' ads, count(*) n, max(rid) last FROM (SELECT j.rowid rid, ${inner} ORDER BY j.rowid LIMIT ${PAGE})`;
const OPEN = `j.closed_on IS NULL AND (j.closes IS NULL OR j.closes >= ?1) AND j.first_seen >= ?3`;
// The free plan allows very little computing per call, so the database writes the JSON itself.
export const adsPage = (where: string) => page(`${row(true)} FROM jobs j ${MINE} WHERE j.data IS NOT NULL AND j.rowid > ?2 AND (${where})`);
export const RECENT = `m.mark IS NOT NULL OR (${OPEN})`;
const SHARED = page(`${row(false)} FROM jobs j ${AI} WHERE j.data IS NOT NULL AND j.rowid > ?2 AND ${OPEN}`);
/** Only the ads you marked or wrote about. CROSS JOIN makes the database start from your short list. */
export const OWN = page(`${row(true)} FROM (SELECT id FROM marks UNION SELECT id FROM apps) u CROSS JOIN jobs j ON j.id=u.id ${MINE} WHERE j.data IS NOT NULL AND j.rowid > ?2 AND (m.mark IS NOT NULL OR (${OPEN}))`);

const today = () => new Date().toISOString().slice(0, 10);
export const since = () => new Date(Date.now() - (CLEAR_DAYS + 4) * 864e5).toISOString();
type Row = { ads: string; n: number; last: number | null };
const body = (r: Row) => `{"ads":${r.ads},"next":${r.n === PAGE ? r.last : null}}`;
export async function readPage(db: D1Database, sql: string, after: number, third: string | number = since()) { return body((await db.prepare(sql).bind(today(), after, third).first<Row>())!); }

/** Small changes to the database that this version needs. Safe to run again. */
const NOTE = `setup 1, text ${VERSION}`;
export async function setup(db: D1Database) {
  await db.batch(['CREATE TABLE IF NOT EXISTS kept (key TEXT PRIMARY KEY, value TEXT NOT NULL)', 'CREATE TABLE IF NOT EXISTS usage (day TEXT PRIMARY KEY, reads INTEGER NOT NULL, writes INTEGER NOT NULL)', WAIT_INDEX].map(q => db.prepare(q)));
}
export const noTable = (e: unknown) => /no such table/i.test(String((e as Error)?.message ?? e));
/** True once all stored ads have been read with the current text rules, so the timer need not look through them. */
export async function tidied(db: D1Database): Promise<boolean> {
  try { return (await db.prepare(`SELECT value FROM kept WHERE key='note'`).first<{ value: string }>())?.value === NOTE; } catch (e) { if (!noTable(e)) throw e; await setup(db); return false; }
}
export const setTidied = (db: D1Database) => db.prepare(`INSERT OR REPLACE INTO kept VALUES ('note', ?)`).bind(NOTE).run();

/** The ads changed: make new pages. Until they are ready, visitors keep the old ones. */
export async function renew(db: D1Database) {
  const save = () => db.prepare(`INSERT OR REPLACE INTO kept VALUES ('build', ?)`).bind(JSON.stringify({ v: crypto.randomUUID().slice(0, 8), pages: [0] })).run();
  try { await save(); } catch (e) { if (!noTable(e)) throw e; await setup(db); await save(); }
}

/** Writes the next few pages. Returns true while there is more to do. */
export async function build(db: D1Database, kv?: KVNamespace): Promise<boolean> {
  if (!kv) return false;
  const old = (await db.prepare(`SELECT value FROM kept WHERE key='build'`).first<{ value: string }>().catch(async e => { if (!noTable(e)) throw e; await setup(db); return null; }))?.value;
  if (!old) return false;
  const b = JSON.parse(old) as { v: string; pages: number[] };
  for (let i = 0; i < PAGES_PER_CALL; i++) {
    const at = b.pages.length - 1, r = (await db.prepare(SHARED).bind(today(), b.pages[at], since()).first<Row>())!;
    await kv.put(key(b.v, at), body(r), { expirationTtl: KEEP_DAYS * 86400 });
    if (r.n === PAGE) { b.pages.push(r.last!); continue; }
    const list: List = { ...b, made: new Date().toISOString() };
    // Only if no newer build started meanwhile.
    const mine = await db.prepare(`DELETE FROM kept WHERE key='build' AND value=?`).bind(old).run();
    if (!mine.meta.changes) return true;
    await db.prepare(`INSERT OR REPLACE INTO kept VALUES ('list', ?)`).bind(JSON.stringify(list)).run();
    return false;
  }
  await db.prepare(`UPDATE kept SET value=? WHERE key='build' AND value=?`).bind(JSON.stringify(b), old).run();
  return true;
}
/** One ready-made page. Its address never changes its content, so the browser may keep it. */
export async function cached(kv: KVNamespace | undefined, v: string, i: number): Promise<string | null> { return /^[\w-]{1,40}$/.test(v) && kv ? kv.get(key(v, i), { cacheTtl: 3600 }) : null; }

// The free plan stops the database after 5 million rows read or 100,000 written in a day, so the site counts them.
export type Used = { reads: number; writes: number };
export function counted(real: D1Database, used: Used): D1Database {
  const note = (m: any) => { used.reads += m?.rows_read ?? 0; used.writes += m?.rows_written ?? 0; };
  const raw = new WeakMap<object, D1PreparedStatement>();
  const wrap = (s: D1PreparedStatement): any => {
    const run = async () => { const r = await s.all(); note(r.meta); return r; };
    const o = { bind: (...a: unknown[]) => wrap(s.bind(...a)), all: run, run, first: async (c?: string) => { const x = (await run()).results[0] as any; return x ? (c ? x[c] : x) : null; } };
    raw.set(o, s); return o;
  };
  return { prepare: (q: string) => wrap(real.prepare(q)), batch: async (l: object[]) => { const r = await real.batch(l.map(x => raw.get(x)!)); r.forEach(x => note(x.meta)); return r; } } as unknown as D1Database;
}
export async function saveUsed(db: D1Database, u: Used) {
  if (!u.reads && !u.writes) return;
  await db.prepare(`INSERT INTO usage VALUES (?1,?2,?3) ON CONFLICT(day) DO UPDATE SET reads=reads+?2, writes=writes+?3`).bind(today(), u.reads + 1, u.writes + 1).run().catch(() => {}); // never in the way of the real work
}
