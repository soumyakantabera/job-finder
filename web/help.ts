import { createContext } from 'react';
import { advise, type Advice, type ReadCv } from '../shared/cv';
import { ARCHIVE_DAYS, CITIES, fromMain, isInternship, type App, type Job } from '../shared/keywords';
import { EXP_NAME, LEVEL_NAME, type Exp } from '../shared/text';

const pad = (n: number) => String(n).padStart(2, '0');
export const inLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const inDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return inLocal(d); };
export const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
export const time = (iso: string) => new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** "10 km from Como, 35 km from Milan": the closest city, and for the small ones also the closest main city. */
export function distance(j: Job): string {
  if (j.lat === null || j.lon === null) return '';
  const near = closest(j), c = CITIES.find(x => x.id === near?.[0]), main = fromMain({ lat: j.lat, lon: j.lon }), out: string[] = [];
  if (c && near[1] > 0 && !j.place.startsWith(c.it)) out.push(`${near[1]} km from ${c.name}`);
  if (main.city.id !== c?.id) out.push(`${main.km} km from ${main.city.name}`);
  return out.length ? (j.approx ? 'about ' : '') + out.join(', ') : '';
}
export const closest = (j: Job) => Object.entries(j.near).sort((a, b) => a[1] - b[1])[0];
const ago = (iso: string) => Math.round((Date.parse(`${inDays(0)}T12:00`) - Date.parse(`${iso.slice(0, 10)}T12:00`)) / 864e5);

export type Seen = Exp | 'open' | 'unknown';
export const SEEN: Record<Seen, string> = { none: EXP_NAME.none, open: 'Good for beginners (AI)', short: EXP_NAME.short, plus: EXP_NAME.plus, some: EXP_NAME.some, years: EXP_NAME.years, unknown: EXP_NAME.unknown };
export const expOf = (j: Job): Seen => j.nlp?.exp ?? (j.beginner ? 'open' : 'unknown');

// ---- after applying
export const STAGES: [App['stage'], string][] = [['sent', 'Sent, waiting'], ['interview', 'Interview'], ['offer', 'Offer'], ['rejected', 'Rejected']];
export const stageOf = (j: Job): App['stage'] => j.app?.stage ?? 'sent';
export const FOLLOW_UP_DAYS = 10;
/** Days without an answer since you applied or last followed up. */
export const waiting = (j: Job) => ago([j.markedOn ?? inDays(0), j.app?.changed ?? ''].sort().pop()!);
export const toFollowUp = (j: Job) => j.mark === 'applied' && !j.closedOn && stageOf(j) === 'sent' && waiting(j) >= FOLLOW_UP_DAYS && waiting(j) < 60;
/** Applied long ago and nothing going on: moves to Archive. */
export const old = (j: Job) => !!j.markedOn && j.markedOn < inDays(-ARCHIVE_DAYS) && !['interview', 'offer'].includes(stageOf(j));

// ---- the same job of one employer in several towns
// Staffing agencies are left out: they use one title for many different jobs.
const AGENCY = /\b(gi group|openjobmetis|maw|umana|adhr|orienta|etjca|during|humangest|euro ?interim|tempi moderni|ali (professional|spa|lavoro)|job\w*|hr|staff\w*|lavoro|selezione|recruit\w*|personale|risorse|talent\w*|human|interim|temporary|agenzia|filiale|synergos|whitelab|sad|knet|euroansa|etinars|clutch|phoenix|cross border)\b/i;
const plain = (s: string) => s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, ' ').trim();
export const sameKey = (j: Job) => (j.company && !AGENCY.test(j.company) ? `${plain(j.title)}|${plain(j.company)}` : j.id);

/** An ad in three lines. */
export function brief(j: Job): [string, string][] {
  const n = j.nlp, facts = n?.facts ?? [], list = (...x: (string | false | null | undefined)[]) => x.filter(Boolean).join(', ') || 'not stated';
  const exp = (j.years ?? 0) > 0 ? `${j.years}+ ${j.years === 1 ? 'year' : 'years'} of experience` : expOf(j) !== 'unknown' && expOf(j) !== 'years' && SEEN[expOf(j)].toLowerCase().replace('(ai)', '').trim();
  return [
    ['Work', list(...(n?.topics ?? []).slice(0, 5))],
    ['They ask', list(exp, facts.includes('Degree asked') && 'degree', facts.includes('Diploma is enough') && 'diploma is enough', ...Object.entries(n?.lang ?? {}).map(([l, v]) => `${l}${LEVEL_NAME[v] ? ` ${LEVEL_NAME[v]}` : ''}`), j.fluentItalian && 'fluent Italian', ...(n?.tools ?? []).slice(0, 4), facts.includes('Driving licence or car') && 'driving licence')],
    ['They offer', list(j.pay, isInternship(j) ? 'internship' : j.contract, ...['Remote or hybrid', 'Part time', 'Temporary cover'].filter(f => facts.includes(f)).map(f => f.toLowerCase()))],
  ];
}

export type Pending = { id: string; title: string; cv: string | null };
export const Site = createContext<{
  read: ReadCv[]; of(j: Job): Advice; fail(e: unknown): void; also(j: Job): Job[]; pending: Pending[];
  /** Opens the ad and downloads the right CV. */ apply(j: Job): void; answer(id: string, a: 'yes' | 'later' | 'no'): void; track(id: string, patch: Partial<App>): void;
}>({ read: [], of: j => advise(j, []), fail() {}, also: () => [], pending: [], apply() {}, answer() {}, track() {} });
