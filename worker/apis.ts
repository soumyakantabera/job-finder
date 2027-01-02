import type { Stored } from '../shared/keywords.ts';
import { CITIES } from '../shared/keywords.ts';
import { flags, matchRoles, norm } from './match.ts';
import { locate, near } from './geo.ts';
import { date, lines, pay, plain, tidy } from './parse.ts';

export type Keys = { JOOBLE_KEY?: string; ADZUNA_APP_ID?: string; ADZUNA_APP_KEY?: string };
export type Item = { job: Stored; text: string };
/** Job search engines: each answer already holds the ads, so no ad page is opened. Read once a day to respect their limits. */
export type Api = { ready(k: Keys): boolean; count: number; request(i: number, k: Keys): Request; read(body: string): Item[] };

// These agencies are read directly, with the full ad, so their copies are left out.
const DIRECT = /\b(adecco|randstad|manpower|synergie|michael page|hays|gi group|gigroup|lhh|axl)\b|^umana\b/;

function item(source: string, r: { id: string; title: string; company: string; place: string; province?: string; lat?: number; lon?: number; url: string; snippet: string; pay: string; contract: string; posted: string | null }): Item[] {
  const title = tidy(plain(r.title)), company = plain(r.company), roles = matchRoles(title);
  if (!r.id || !/^https:\/\//.test(r.url) || !roles.length || DIRECT.test(norm(company))) return [];
  const point = r.lat && r.lon ? { lat: r.lat, lon: r.lon, approx: false } : locate([r.place], r.province);
  const close = point ? near(point) : {};
  if (point && !Object.keys(close).length) return [];
  const text = lines(r.snippet);
  return [{ text, job: {
    id: `${source}:${r.id}`, source, url: r.url, title, company, roles, place: r.place, lat: point?.lat ?? null, lon: point?.lon ?? null, approx: point?.approx ?? true, near: close,
    pay: r.pay, contract: r.contract, posted: r.posted, closes: null, ...flags(title, text),
  } }];
}

/** "Moncalieri (TO)" or "Torino, TO" as town and province. */
export const town = (s: string): [string, string?] => { const m = s.match(/^(.+?)\s*\(([A-Za-z]{2})\)\s*$/); if (m) return [m[1].trim(), m[2].toUpperCase()]; const [a, b] = s.split(',').map(x => x.trim()); return [a, b]; };

const TYPE: Record<string, string> = { 'full-time': 'Full time', 'part-time': 'Part time', full_time: 'Full time', part_time: 'Part time', permanent: 'Permanent', contract: 'Fixed term', temporary: 'Temporary', internship: 'Internship',
  'tempo pieno': 'Full time', 'tempo indeterminato': 'Permanent', 'tempo determinato': 'Fixed term', stage: 'Internship', apprendistato: 'Apprenticeship' };
const type = (...v: unknown[]) => { const t = v.map(x => String(x ?? '').trim()).filter(Boolean).map(x => TYPE[x.toLowerCase()] ?? x); return (t.length > 1 ? t.filter(x => x !== 'Full time') : t).join(', '); };

// Jooble: 100 requests a day for each key. 18 searches in 5 cities = 90.
const J_WORDS = ['contabile', 'impiegato amministrativo contabile', 'junior accountant', 'ciclo passivo', 'controllo di gestione', 'controller', 'financial analyst', 'tesoreria', 'credit specialist', 'ufficio crediti',
  'risk compliance', 'junior auditor', 'back office bancario', 'filiale bancaria', 'back office assicurativo', 'corporate finance', 'data analyst', 'business analyst'];
// Adzuna: about 1,000 requests a month on the free plan. 3 word lists, 5 cities, 2 pages = 30 a day.
const A_WORDS = ['contabile contabilità accountant accounting amministrativo amministrativa',
  'controller controlling finance financial tesoreria treasury crediti credit bilancio tax fiscale',
  'analyst analista risk compliance auditor audit bancario bancaria assicurativo underwriter leasing neolaureato'];

export const API: Record<string, Api> = {
  jooble: {
    ready: k => !!k.JOOBLE_KEY, count: J_WORDS.length * CITIES.length,
    // Jooble offers 40 or 80 km. Ask for 80, then keep what is inside 50.
    request: (i, k) => new Request(`https://it.jooble.org/api/${encodeURIComponent(k.JOOBLE_KEY!)}`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ keywords: J_WORDS[i % J_WORDS.length], location: CITIES[Math.floor(i / J_WORDS.length)].it, radius: '80', page: '1', ResultOnPage: 50, companysearch: 'false' }) }),
    read: body => {
      // Ids are longer than JavaScript numbers allow, so keep them as text.
      const d = JSON.parse(body.replace(/"id"\s*:\s*(-?\d+)/g, '"id":"$1"')) as { jobs?: any[] };
      if (!Array.isArray(d.jobs)) throw new Error('unexpected answer');
      return d.jobs.flatMap(j => { const [place, province] = town(String(j.location ?? ''));
        return item('jooble', { id: String(j.id ?? ''), title: String(j.title ?? ''), company: String(j.company ?? ''), place, province, url: String(j.link ?? ''), snippet: String(j.snippet ?? ''), pay: pay({ value: String(j.salary ?? '') }), contract: type(j.type), posted: date(j.updated) }); });
    },
  },
  adzuna: {
    ready: k => !!k.ADZUNA_APP_ID && !!k.ADZUNA_APP_KEY, count: A_WORDS.length * CITIES.length * 2,
    request: (i, k) => new Request(`https://api.adzuna.com/v1/api/jobs/it/search/${1 + (i % 2)}?${new URLSearchParams({ app_id: k.ADZUNA_APP_ID!, app_key: k.ADZUNA_APP_KEY!, results_per_page: '50',
      what_or: A_WORDS[Math.floor(i / 2) % A_WORDS.length], where: CITIES[Math.floor(i / 2 / A_WORDS.length)].it, distance: '50', max_days_old: '30', sort_by: 'date', 'content-type': 'application/json' })}`),
    read: body => {
      const d = JSON.parse(body) as { results?: any[] };
      if (!Array.isArray(d.results)) throw new Error('unexpected answer');
      return d.results.flatMap(j => { const area: string[] = j.location?.area ?? [];
        // Estimated pay is Adzuna's guess, not the employer's, so it is not shown.
        const real = String(j.salary_is_predicted ?? '0') !== '1' && (j.salary_min || j.salary_max);
        return item('adzuna', { id: String(j.id ?? ''), title: String(j.title ?? ''), company: String(j.company?.display_name ?? ''), place: area[area.length - 1] ?? String(j.location?.display_name ?? '').split(',')[0], province: area[2],
          lat: Number(j.latitude) || undefined, lon: Number(j.longitude) || undefined, url: String(j.redirect_url ?? '').replace(/^http:/, 'https:'), snippet: String(j.description ?? ''),
          pay: real ? pay({ value: { minValue: j.salary_min, maxValue: j.salary_max } }) : '', contract: type(j.contract_type, j.contract_time), posted: date(j.created) }); });
    },
  },
};
