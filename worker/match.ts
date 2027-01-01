import { NOT, ROLES } from '../shared/keywords.ts';

export const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const not = NOT.map(m => m.split(' '));
const compiled = ROLES.map(r => ({ id: r.id, sets: r.match.map(m => m.split(' ')) }));

/** Roles whose keyword words all begin some word of the title. Words under 4 letters must match whole. */
export function matchRoles(title: string): string[] {
  const flat = norm(title);
  if (!MAYBE.test(flat)) return [];
  const words = flat.split(' ');
  const has = (stem: string) => words.some(w => (stem.length < 4 ? w === stem : w.startsWith(stem)));
  if (not.some(set => set.every(has))) return [];
  return compiled.filter(r => r.sets.some(set => set.every(has))).map(r => r.id);
}

const JUNIOR = /\b(junior|jr|neolaureat\w*|neo laureat\w*|apprendist\w*|stage|tirocinio|internship|intern|graduate|prima esperienza|senza esperienza|entry level)\b/;
const SENIOR = /\b(senior|sr|manager|director|head of|head|responsabile|direttore|direttrice|capo|cfo|lead|dirigente)\b/;

/** One quick test that throws out most addresses in a long list before the exact check. */
export const MAYBE = new RegExp([...new Set(ROLES.flatMap(r => r.match.map(m => m.split(' ').sort((a, b) => b.length - a.length)[0])))].join('|'), 'i');

export function flags(title: string, text: string) {
  const t = norm(title), b = norm(text);
  const years: number[] = [];
  // "almeno 2 anni", "2/3 anni di esperienza", "3+ years"
  for (const m of text.toLowerCase().matchAll(/(?<![\d.])(\d{1,2})\s*\+?\s*(?:(?:[-–/]|o|a|ad|e|to|or)\s*\d{1,2}\s*)?(?:anni|anno|years?)\b/g)) {
    const around = text.toLowerCase().slice(Math.max(0, m.index - 70), m.index + 90);
    const n = +m[1];
    if (n > 0 && n <= 15 && /esperien|experien|maturat|ruolo|mansion/.test(around) && !/nostr|azienda con|da oltre|leader|da più di/.test(around)) years.push(n);
  }
  if (/\besperienza (almeno |minima )?biennale\b/.test(b)) years.push(2);
  if (/\besperienza (almeno |minima )?triennale\b/.test(b)) years.push(3);
  const count = (re: RegExp) => (text.match(re) || []).length;
  return {
    junior: JUNIOR.test(t) || /\b(neolaureat\w*|prima esperienza|senza esperienza|anche senza|contratto di apprendistato)\b/.test(b),
    senior: SENIOR.test(t) && !/\b(junior|jr)\b/.test(t),
    protectedOnly: /categori\w* protett|\bcat prot|\bl 68\b|legge 68|\bl68\b/.test(t) ||
      /(esclusivamente|riservat\w|rivolt\w|appartenent\w|appartenenza)[^.]{0,60}(categori\w* protett|legge 68|l 68)/.test(b),
    years: years.length ? Math.min(...years) : null,
    fluentItalian: /(ottim\w|eccellente|perfett\w|fluente|madrelingua)[^.]{0,40}(lingua italiana|italiano)|italiano (fluente|madrelingua|c1|c2)|fluent (in )?italian|native italian|italian (native|mother)/.test(b),
    english: count(/\b(the|and|with|you|our|for)\b/gi) > count(/\b(di|e|con|per|della|il)\b/gi),
  };
}
