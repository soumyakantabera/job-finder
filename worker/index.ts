import { SOURCES } from '../shared/keywords.ts';
import { enabled, reread, start, step, tick } from './steps.ts';
import { sortAds, WAITING } from './ai.ts';
import { adsPage, build, cached, counted, noTable, OWN, RECENT, readPage, saveUsed, setup, type List } from './cache.ts';
import { BadCv, file, list, remove, save, toText } from './cv.ts';
import type { Keys } from './apis.ts';

type Env = Keys & { DB: D1Database; CACHE?: KVNamespace; AI: Ai; ASSETS: Fetcher; APP_PASSCODE?: string };
const STAGES = ['sent', 'interview', 'offer', 'rejected'];
const MARKS = ['saved', 'applied', 'skipped'];
const text = (b: string, keep = 'no-store') => new Response(b, { headers: { 'content-type': 'application/json', 'cache-control': keep } });
const json = (d: unknown, status = 200) => Response.json(d, { status, headers: { 'cache-control': 'no-store' } });

async function allowed(req: Request, env: Env) {
  const sent = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', e = new TextEncoder();
  const [a, b] = await Promise.all([sent, env.APP_PASSCODE!].map(s => crypto.subtle.digest('SHA-256', e.encode(s))));
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(a, b);
}

export default {
  async fetch(req, real, ctx) {
    const used = { reads: 0, writes: 0 }, env = { ...real, DB: counted(real.DB, used) };
    try { return await answer(req, env); } catch (e) {
      if (e instanceof BadCv) { console.error(e.code, e.detail); return json({ error: 'CV not read', code: e.code, detail: e.detail.slice(0, 200) }, 400); }
      const m = String((e as Error)?.message ?? e), db = /D1_|SQLITE/i.test(m);
      console.error(new URL(req.url).pathname, m);
      return json({ error: 'The server failed', code: db ? (/limit|exceeded|quota/i.test(m) ? 'DB_LIMIT' : 'DB') : '1101' }, 500);
    } finally { ctx.waitUntil(saveUsed(real.DB, used)); }
  },
  async scheduled(_c, real) { const used = { reads: 0, writes: 0 }, env = { ...real, DB: counted(real.DB, used) };
    try { const p = await tick(env.DB, env); console.log(JSON.stringify(p)); if (!p.running) console.log(JSON.stringify(await sortAds(env.DB, env.AI, 10))); } finally { await saveUsed(real.DB, used); } },
} satisfies ExportedHandler<Env>;

async function answer(req: Request, env: Env): Promise<Response> {
    const { pathname, searchParams } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.APP_PASSCODE) return json({ error: 'No passcode is set', code: 'NO_PASSCODE' }, 503);
    if (!(await allowed(req, env))) return json({ error: 'Wrong passcode' }, 401);

    const after = Number(searchParams.get('after')) || 0;
    if (pathname === '/api/jobs' && req.method === 'GET') {
      // Nothing is ever deleted. This list holds what the tabs need: marked ads and recent open ads.
      const ready = await cached(env.CACHE, searchParams.get('v') ?? '', Number(searchParams.get('p')) || 0);
      return ready ? text(ready, 'private, max-age=864000, immutable') : text(await readPage(env.DB, adsPage(RECENT), after));
    }
    if (pathname === '/api/mine' && req.method === 'GET') return text(await readPage(env.DB, OWN, after));
    if (pathname === '/api/run' && req.method === 'GET') // everything one refresh found, also closed and cleared ads
      return text(await readPage(env.DB, adsPage('j.run = ?3'), after, Number(searchParams.get('id')) || 0));
    if (pathname === '/api/state' && req.method === 'GET') return state(env);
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
    if (pathname === '/api/build' && req.method === 'POST') return json({ more: await build(env.DB, env.CACHE) });
    return json({ error: 'Not found' }, 404);
}

/** Where everything stands. The last answer is kept in KV, so your ads still show when the database is blocked for the day. */
async function state(env: Env): Promise<Response> {
  const on = enabled(env), noKey = Object.keys(SOURCES).filter(s => !on.includes(s));
  const ask = async () => {
    const [feeds, runs, queue, sorting, kept, usage] = await env.DB.batch<any>([
      env.DB.prepare('SELECT source, error FROM feeds'), env.DB.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 400'), env.DB.prepare(`SELECT count(*) n FROM jobs WHERE state='queued'`),
      env.DB.prepare(WAITING), env.DB.prepare(`SELECT key, value FROM kept WHERE key IN ('list','build')`), env.DB.prepare('SELECT * FROM usage ORDER BY day DESC LIMIT 7'),
    ]);
    const list = kept.results.find((x: any) => x.key === 'list')?.value;
    return { feeds: feeds.results, runs: runs.results, adsLeft: queue.results[0].n, toSort: sorting.results[0].n, noKey, usage: usage.results,
      list: env.CACHE && list ? (JSON.parse(list) as List) : null, building: !!env.CACHE && kept.results.some((x: any) => x.key === 'build') };
  };
  try {
    const s = await ask().catch(async e => { if (!noTable(e)) throw e; await setup(env.DB); return ask(); });
    try { // once for each new list
      if (env.CACHE && s.list && (await env.CACHE.get('state-of')) !== s.list.v) { await env.CACHE.put('state', JSON.stringify(s)); await env.CACHE.put('state-of', s.list.v); }
    } catch (e) { console.error('state not kept:', String(e)); }
    return json(s);
  } catch (e) {
    const last = await env.CACHE?.get('state');
    if (!last) throw e;
    console.error('/api/state from the cache:', String((e as Error)?.message ?? e));
    return json({ ...JSON.parse(last), noKey, toSort: 0, building: false, stale: true });
  }
}
