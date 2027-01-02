import type { Stored as Job } from '../shared/keywords.ts';
import { flags, matchRoles } from './match.ts';
import { locate, near } from './geo.ts';

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', agrave: 'à', egrave: 'è', eacute: 'é', igrave: 'ì', ograve: 'ò', ugrave: 'ù', rsquo: '’', euro: '€' };
export const unescape = (s: string) => s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
  if (e[0] !== '#') return NAMED[e.toLowerCase()] ?? m;
  const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
});
export const plain = (s: string) => unescape(unescape(s).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();

/** Keeps paragraphs and list items on their own lines. */
export const lines = (s: string) => unescape(unescape(s).replace(/<li[^>]*>/gi, '\n- ').replace(/<\/?(p|br|ul|ol|h\d|div)\b[^>]*>/gi, '\n').replace(/<[^>]*>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && l !== '-').join('\n');

const str = (v: unknown): string => (typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '');

export function date(v: unknown): string | null {
  const it = str(v).match(/^(\d{2})\/(\d{2})\/(\d{4})/); // Gi Group writes 31/01/2027
  if (it) return `${it[3]}-${it[2]}-${it[1]}`;
  const m = str(v).match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const CONTRACT: [RegExp, string][] = [
  [/^(temporary|interim|somministrazione)/i, 'Temporary'], [/^(permanent|tempo indeterminato)/i, 'Permanent'], [/^tempo determinato/i, 'Fixed term'], [/^assunzione diretta/i, 'Direct hire'],
  [/^(intern|stage|tirocinio)/i, 'Internship'], [/^apprendistato/i, 'Apprenticeship'], [/^contractor/i, 'Contractor'], [/^part.?time/i, 'Part time'], [/^full.?time/i, 'Full time'], [/^(null|other|undefined)?$/i, ''],
];
export function contract(v: unknown) {
  const all = [...new Set((Array.isArray(v) ? v : [v]).map(x => { const t = str(x); return CONTRACT.find(([re]) => re.test(t))?.[1] ?? t; }).filter(Boolean))];
  return (all.length > 1 ? all.filter(x => x !== 'Full time') : all).join(', ');
}

/** Makes ALL CAPS titles readable and drops gender notes such as (f/m/nb). */
export function tidy(title: string) {
  let t = title.replace(/[\s_-]*[(“"/]*\s*(?:[mfwxd]\s*[\/,]\s*)+(?:nb|[mfwxd])(?:\s*[\/,]\s*(?:nb|[mfwxd]))*\s*[)”"]+/gi, '').replace(/_/g, ' ').replace(/\s+/g, ' ').replace(/[\s–|-]+$/, '').trim();
  const up = (t.match(/\p{Lu}/gu) ?? []).length, low = (t.match(/\p{Ll}/gu) ?? []).length;
  if (up > low) t = t.toLowerCase().replace(/\b(sap|hr|it|crm|aml|erp|fi\/co|cfo|iva|caf|cisl|bi|ict|mm|pp|ccnl|i4\.0)\b/g, x => x.toUpperCase()).replace(/\(([a-z]{2})\)/g, x => x.toUpperCase());
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function pay(b: any): string {
  const v = b?.value;
  if (!v) return '';
  // "€ 30000 - € 32000", "30000 ", "1.595,50"
  const raw = [v.minValue, v.maxValue, v.value, typeof v !== 'object' ? v : ''].map(str).join(' ');
  const big = raw.replace(/(\d+(?:[.,]\d+)?)\s*k\b/gi, (_, n) => String(Math.round(parseFloat(n.replace(',', '.')) * 1000)));
  const nums = [...big.matchAll(/\d+(?:[.,]\d+)*/g)].map(m => Math.round(parseFloat(m[0].replace(/[.,](?=\d{3}(?!\d))/g, '').replace(',', '.')))).filter(n => n > 0);
  if (!nums.length) return '';
  const lo = Math.min(...nums), hi = Math.max(...nums);
  const u = `${str(v.unitText)} ${raw}`.toLowerCase();
  const unit = /hour|ora/.test(u) || hi < 100 ? 'an hour' : /month|mens/.test(u) || hi < 6000 ? 'a month' : 'a year';
  const f = (n: number) => n.toLocaleString('en-GB');
  if (hi > lo * 5) return `from €${f(lo)} ${unit}`; // a typing mistake in the ad, such as 25000 - 300000
  return `€${f(lo)}${hi > lo ? `–${f(hi)}` : ''} ${unit}`;
}

function* walk(o: any): Generator<any> {
  if (Array.isArray(o)) for (const x of o) yield* walk(x);
  else if (o && typeof o === 'object') {
    if (o['@type'] === 'JobPosting') yield o;
    for (const v of Object.values(o)) yield* walk(v);
  }
}

/** Reads the standard JobPosting block that the agencies put in each ad. */
export function readAd(html: string): any | null {
  for (const m of html.matchAll(/<script[^>]*ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
    if (!m[1].includes('JobPosting')) continue;
    let d: unknown; const body = m[1].replace(/^\s*\/\/.*$/gm, ''); // Umana leaves a comment line inside
    // Some ads hold line breaks or stray backslashes that JSON does not allow.
    try { d = JSON.parse(body); } catch { try { d = JSON.parse(body.replace(/[\u0000-\u001f]+/g, ' ').replace(/\\(?:(["\\/bfnrt]|u[0-9a-f]{4})|)/gi, (x, ok) => (ok ? x : '\\\\'))); } catch { continue; } }
    for (const j of walk(d)) return j;
  }
  return null;
}

/** Gi Group prints the contract next to the ad, not inside the JobPosting block. Left out when the text says the opposite. */
export function giContract(html: string, text: string): string {
  const c = html.match(/<span>Contratto:<\/span>\s*<span>\s*<strong>([^<]+)/)?.[1].toLowerCase() ?? '';
  if (/stage|tirocinio/.test(c)) return 'Internship';
  if (/apprendistato/.test(c)) return 'Apprenticeship';
  const open = /\bindeterminato/.test(c), fixed = /\bdeterminato/.test(c), says = (w: string) => new RegExp(`\\b${w}`, 'i').test(text);
  if (fixed && says('indeterminato') && !says('determinato')) return '';
  if (open && says('determinato') && !says('indeterminato')) return '';
  return open ? 'Permanent' : /somministrazione/.test(c) ? 'Temporary' : fixed ? 'Fixed term' : '';
}

/** Some ads for work abroad carry an Italian province. */
const ABROAD = /^(berlino|berlin|monaco di baviera|francoforte|amburgo|vienna|parigi|londra|lugano|chiasso|mendrisio|bellinzona|zurigo|ginevra|basilea|madrid|barcellona|lisbona|bruxelles|amsterdam|lussemburgo|dublino|varsavia|praga|budapest|dubai)\b/i;

export function toJob(id: string, source: string, url: string, ad: any): { job: Job; text: string } {
  const title = tidy(plain(str(ad.title)));
  const loc = Array.isArray(ad.jobLocation) ? ad.jobLocation[0] : ad.jobLocation;
  const a = loc?.address ?? {};
  // Manpower puts the region in addressLocality and the town in streetAddress.
  const names = (source === 'manpower' ? [a.streetAddress, a.addressLocality] : [a.addressLocality]).map(str).filter(Boolean);
  const g = loc?.geo, lat = parseFloat(g?.latitude), lon = parseFloat(g?.longitude);
  const point = lat > 35 && lat < 48 && lon > 6 && lon < 19 ? { lat, lon, approx: false } : locate(names, str(a.addressRegion));
  const body = str(ad.description), extra = [ad.responsibilities, ad.qualifications, ad.skills].map(str);
  // Randstad repeats parts of the description in the other fields.
  const text = lines([body, ...extra.filter(x => x && !plain(body).includes(plain(x).slice(0, 60)))].join('<br>')).slice(0, 15_000);
  const shown = names[0] ?? '', posted = date(ad.datePosted), ends = date(ad.validThrough);
  return { text, job: {
    id, source, url, title, company: '', roles: ABROAD.test(names[0] ?? '') ? [] : matchRoles(title),
    place: source === 'gigroup' ? shown.replace(/(?<=[\s'-])(?!(?:con|di|del|della|dei|sul|sulla|in|al|e|a|d)\b)\p{Ll}/gu, c => c.toUpperCase()) : shown === shown.toUpperCase() || shown === shown.toLowerCase() ? shown.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()) : shown,
    lat: point?.lat ?? null, lon: point?.lon ?? null, approx: point?.approx ?? true, near: point ? near(point) : {},
    pay: pay(ad.baseSalary), contract: contract(ad.employmentType),
    posted, closes: source === 'gigroup' ? null : ends, // Gi Group's closing dates are wrong: 1970, or earlier than the posting date
    ...flags(title, text),
  } };
}
