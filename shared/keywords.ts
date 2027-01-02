// The approved keyword set. Edit here, then redeploy.
// `search` = phrases for Indeed links. `match` = word beginnings that must all
// be in an ad title, so "impiegat amministrativ" finds "Impiegato/a amministrativo/a".
export type Role = { id: string; name: string; on: boolean; search: string[]; match: string[] };

export const ROLES: Role[] = [
  { id: 'accounting', name: 'Accounting', on: true,
    search: ['contabile junior', 'impiegato contabile', 'impiegato amministrativo contabile', 'addetto contabilità', 'junior accountant', 'accounting specialist'],
    match: ['contabil', 'accountant', 'accounting'] },
  { id: 'apar', name: 'Supplier and customer accounts', on: true,
    search: ['ciclo passivo', 'ciclo attivo', 'contabilità fornitori', 'contabilità clienti', 'accounts payable', 'accounts receivable', 'fatturazione'],
    match: ['ciclo passiv', 'ciclo attiv', 'contabil fornitor', 'contabil client', 'accounts payable', 'account payable', 'accounts receivable', 'account receivable', 'fatturazion', 'billing'] },
  { id: 'control', name: 'Controlling', on: true,
    search: ['controllo di gestione', 'junior controller', 'assistant controller', 'business controller', 'cost controller', 'industrial controller'],
    match: ['controllo gestione', 'controller', 'controlling'] },
  { id: 'fpa', name: 'Financial analyst', on: true,
    search: ['junior financial analyst', 'finance analyst', 'FP&A analyst', 'pianificazione e controllo', 'group reporting', 'finance specialist'],
    match: ['financial analyst', 'finance analyst', 'fp a', 'pianificazione controllo', 'group reporting', 'finance specialist', 'analista finanziari', 'finance junior', 'finanza controllo'] },
  { id: 'treasury', name: 'Treasury and tax', on: true,
    search: ['tesoreria', 'treasury analyst', 'bilancio consolidato', 'junior tax'],
    match: ['tesoreri', 'treasury', 'bilancio', 'consolidat', 'tax', 'fiscal'] },
  { id: 'credit', name: 'Credit', on: true,
    search: ['credit analyst', 'credit controller', 'credit specialist', 'ufficio crediti', 'recupero crediti'],
    match: ['credit analyst', 'credit control', 'credit specialist', 'credit collection', 'crediti', 'credito'] },
  { id: 'risk', name: 'Risk, compliance, audit', on: true,
    search: ['risk analyst', 'credit risk', 'junior compliance', 'antiriciclaggio', 'junior auditor', 'revisore junior', 'internal audit'],
    match: ['risk analyst', 'risk specialist', 'risk management', 'credit risk', 'compliance', 'antiriciclaggio', 'aml', 'auditor', 'internal audit', 'revisor', 'revisione contabil', 'revisione legal'] },
  { id: 'insurance', name: 'Insurance, pricing, leasing', on: true,
    search: ['junior underwriter', 'actuarial', 'pricing analyst', 'leasing', 'ufficio sinistri'],
    match: ['underwriter', 'actuarial', 'attuari', 'pricing', 'leasing', 'sinistri', 'assicurativ'] },
  { id: 'banks', name: 'Banks and funds', on: true,
    search: ['back office bancario', 'back office fondi', 'fund accountant', 'filiale bancaria', 'sportello bancario', 'transfer agent'],
    match: ['bancari', 'back office fondi', 'fund account', 'fund admin', 'transfer agent', 'middle office', 'backmiddle office', 'back office titoli'] },
  { id: 'mna', name: 'M&A and valuation', on: true,
    search: ['M&A analyst', 'corporate finance', 'valuation', 'transaction services', 'private debt'],
    match: ['m a analyst', 'm a associate', 'corporate finance', 'valuation', 'transaction services', 'private debt', 'investment analyst'] },
  { id: 'data', name: 'Data and reporting', on: true,
    search: ['junior data analyst', 'reporting analyst', 'BI analyst', 'power bi'],
    match: ['data analyst', 'reporting analyst', 'reporting specialist', 'bi analyst', 'power bi', 'business intelligence', 'data analytics', 'analista dati'] },
  { id: 'ba', name: 'Business analyst', on: true,
    search: ['business analyst', 'analista funzionale', 'junior consultant'],
    match: ['business analyst', 'analista funzional', 'junior consultant', 'functional analyst', 'analista process'] },
  { id: 'graduate', name: 'Graduate and SAP', on: true,
    search: ['neolaureato economia', 'apprendistato finanza', 'graduate finance', 'SAP finance'],
    match: ['neolaureat econom', 'neolaureat finan', 'neolaureat amministra', 'apprendist finan', 'apprendist amministra', 'stage amministra', 'stage finan', 'graduate finance', 'sap finance', 'sap fi'] },
  // Kept apart from Accounting because many of these ads are general office work.
  { id: 'admin', name: 'Office administration', on: true,
    search: ['impiegato amministrativo', 'addetto amministrazione'],
    match: ['impiegat amministrativ', 'addett amministrativ', 'addett amministrazione', 'specialista amministrativ', 'back office amministrativ', 'lease administration'] },
  { id: 'buying', name: 'Buying and supply chain', on: false,
    search: ['junior buyer', 'ufficio acquisti', 'procurement specialist', 'supply chain specialist', 'logistics specialist', 'demand planner'],
    match: ['buyer', 'acquisti', 'procurement', 'supply chain', 'logistics specialist', 'logistic specialist', 'demand planner'] },
  { id: 'customer', name: 'Customer and sales operations', on: false,
    search: ['customer service', 'sales operations', 'back office commerciale', 'ecommerce specialist'],
    match: ['customer service', 'customer care', 'sales operations', 'back office commercial', 'ecommerce specialist', 'e commerce specialist'] },
  { id: 'hr', name: 'HR and payroll', on: false,
    search: ['payroll specialist', 'amministrazione del personale'],
    match: ['payroll', 'paghe', 'hr administration', 'amministrazione personale', 'hr specialist'] },
];

// Titles that share a keyword but are different jobs.
export const NOT = ['night auditor', 'document control', 'installation controller', 'operaio', 'operaia', 'magazzin', 'infermier'];

export const RADIUS_KM = 50;
// Applied jobs move from "Applied" to "Archive" after this many days. Nothing is deleted.
export const ARCHIVE_DAYS = 30;
// Backups: a short first one from FIRST_DAY to the Sunday before CLEAR_FROM, then one every CLEAR_DAYS days, Monday to Sunday.
// The job lists empty when a full period ends, at 6:00. Cleared ads stay under Refreshes.
export const CLEAR_DAYS = 14;
export const FIRST_DAY = '2027-01-01';
export const CLEAR_FROM = '2027-01-04';
const at = (n: number, from = CLEAR_FROM) => { const [y, m, d] = from.split('-').map(Number); return new Date(y, m - 1, d + n * CLEAR_DAYS, 6); };
/** All backup periods so far, newest first. */
export function periods(now = new Date()) {
  const out: { from: Date; to: Date; lastDay: Date }[] = [];
  const add = (from: Date, to: Date) => out.unshift({ from, to, lastDay: new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1, 12) });
  add(at(0, FIRST_DAY), at(0));
  for (let n = 0; at(n) <= now; n++) add(at(n), at(n + 1));
  return out;
}
/** When the job lists were last emptied and when they empty next. The short first period does not empty them. */
export function clearing(now = new Date()) {
  let n = 1;
  while (at(n) <= now) n++;
  return { last: n === 1 ? at(0, FIRST_DAY) : at(n - 1), next: at(n) };
}
export const CITIES = [
  { id: 'milano', name: 'Milan', it: 'Milano', lat: 45.4642, lon: 9.19 },
  { id: 'bergamo', name: 'Bergamo', it: 'Bergamo', lat: 45.6983, lon: 9.6773 },
  { id: 'torino', name: 'Torino', it: 'Torino', lat: 45.0703, lon: 7.6869 },
  { id: 'verona', name: 'Verona', it: 'Verona', lat: 45.4384, lon: 10.9916 },
  { id: 'bologna', name: 'Bologna', it: 'Bologna', lat: 44.4949, lon: 11.3426 },
  { id: 'parma', name: 'Parma', it: 'Parma', lat: 44.801, lon: 10.328 },
  { id: 'modena', name: 'Modena', it: 'Modena', lat: 44.646, lon: 10.926 },
  { id: 'treviso', name: 'Treviso', it: 'Treviso', lat: 45.668, lon: 12.245 },
  { id: 'cremona', name: 'Cremona', it: 'Cremona', lat: 45.133, lon: 10.024 },
  { id: 'trento', name: 'Trento', it: 'Trento', lat: 46.069, lon: 11.121 },
  { id: 'brescia', name: 'Brescia', it: 'Brescia', lat: 45.54, lon: 10.219 },
  { id: 'como', name: 'Como', it: 'Como', lat: 45.81, lon: 9.085 },
  { id: 'varese', name: 'Varese', it: 'Varese', lat: 45.817, lon: 8.823 },
  { id: 'pavia', name: 'Pavia', it: 'Pavia', lat: 45.185, lon: 9.16 },
  { id: 'novara', name: 'Novara', it: 'Novara', lat: 45.446, lon: 8.622 },
  { id: 'alessandria', name: 'Alessandria', it: 'Alessandria', lat: 44.913, lon: 8.615 },
] as const;
/** The first five are your main cities. The others are smaller and always show how far they are from a main one. */
export const MAIN = CITIES.slice(0, 5), SMALL = CITIES.slice(5);
export function km(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = Math.PI / 180, x = Math.sin((bLat - aLat) * r / 2), y = Math.sin((bLon - aLon) * r / 2);
  return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(aLat * r) * Math.cos(bLat * r) * y * y));
}
/** The closest main city and its distance in a straight line. */
export function fromMain(p: { lat: number; lon: number }) {
  return MAIN.map(c => ({ city: c, km: Math.round(km(c.lat, c.lon, p.lat, p.lon)) })).sort((a, b) => a.km - b.km)[0];
}

export const SOURCES: Record<string, string> = {
  adecco: 'Adecco', randstad: 'Randstad', manpower: 'Manpower',
  synergie: 'Synergie', gigroup: 'Gi Group', lhh: 'LHH', umana: 'Umana', axl: 'AxL', michaelpage: 'Michael Page', hays: 'Hays', jooble: 'Jooble',
};

export type Stored = Omit<Job, 'firstSeen' | 'isNew' | 'closedOn' | 'mark' | 'markedOn' | 'run'>;
import type { Nlp } from './text.ts';
export type App = { stage: 'sent' | 'interview' | 'offer' | 'rejected'; note: string; cv: string | null; changed: string };
export type Job = {
  app?: App | null;
  id: string; source: string; url: string; title: string; company: string; place: string;
  lat: number | null; lon: number | null; approx: boolean;
  near: Record<string, number>; roles: string[];
  pay: string; contract: string; posted: string | null; closes: string | null;
  junior: boolean; senior: boolean; protectedOnly: boolean; years: number | null;
  fluentItalian: boolean; english: boolean;
  firstSeen: string; isNew: boolean; closedOn: string | null; mark: string | null; markedOn: string | null; run: number; nlp?: Nlp;
  ai?: { role: string; sure: number; entry: number; italian: number } | null; other?: boolean; beginner?: boolean; // beginner: the ad says nothing about experience, but the AI reads it as a junior job
};

/** Shows repeats once: the same text in the same town from one agency, or the same title, company and town from a search engine.
 *  The copy you marked wins, then an open one, then the newest. */
export function withoutCopies<T extends Pick<Job, 'id' | 'source' | 'title' | 'company' | 'place' | 'mark' | 'closedOn' | 'posted' | 'nlp'>>(jobs: T[]): T[] {
  const small = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}|]+/gu, '');
  const key = (j: T) => j.source === 'jooble' ? small(`${j.title}|${j.company}|${j.place}`) : j.nlp?.copy ? `${j.source}|${small(j.place)}|${j.nlp.copy}` : j.id;
  const better = (a: T, b: T) => (+!!a.mark - +!!b.mark || +!a.closedOn - +!b.closedOn || (a.posted ?? '').localeCompare(b.posted ?? '')) > 0;
  const best = new Map<string, T>();
  for (const j of jobs) { const k = key(j), old = best.get(k); if (!old || better(j, old)) best.set(k, j); }
  return jobs.filter(j => j.mark || best.get(key(j)) === j);
}
export const isInternship = (j: Pick<Job, 'title' | 'contract'>) => /internship/i.test(j.contract) || /\b(stage|stages|stagista|stagisti|tirocini\w*|tirocinant\w*|intern|interns|internship|trainee)\b/i.test(j.title.replace(/_/g, ' '));

/** Turns a database row into an ad for the site. */
export function toAd(r: any): Job {
  const dayAgo = new Date(Date.now() - 864e5).toISOString();
  // When the AI is sure, its category replaces the one from the title's keywords.
  const sure = r.ai && r.ai.sure >= .5, other = !!sure && r.ai.role === 'none', graduate = (r.data.roles as string[]).filter(x => x === 'graduate');
  return { ...r.data, ...(sure && !other && { roles: [r.ai.role, ...graduate] }), ai: r.ai ?? null, app: r.app ?? null, other, fluentItalian: r.data.fluentItalian || (r.ai?.italian ?? 0) >= .8,
    beginner: !r.data.nlp?.exp && (r.ai?.entry ?? 0) >= .85, run: r.run, firstSeen: r.first_seen, closedOn: r.closed_on, mark: r.mark, markedOn: r.marked_on,
    isNew: r.first_seen >= dayAgo && (r.run > 1 || (r.posted ?? '') >= dayAgo.slice(0, 10)) }; // in the first refresh, go by the posting date
}
