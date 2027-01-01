import { body, type Cv } from '../shared/cv';
import { explain, type Problem } from '../shared/errors';
import { toAd, withoutCopies, type Job } from '../shared/keywords';
export type Run = { id: number; kind: string; started: string; finished: string | null; added: number | null; closed: number | null };
export type Data = { jobs: Job[]; feeds: { source: string; error: string | null }[]; runs: Run[]; adsLeft: number; toSort?: number; noKey: string[] };
export type Progress = { running: boolean; did: string; waiting?: boolean; agenciesLeft: number; adsLeft: number; agencies?: Agency[] };
export type Agency = { source: string; listed: boolean; page: number; pages: number; opened: number; total: number };

export const PREVIEW = import.meta.env.MODE === 'preview';
export const store = {
  get: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private window */ } },
};
export class WrongPasscode extends Error {}
export class ServerError extends Error { constructor(public problem: Problem) { super(problem.title); } }
export type Logged = Problem & { at: string; what: string };
/** The last 20 problems, kept in this browser. */
export const problems = (): Logged[] => { try { return JSON.parse(store.get('problems') ?? '[]'); } catch { return []; } };
function log(p: Problem, path: string) {
  const what = path.startsWith('/api/mark') ? 'Saving a mark' : path.startsWith('/api/app') ? 'Saving a status' : /refresh|step/.test(path) ? 'Refreshing' : path.startsWith('/api/texts') ? 'Loading ad texts' : path.startsWith('/api/cv') ? 'Working with a CV' : path.startsWith('/api/reread') ? 'Reading ad texts again' : 'Loading the ads';
  store.set('problems', JSON.stringify([{ ...p, what, at: new Date().toISOString() }, ...problems()].slice(0, 20)));
}

const pause = (ms: number) => new Promise(r => setTimeout(r, ms));
/** When the server is over its limit for a moment (5xx), waits and tries again. */
async function api<T>(path: string, body?: unknown, tries = 4): Promise<T> {
  const failed = async (p: Problem, retry: boolean): Promise<T> => {
    if (retry && tries > 1) { await pause((5 - tries) * 2500); return api<T>(path, body, tries - 1); }
    log(p, path); throw new ServerError(p);
  };
  let r: Response;
  try { r = await call(path, body); } catch { return failed(explain(0, '', 'OFFLINE'), true); }
  const text = await r.text().catch(() => '');
  if (r.ok) try { return JSON.parse(text); } catch { return failed(explain(503), true); }
  let code = ''; try { code = JSON.parse(text).code ?? ''; } catch { /* Cloudflare's own error page */ }
  const p = explain(r.status, text.slice(0, 4000), code);
  if (r.status === 401) throw new WrongPasscode(p.title);
  return failed(p, r.status >= 500 && code !== 'NO_PASSCODE' && !/LIMIT|1027/.test(p.code + code));
}
/** Reads a long list page by page. */
async function pages(path: string, seen?: (n: number) => void): Promise<Job[]> {
  const out: Job[] = [];
  for (let after: number | null = 0; after !== null;) { const p: { ads: any[]; next: number | null } = await api(`${path}${path.includes('?') ? '&' : '?'}after=${after}`); out.push(...p.ads.map(toAd)); after = p.next; seen?.(out.length); }
  return out;
}
const call = (path: string, body?: unknown) => fetch(path, { method: body === undefined ? 'GET' : 'POST', headers: { authorization: `Bearer ${store.get('passcode') ?? ''}`, ...(body instanceof File ? { 'x-name': encodeURIComponent(body.name), 'content-type': 'application/octet-stream' } : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : body instanceof File ? body : JSON.stringify(body) });

// The preview reads a saved test run and keeps marks in this browser only.
const file = (f: string) => fetch(f).then(r => r.json() as Promise<any>);
const own = () => { try { return JSON.parse(store.get('marks') ?? '{}'); } catch { return {}; } };
let saved: Promise<{ id: string; text: string }[]> | undefined;

export async function load(seen?: (n: number) => void): Promise<Data> {
  if (!PREVIEW) { const [state, jobs] = [await api<Omit<Data, 'jobs'>>('/api/state'), await pages('/api/jobs', seen)]; return { ...state, jobs: withoutCopies(jobs) }; }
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
export const sortNext = () => api<{ left: number; error?: string }>('/api/sort', {});
const dataUrl = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => no(new Error('The file could not be opened.')); r.readAsDataURL(f); });
export const loadCvs = (): Promise<Cv[]> => (PREVIEW ? Promise.resolve([]) : api<Cv[]>('/api/cvs').then(l => (Array.isArray(l) ? l : [])));
export const cvFile = (slot: string) => api<{ name: string; file: string | null }>(`/api/cv?slot=${slot}`);
export const removeCv = (slot: string) => api('/api/cv/delete', { slot });
export async function readFile(f: File) {
  const { md } = await api<{ md: string }>('/api/cv/text', f);
  if (body(md).replace(/[^a-zà-ù]/gi, '').length < 200) throw new ServerError(explain(400, '', 'CV_READ'));
  return md;
}
export async function saveCv(slot: string, f: File, md: string) {
  await api('/api/cv', { slot, name: f.name, size: f.size, md, file: f.size < 1_250_000 ? await dataUrl(f) : null });
}
export const saveApp = (id: string, patch: object) => (PREVIEW ? Promise.resolve() : api('/api/app', { id, ...patch }));
export const refreshNow = () => api<Progress>('/api/refresh', {});
export const nextStep = () => api<Progress>('/api/step', {});
