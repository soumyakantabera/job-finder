import { SOURCES, withoutCopies, type Job } from '../shared/keywords.ts';
import { enabled, start, step, tick } from './steps.ts';
import type { Keys } from './apis.ts';

type Env = Keys & { DB: D1Database; ASSETS: Fetcher; APP_PASSCODE?: string };
const MARKS = ['saved', 'applied', 'skipped'];
const json = (d: unknown, status = 200) => Response.json(d, { status, headers: { 'cache-control': 'no-store' } });

async function allowed(req: Request, env: Env) {
  const sent = req.headers.get('authorization')?.replace(/^Bearer /, '') ?? '', e = new TextEncoder();
  const [a, b] = await Promise.all([sent, env.APP_PASSCODE!].map(s => crypto.subtle.digest('SHA-256', e.encode(s))));
  return (crypto.subtle as unknown as { timingSafeEqual(a: ArrayBuffer, b: ArrayBuffer): boolean }).timingSafeEqual(a, b);
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    if (!env.APP_PASSCODE) return json({ error: 'Set a passcode first: npx wrangler secret put APP_PASSCODE' }, 503);
    if (!(await allowed(req, env))) return json({ error: 'Wrong passcode' }, 401);

    if (pathname === '/api/jobs' && req.method === 'GET') {
      // Closed ads stay in the database. The list shows the last 60 days of them, and every one you marked.
      const month = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10), today = new Date().toISOString().slice(0, 10);
      const [jobs, feeds, runs, queue] = await env.DB.batch<any>([
        env.DB.prepare(`SELECT j.data, j.run, j.first_seen, j.posted, j.closes, COALESCE(j.closed_on, CASE WHEN j.closes < ?1 THEN j.closes END) closed_on, m.mark, substr(m.updated,1,10) marked_on
          FROM jobs j LEFT JOIN marks m ON m.id=j.id WHERE j.data IS NOT NULL AND (j.closed_on IS NULL OR j.closed_on >= ?2 OR m.mark IS NOT NULL)`).bind(today, month),
        env.DB.prepare('SELECT source, error FROM feeds'),
        env.DB.prepare('SELECT * FROM runs ORDER BY id DESC LIMIT 30'),
        env.DB.prepare(`SELECT count(*) n FROM jobs WHERE state='queued'`),
      ]);
      const dayAgo = new Date(Date.now() - 864e5).toISOString();
      return json({
        jobs: withoutCopies(jobs.results.map(r => ({ ...JSON.parse(r.data), firstSeen: r.first_seen, closedOn: r.closed_on, mark: r.mark, markedOn: r.marked_on,
          isNew: r.first_seen >= dayAgo && (r.run > 1 || (r.posted ?? '') >= dayAgo.slice(0, 10)) }) as Job)), // in the first refresh, go by the posting date
        feeds: feeds.results, runs: runs.results, adsLeft: queue.results[0].n,
        noKey: Object.keys(SOURCES).filter(s => !enabled(env).includes(s)),
      });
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
    if (pathname === '/api/refresh' && req.method === 'POST') { await start(env.DB, 'manual'); return json(await step(env.DB, env)); }
    if (pathname === '/api/step' && req.method === 'POST') return json(await step(env.DB, env));
    return json({ error: 'Not found' }, 404);
  },
  async scheduled(_c, env) { console.log(JSON.stringify(await tick(env.DB, env))); },
} satisfies ExportedHandler<Env>;
