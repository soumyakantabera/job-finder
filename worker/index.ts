import { CLEAR_DAYS, SOURCES } from '../shared/keywords.ts';
import { enabled, reread, start, step, tick } from './steps.ts';
import { SORTED, sortAds, WAITING } from './ai.ts';
import { BadCv, file, list, remove, save, toText } from './cv.ts';
import type { Keys } from './apis.ts';

type Env = Keys & { DB: D1Database; AI: Ai; ASSETS: Fetcher; APP_PASSCODE?: string };
const STAGES = ['sent', 'interview', 'offer', 'rejected'];
const MARKS = ['saved', 'applied', 'skipped'];
const json = (d: unknown, status = 200) => Response.json(d, { status, headers: { 'cache-control': 'no-store' } });

// The free plan allows very little computing per call. So the database writes the JSON itself, in pages,
// and the browser does the rest (see toAd and withoutCopies in shared/keywords.ts).
const PAGE = 250;
const adsPage = (where: string) => `SELECT '[' || COALESCE(group_concat(x), '') || ']' ads, count(*) n, max(rid) last FROM (
  SELECT j.rowid rid, json_object('data', json(j.data), 'run', j.run, 'first_seen', j.first_seen, 'posted', j.posted,
    'closed_on', COALESCE(j.closed_on, CASE WHEN j.closes < ?1 THEN j.closes END), 'mark', m.mark, 'marked_on', substr(m.updated,1,10),
    'ai', CASE WHEN s.answer IS NOT NULL THEN json_object('role', s.answer, 'sure', s.sure, 'entry', s.raw->>'entry', 'italian', s.raw->>'italian') END,
    'app', CASE WHEN a.id IS NOT NULL THEN json_object('stage', a.stage, 'note', a.note, 'cv', a.cv, 'changed', substr(a.changed,1,10)) END) x
  FROM jobs j LEFT JOIN marks m ON m.id=j.id LEFT JOIN apps a ON a.id=j.id LEFT JOIN ai_sort s ON s.id=j.id AND ${SORTED} WHERE j.data IS NOT NULL AND j.rowid > ?2 AND (${where}) ORDER BY j.rowid LIMIT ${PAGE})`;
async function sendAds(q: D1PreparedStatement) {
  const r = (await q.first<{ ads: string; n: number; last: number | null }>())!;
  return new Response(`{"ads":${r.ads},"next":${r.n === PAGE ? r.last : null}}`, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}

async function allowed(req: Request, env: Env) {
  const sent = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', e = new TextEncoder();
  const [a, b] = await Promise.all([sent, env.APP_PASSCODE!].map(s => crypto.subtle.digest('SHA-256', e.encode(s))));
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(a, b);
}

export default {
  async fetch(req, env) {
    try { return await answer(req, env); } catch (e) {
      if (e instanceof BadCv) { console.error(e.code, e.detail); return json({ error: 'CV not read', code: e.code, detail: e.detail.slice(0, 200) }, 400); }
      const m = String((e as Error)?.message ?? e), db = /D1_|SQLITE/i.test(m);
      console.error(new URL(req.url).pathname, m);
      return json({ error: 'The server failed', code: db ? (/limit|exceeded|quota/i.test(m) ? 'DB_LIMIT' : 'DB') : '1101' }, 500);
    }
  },
  async scheduled(_c, env) { const p = await tick(env.DB, env); console.log(JSON.stringify(p)); if (!p.running) console.log(JSON.stringify(await sortAds(env.DB, env.AI, 10))); },
} satisfies ExportedHandler<Env>;

async function answer(req: Request, env: Env): Promise<Response> {
    const { pathname, searchParams } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.APP_PASSCODE) return json({ error: 'No passcode is set', code: 'NO_PASSCODE' }, 503);
    if (!(await allowed(req, env))) return json({ error: 'Wrong passcode' }, 401);

    const today = new Date().toISOString().slice(0, 10), after = Number(searchParams.get('after')) || 0;
    if (pathname === '/api/jobs' && req.method === 'GET') {
      // Nothing is ever deleted. This list holds what the tabs need: marked ads and recent open ads.
      const days = (n: number) => new Date(Date.now() - n * 864e5).toISOString();
      return sendAds(env.DB.prepare(adsPage('m.mark IS NOT NULL OR (j.closed_on IS NULL AND (j.closes IS NULL OR j.closes >= ?1) AND j.first_seen >= ?3)')).bind(today, after, days(CLEAR_DAYS + 4)));
    }
    if (pathname === '/api/run' && req.method === 'GET') // everything one refresh found, also closed and cleared ads
      return sendAds(env.DB.prepare(adsPage('j.run = ?3')).bind(today, after, Number(searchParams.get('id')) || 0));
    if (pathname === '/api/state' && req.method === 'GET') {
      const [feeds, runs, queue, sorting] = await env.DB.batch<any>([
        env.DB.prepare('SELECT source, error FROM feeds'), env.DB.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 400'), env.DB.prepare(`SELECT count(*) n FROM jobs WHERE state='queued'`),
        env.DB.prepare(WAITING),
      ]);
      const on = enabled(env);
      return json({ feeds: feeds.results, runs: runs.results, adsLeft: queue.results[0].n, toSort: sorting.results[0].n, noKey: Object.keys(SOURCES).filter(s => !on.includes(s)) });
    }
    if (pathname === '/api/texts' && req.method === 'POST') {
      const ids = (await req.json<{ ids?: unknown }>().catch(() => null))?.ids;
      if (!Array.isArray(ids) || ids.length > 100) return json({ error: 'Send up to 100 ids' }, 400);
      const r = await env.DB.prepare('SELECT id, full_text t FROM jobs WHERE id IN (SELECT value FROM json_each(?))').bind(JSON.stringify(ids)).all<{ id: string; t: string }>();
      return json(Object.fromEntries(r.results.map(x => [x.id, x.t ?? ''])));
    }
    if (pathname === '/api/mark' && req.method === 'POST') {
      const b = await req.json<{ id?: unknown; mark?: unknown }>().catch(() => null);
      if (typeof b?.id !== 'string' || b.id.length > 100 || (b.mark !== null && !MARKS.includes(b.mark as string))) return json({ error: 'Bad mark' }, 400);
      await (b.mark === null
        ? env.DB.prepare('DELETE FROM marks WHERE id=?').bind(b.id)
        : env.DB.prepare('INSERT INTO marks VALUES (?1,?2,?3) ON CONFLICT(id) DO UPDATE SET mark=?2, updated=?3').bind(b.id, b.mark, new Date().toISOString())).run();
      return json({ ok: true });
    }
    if (pathname === '/api/app' && req.method === 'POST') { // only the fields that are sent change
      const b = await req.json<Record<string, unknown>>().catch(() => null), { id, stage = null, note = null, cv } = b ?? {};
      if (typeof id !== 'string' || id.length > 100 || (stage !== null && !STAGES.includes(stage as string)) || (note !== null && (typeof note !== 'string' || note.length > 2000)) || (cv != null && !/^[a-z]+-(it|en)$/.test(String(cv)))) return json({ error: 'Bad status' }, 400);
      await env.DB.prepare(`INSERT INTO apps (id, stage, note, cv, changed) VALUES (?1, COALESCE(?2,'sent'), COALESCE(?3,''), ?4, CASE WHEN ?2 IS NULL THEN '' ELSE ?5 END)
        ON CONFLICT(id) DO UPDATE SET stage=COALESCE(?2,stage), note=COALESCE(?3,note), cv=CASE WHEN ?6 THEN ?4 ELSE cv END, changed=CASE WHEN ?2 IS NULL THEN changed ELSE ?5 END`).bind(id, stage, note, cv ?? null, new Date().toISOString(), cv === undefined ? 0 : 1).run();
      return json({ ok: true });
    }
    if (pathname === '/api/refresh' && req.method === 'POST') { await start(env.DB, 'manual'); return json(await step(env.DB, env)); }
    if (pathname === '/api/reread' && req.method === 'POST') return json({ left: await reread(env.DB) });
    if (pathname === '/api/cvs' && req.method === 'GET') return json(await list(env.DB));
    if (pathname === '/api/cv' && req.method === 'GET') return json((await file(env.DB, searchParams.get('slot') ?? '')) ?? { name: '', file: null });
    if (pathname === '/api/cv/text' && req.method === 'POST') return json({ md: await toText(env.AI, decodeURIComponent(req.headers.get('x-name') ?? ''), await req.arrayBuffer()) });
    if (pathname === '/api/cv' && req.method === 'POST') { await save(env.DB, await req.json<any>().catch(() => null)); return json({ ok: true }); }
    if (pathname === '/api/cv/delete' && req.method === 'POST') { await remove(env.DB, String((await req.json<any>().catch(() => null))?.slot ?? '')); return json({ ok: true }); }
    if (pathname === '/api/sort' && req.method === 'POST') return json(await sortAds(env.DB, env.AI, 8));
    if (pathname === '/api/step' && req.method === 'POST') return json(await step(env.DB, env));
    return json({ error: 'Not found' }, 404);
}
