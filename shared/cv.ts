// Which of your CVs fits an ad best. Runs in the browser, so CV texts are only compared on your own screen.
import { analyse } from './text.ts';
import type { Job } from './keywords.ts';
import { fieldOf, weightOf, type Field } from './topics.ts';

export const FIELDS: [Field, string][] = [['general', 'General'], ['data', 'Data'], ['finance', 'Finance'], ['accounting', 'Accounting']];
export type CvLang = 'it' | 'en';
export type Slot = `${Field}-${CvLang}`;
export const SLOTS: Slot[] = FIELDS.flatMap(([f]) => [`${f}-it`, `${f}-en`] as Slot[]);
export const slotName = (s: string) => { const [f, l] = s.split('-'); return `${FIELDS.find(x => x[0] === f)?.[1]} ${l.toUpperCase()}`; };
export type Cv = { slot: Slot; name: string; added: string; md: string; size: number; file: number };
export type ReadCv = { slot: Slot; terms: Set<string> };
export type Fit = { slot: Slot; score: number; has: string[]; lacks: string[]; share: number | null };
export type Advice = { best: Fit; all: Fit[]; ideal: Slot; byTitle: boolean; uploaded: boolean };

/** Text of a converted file without the page headings and file details that the converter adds. */
export const body = (md: string) => (md.split(/^## Contents\s*$/m)[1] ?? md).replace(/^#+ Page \d+\s*$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
export const readCv = (c: Pick<Cv, 'slot' | 'md'>): ReadCv => { const n = analyse(c.md); return { slot: c.slot, terms: new Set([...n.topics, ...n.tools, ...Object.keys(n.lang)]) }; };

const ROLE_FIELD: Record<string, Field> = { accounting: 'accounting', apar: 'accounting', control: 'finance', fpa: 'finance', treasury: 'finance', credit: 'finance', risk: 'finance', insurance: 'finance', banks: 'finance', mna: 'finance', data: 'data', ba: 'data', graduate: 'finance', admin: 'general', buying: 'general', customer: 'general', hr: 'general' };
/** How close each CV type is to the role that the title names. */
const CLOSE: Record<Field, Record<Field, number>> = {
  accounting: { accounting: 1, finance: .5, general: .4, data: .1 }, finance: { finance: 1, accounting: .5, general: .35, data: .35 },
  data: { data: 1, finance: .4, general: .35, accounting: .1 }, general: { general: 1, accounting: .45, finance: .25, data: .15 },
};
export function titleField(j: Pick<Job, 'title' | 'roles'>): Field {
  if (/\btax\b|fiscal|tribut|bilanci/i.test(j.title)) return 'accounting';
  if (j.roles.includes('accounting') || j.roles.includes('apar')) return 'accounting';
  return ROLE_FIELD[j.roles.find(r => r !== 'graduate' && r !== 'admin') ?? j.roles[0]] ?? 'general';
}

export function advise(j: Job, cvs: ReadCv[]): Advice {
  const from = titleField(j), n = j.nlp, work = n?.topics ?? [], terms = [...work, ...(n?.tools ?? []), ...Object.keys(n?.lang ?? {})];
  const byTitle = work.length < 2, lang: CvLang = j.english ? 'en' : 'it';
  // "Impiegato amministrativo" says little, so there the duties decide.
  const sure = j.roles.every(r => r === 'admin') && from === 'general' ? .35 : .6;
  const sum = (l: string[]) => l.reduce((a, x) => a + weightOf(x), 0), total = sum(terms), workTotal = sum(work);
  const base = (f: Field) => { const t = CLOSE[from][f]; return byTitle ? t : sure * t + (1 - sure) * sum(work.filter(x => fieldOf(x) === f)) / workTotal; };
  const fit = (slot: Slot, cv?: ReadCv): Fit => {
    const [f, l] = slot.split('-') as [Field, CvLang], has = cv ? terms.filter(x => cv.terms.has(x)) : [], share = cv && !byTitle && terms.length > 3 ? sum(has) / total : null;
    return { slot, has, lacks: cv ? terms.filter(x => !cv.terms.has(x)) : [], share, score: (share === null ? base(f) : .6 * base(f) + .4 * share) * (l === lang ? 1 : .7) };
  };
  const top = (l: Fit[]) => l.sort((a, b) => b.score - a.score), ideal = top(SLOTS.map(s => fit(s)))[0];
  const mine = top(cvs.map(c => fit(c.slot, c)));
  // Name the CV type that suits the job, also when it is not uploaded. Another language of the same type will do.
  const type = (f: Fit) => f.slot.split('-')[0], own = mine.find(f => f.slot === ideal.slot) ?? mine.find(f => type(f) === type(ideal)), better = mine[0] && own && mine[0].score > own.score * 1.1 ? mine[0] : own;
  return { best: better ?? ideal, all: mine, ideal: ideal.slot, byTitle, uploaded: !!better };
}
