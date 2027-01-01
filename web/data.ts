import { toAd, withoutCopies, type Job } from '../shared/keywords';
export type Run = { id: number; kind: string; started: string; finished: string | null; added: number | null; closed: number | null };
export type Data = { jobs: Job[]; feeds: { source: string; error: string | null }[]; runs: Run[]; adsLeft: number; noKey: string[] };
export type Progress = { running: boolean; did: string; waiting?: boolean; agenciesLeft: number; adsLeft: number; agencies?: Agency[] };
export type Agency = { source: string; listed: boolean; page: number; pages: number; opened: number; total: number };

export const PREVIEW = import.meta.env.MODE === 'preview';
export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
export class WrongPasscode extends Error {}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** When the server is over its limit for a moment (5xx), waits and tries again. */
async function api<T>(path: string, body?: unknown, tries = 4): Promise<T> {
  const again = async (e: Error) => { if (tries <= 1) throw e; await pause((5 - tries) * 2500); return api<T>(path, body, tries - 1); };
  let r: Response;
  try { r = await call(path, body); } catch { return again(new Error('No connection to the server.')); }
  if (r.status >= 500 && !(r.headers.get('content-type') ?? '').includes('json')) return again(new Error('The server is over its limit. Wait a minute and reload the page.'));
  const d = await r.json().catch(() => ({})) as any;
  if (r.status === 401) throw new WrongPasscode(d.error);
  if (!r.ok) throw new Error(d.error ?? `The server answered ${r.status}.`);
  return d;
}
/** Reads a long list page by page. */
async function pages(path: string): Promise<Job[]> {
  const out: Job[] = [];
  for (let after: number | null = 0; after !== null;) { const p: { ads: any[]; next: number | null } = await api(`${path}${path.includes('?') ? '&' : '?'}after=${after}`); out.push(...p.ads.map(toAd)); after = p.next; }
  return out;
}
const call = (path: string, body?: unknown) => fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${store.get('passcode') ?? ''}`, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

// The preview reads a saved test run and keeps marks in this browser only.
const file = (f: string) => fetch(f).then(r => r.json() as Promise<any>);
const own = () => { try { return JSON.parse(store.get('marks') ?? '{}'); } catch { return {}; } };
let saved: Promise<{ id: string; text: string }[]> | undefined;

export async function load(): Promise<Data> {
  if (!PREVIEW) { const [state, jobs] = [await api<Omit<Data, 'jobs'>>('/api/state'), await pages('/api/jobs')]; return { ...state, jobs: withoutCopies(jobs) }; }
  const [meta, jobs] = await Promise.all([file('meta.json'), file('jobs.json')]), m = own();
  return { ...meta, jobs: jobs.map((j: Job) => (j.id in m ? { ...j, mark: m[j.id] } : j)) };
}
export async function runAds(id: number): Promise<Job[]> {
  return PREVIEW ? (await load()).jobs.filter(j => j.run === id) : pages(`/api/run?id=${id}`);
}
export async function mark(id: string, m: string | null) {
  if (PREVIEW) store.set('marks', JSON.stringify({ ...own(), [id]: m })); else await api('/api/mark', { id, mark: m });
}
export async function texts(ids: string[]): Promise<Record<string, string>> {
  if (PREVIEW) { const t = await (saved ??= file('texts.json')); return Object.fromEntries(t.filter((x: any) => ids.includes(x.id)).map((x: any) => [x.id, x.text])); }
  const out = {};
  for (let i = 0; i < ids.length; i += 100) Object.assign(out, await api('/api/texts', { ids: ids.slice(i, i + 100) }));
  return out;
}
export const reread = () => api<{ left: number }>('/api/reread', {});
export const refreshNow = () => api<Progress>('/api/refresh', {});
export const nextStep = () => api<Progress>('/api/step', {});
