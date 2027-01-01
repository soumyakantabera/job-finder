// Text processing for Italian and English job ads: cleaning, sentences, experience, languages, tools, copies.
// Raise VERSION after changing a rule: stored ads are then processed again by themselves.
import { facts, topics } from './topics.ts';
export const VERSION = 3;

export type Exp = 'none' | 'short' | 'plus' | 'some' | 'years';
export type Level = 'basic' | 'asked' | 'good' | 'strong' | 'plus';
export type Nlp = { v: number; exp: Exp | null; years: number | null; lang: Record<string, Level>; tools: string[]; copy: string | null; topics: string[]; facts: string[] };

export const EXP_NAME: Record<Exp | 'unknown', string> = { none: 'No experience needed', short: 'Short experience', plus: 'Experience is a plus', some: 'Experience asked, no years', years: 'Years asked', unknown: 'Not stated' };
export const LEVEL_NAME: Record<Level, string> = { basic: 'basic', asked: '', good: 'good', strong: 'fluent', plus: 'a plus' };

/** Drops empty fields that agencies print as "null", and lines that repeat. */
export function clean(text: string): string[] {
  const out: string[] = [];
  for (const l of text.split('\n').map(x => x.trim())) if (l && !/^-?\s*(null|undefined|n\/a)\.?$/i.test(l) && l !== out[out.length - 1]) out.push(l);
  return out;
}
/** Joins lines that were cut in the middle of a sentence. */
const joined = (lines: string[]) => lines.reduce<string[]>((o, l) => { const p = o[o.length - 1]; if (p && /^[a-zà-ù]/.test(l) && !/^esperienza (non|da|\d)/.test(l) && /(?:\s(?:in|di|a|da|e|o|con|per|su|nel|nella|del|della|dei|delle|al|alla|alle|il|la|le|lo|i|gli|un|una|almeno|minimo|circa)|\d)$/i.test(p)) o[o.length - 1] = `${p} ${l}`; else o.push(l); return o; }, []);
const sentences = (lines: string[]) => joined(lines).flatMap(l => l.split(/(?<=[a-zà-ù)][.!?])\s+(?=[A-ZÀ-Ù])|;\s*|\s•\s/)).map(s => s.replace(/^[-•·*\s]+/, '').trim()).filter(Boolean);

const WORD_NUM: Record<string, number> = { un: 1, uno: 1, due: 2, tre: 3, quattro: 4, cinque: 5, one: 1, two: 2, three: 3, four: 4, five: 5 };
const NUM = '(\\d{1,2}|un|due|tre|quattro|cinque|one|two|three|four|five)';
const YEARS = new RegExp(`(?<![\\d.,])\\b${NUM}\\s*\\+?\\s*(?:(?:[-–/]|o|a|ad|e|to|or)\\s*${NUM}\\s*)?\\+?\\s*(?:anni|anno|years?)\\b`, 'g');
const MONTHS = /\b(\d{1,2})\s*(?:[-–/]\s*\d{1,2}\s*)?(?:mesi|months)\b/;
const EXPER = /esperienz|experience/;
// "experience" that is about pay, customers or the company, not about the candidate
const NOT_EXPER = /commisurat|in base all|retribuzion|\bral\b|inquadrament|livello d[i']? ?inquadr|customer experience|user experience|esperienza (d'acquisto|di acquisto|utente|cliente|del cliente|unica|formativa)|la nostra esperienza|nostr[ao] (pluriennale )?esperienza|con (un')?esperienza (pluriennale|decennale|trentennale)? ?nel settore da|vivere un|un'esperienza (di crescita|stimolante)|employee experience|azienda con esperienza/;
const PLUS = /gradit|\bpreferibile\b|preferibil\w*[^,;.]{0,30}esperienz|preferibilmente ma non|preferenzial|costitui\w+ (un )?(titolo|plus|requisito prefer)|\bplus\b|vantaggio|advantage|nice to have|preferred|apprezzat|valore aggiunto|desiderabil|non indispensabil|non vincolant|non obbligatori|non necessari/;
const NONE = /esperienza non (è )?(richiesta|necessaria|indispensabile)|non (è|e'|sono) (richiest\w|necessari\w)( \w+)? esperienz|senza (alcuna )?esperienza|nessuna esperienza|non (serve|occorre|è necessario avere) esperienza|(anche|pure) (alla |alle |a |di )?prima esperienza|prim[ae] esperienz\w (lavorativ|professional|nel mondo)|no (previous |prior )?experience (is )?(required|needed|necessary)|neolaureat|neodiplomat|recent graduate|(anche|pure) (profili |figure |candidati |risorse )?(senza esperienza|junior da formare)/;
const SHORT = /(anche|pur|seppur|benché) (se )?(minima|breve|di breve|di livello junior)|(breve|minima|piccola|prima) (ma significativa )?esperienza|esperienza (minima|breve)|esperienza,? (anche )?(breve|minima)|(minima|breve) esperienz|stage|tirocini|(?:profil[oi]|candidat[oi]|figur[ae]|risors[ae]) junior/;

function experience(all: string[], title: string): { exp: Exp | null; years: number | null } {
  const hard: number[] = [];
  let none = false, short = false, some = false, plus = false;
  for (const raw of all) {
    const s = raw.toLowerCase().replace(/’/g, "'");
    const fixed = s.match(/^esperienza (non richiesta|(?:da )?(\d+)(?: a \d+)? ann[oi])$/); // Randstad's own field: the most reliable
    if (fixed) return fixed[2] ? { exp: 'years', years: +fixed[2] } : { exp: 'none', years: null };
    if (NONE.test(s)) none = true;
    if (/\b(esperienza|experience)\b.*\bpluriennale|pluriennale esperienza/.test(s) && !NOT_EXPER.test(s)) hard.push(3);
    if (/esperienza (almeno |minima )?biennale|biennale esperienza/.test(s)) hard.push(2);
    if (/esperienza (almeno |minima )?triennale|triennale esperienza/.test(s)) hard.push(3);
    if (/^esperienza,?$/.test(s)) some = true;
    const about = EXPER.test(s) && !NOT_EXPER.test(s);
    if (!about && !/(almeno|minimo|minimum|at least) .{0,12}(anni|years?)\b.*(ruolo|mansion|posizion|role|settore|contabil|ambito)/.test(s)) continue;
    const soft = PLUS.test(s);
    let found = false;
    for (const m of s.matchAll(YEARS)) {
      const before = s.slice(Math.max(0, m.index - 22), m.index), n = WORD_NUM[m[1]] ?? +m[1];
      if (/da oltre|da più di|for over|for more than|\betà|\bogni/.test(before) || n < 1 || n > 15) continue;
      found = true;
      if (soft && !/almeno|minim|at least/.test(s)) plus = true; else hard.push(n);
    }
    if (found || NONE.test(s)) continue;
    if (SHORT.test(s) || (MONTHS.test(s) && /esperienz|experience/.test(s))) short = true;
    else if (soft) plus = true;
    else if (/pregress|consolidat|comprovat|matur|precedent|previous|proven|solid|signific|esperienz\w*(?: \w+)? (in|nel|nell|nella|nelle|come|presso|con|di|professional|lavorativ|analog|simil)|experience (in|with|as)|con esperienza|provenienza/.test(s)) some = true;
  }
  if (hard.length) return { exp: 'years', years: Math.min(...hard) };
  if (none) return { exp: 'none', years: null };
  if (/\bespert[oaie]\b/i.test(title)) some = true;
  return { exp: short ? 'short' : some ? 'some' : plus ? 'plus' : null, years: null };
}

const LANGS: [string, RegExp][] = [['English', /\binglese\b|\benglish\b/], ['German', /\btedesc[oa]\b|\bgerman\b/], ['French', /\bfrancese\b|\bfrench\b/], ['Spanish', /\bspagnol[oa]\b|\bspanish\b/]];
function languages(all: string[]) {
  const out: Record<string, Level> = {}, rank: Record<Level, number> = { plus: 0, asked: 1, basic: 2, good: 3, strong: 4 };
  for (const raw of all) {
    const s = raw.toLowerCase();
    for (const [name, re] of LANGS) {
      const m = s.match(re);
      if (!m || /cors[oi] di (lingua|inglese)|lezioni di|lingua inglese gratuit|multinazionale (inglese|tedesc|frances|spagnol)|(gruppo|società|azienda) (inglese|tedesc|frances|spagnol)/.test(s)) continue;
      const near = s.slice(Math.max(0, m.index! - 70), m.index! + 60);
      const level: Level = /gradit|preferenzial|\bpreferibile\b|\bplus\b|advantage|nice to have|apprezzat|valore aggiunto/.test(near) && !/obbligatori|indispensabil|richiest/.test(near) ? 'plus'
        : /\bc1\b|\bc2\b|fluent|ottim|eccellent|perfett|madrelingua|advanced|avanzat|excellent|proficien|padronanza/.test(near) ? 'strong'
        : /\bb1\b|\bb2\b|buon|discret|good|intermedi|autonom/.test(near) ? 'good' : /\ba1\b|\ba2\b|\bbase\b|scolastic|basic|elementar/.test(near) ? 'basic' : 'asked';
      if (!out[name] || rank[level] > rank[out[name]]) out[name] = level;
    }
  }
  return out;
}

export const TOOLS: [string, RegExp][] = [
  ['Excel', /\bexcel\b/i], ['Office', /pacchetto office|microsoft office|\bms office\b|suite office|strumenti office|applicativi office|office 365/i], ['SAP', /\bSAP\b/], ['Zucchetti', /zucchetti|ad hoc revolution|\bmago\b/i], ['TeamSystem', /team ?system|\balyante\b|lynfa/i],
  ['Business Central', /business central|navision|dynamics nav\b/i], ['Dynamics 365', /dynamics (365|ax)\b/i], ['AS/400', /\bas ?\/? ?400\b/i], ['Oracle', /\boracle\b/i], ['JD Edwards', /jd ?edwards|\bjde\b/i], ['Power BI', /power ?bi\b/i], ['Tableau', /\btableau\b/i], ['Qlik', /\bqlik/i],
  ['SQL', /\bsql\b/i], ['Python', /\bpython\b/i], ['VBA', /\bvba\b|\bmacro (di )?excel/i], ['Pivot tables', /\bpivot(\b|tabl)/i], ['Salesforce', /salesforce/i], ['CRM', /\bCRM\b/], ['ERP', /\bERP\b|gestional[ei] (contabil|aziendal)/i], ['Hyperion', /hyperion/i], ['Tagetik', /tagetik/i],
];

/** Short fingerprint of a text, the same for two ads that differ only in spaces or punctuation. */
function fingerprint(s: string): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

export function analyse(text: string, title = ''): Nlp {
  const lines = clean(text), all = sentences(lines), body = lines.join('\n'), flat = body.toLowerCase().replace(/[^a-zà-ù0-9]+/g, '');
  return { v: VERSION, ...experience(all, title), lang: languages(all), tools: TOOLS.filter(([, re]) => re.test(body)).map(([n]) => n), copy: flat.length > 250 ? fingerprint(flat) : null, topics: topics(`${title}\n${body}`), facts: facts(`${title}\n${body}`) };
}

const HEAD = /^(profilo|posizione|responsabilità|mansioni|attività|requisit|qualifiche|competenze|skill|profile|requirements|responsibilit|about|chi siamo|descrizione|azienda|si offre|cosa (ti )?offriamo|offriamo|offerta|benefit|informazioni|altre informazioni|contratto|inserimento|orario|sede|di cosa ti occuperai|cerchiamo|la risorsa|principali|opportunità|completa|livello di studio|lavorare presso|what |your |we offer|titolo di studio|lingue)/i;
/** For reading: headings, bullet points and paragraphs. */
export const blocks = (text: string) => clean(text).map(l => ({ kind: /^[-•·]/.test(l) ? 'item' as const : l.length < 60 && HEAD.test(l) && !/[.;,]$/.test(l) ? 'head' as const : 'line' as const, text: l.replace(/^[-•·]\s*/, '') }));
