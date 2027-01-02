import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRoles, flags } from '../worker/match.ts';
import { locate, near, locateTail } from '../worker/geo.ts';
import { giContract, readAd, pay, date, plain, tidy, contract, toJob } from '../worker/parse.ts';
import { haysJob } from '../worker/steps.ts';

test('titles find their role', () => {
  for (const [t, r] of [
    ['Impiegato/a amministrativo/a junior', 'admin'], ['impiegatoa-amministrativoa-contabile', 'accounting'], ['Addetto/a alla contabilità fornitori', 'apar'],
    ['JUNIOR CONTROLLER', 'control'], ['Addetto al controllo di gestione', 'control'], ['FP&A Analyst', 'fpa'], ['Junior AML Specialist', 'risk'],
    ['Operatore di sportello bancario', 'banks'], ['M&A Analyst', 'mna'], ['Neolaureato in economia', 'graduate'], ['Analista funzionale', 'ba'],
  ]) assert.ok(matchRoles(t).includes(r), `${t} -> ${r}, got ${matchRoles(t)}`);
  for (const t of ['Magazziniere con patentino', 'Saldatore TIG', 'Store manager', 'Night Auditor', 'Document controller JR', 'Addetto alle pulizie']) assert.deepEqual(matchRoles(t), [], t);
});
test('50 km circles', () => {
  const n = (t: string, p?: string) => Object.keys(near(locate([t], p)!)).sort();
  assert.deepEqual(n('SEGRATE', 'Milano').includes('milano'), true);
  assert.deepEqual(n('Bergamo'), ['bergamo', 'brescia', 'como', 'milano']);
  assert.deepEqual(n('Modena').slice(0, 2), ['bologna', 'modena']); assert.ok(n('Parma').includes('parma')); assert.deepEqual(n('Piacenza'), ['cremona', 'pavia']); assert.deepEqual(n('Padova'), ['treviso']); assert.deepEqual(n('Udine'), []);
  assert.deepEqual(n('Roma'), []); assert.deepEqual(n('Napoli'), []);
  assert.deepEqual(n('Torino e provincia'), ['torino']);
  assert.equal(locateTail('contabile-senior-sesto-san-giovanni')!.place, 'Sesto San Giovanni');
  assert.equal(locate(['Nowhere at all']), null);
});
test('pay in every format the agencies use', () => {
  assert.equal(pay({ value: { minValue: 22000, maxValue: 24000, unitText: 'YEAR' } }), '€22,000–24,000 a year');
  assert.equal(pay({ value: { value: '€ 30000 - € 32000 Annuale', unitText: 'Annuale' } }), '€30,000–32,000 a year');
  assert.equal(pay({ value: { minValue: '30000 ', maxValue: '35000 ', unitText: 'Annui ' } }), '€30,000–35,000 a year');
  assert.equal(pay({ value: { minValue: '1.595,50', unitText: 'MONTH' } }), '€1,596 a month');
  assert.equal(pay({ value: { minValue: 0, maxValue: 0 } }), ''); assert.equal(pay(undefined), '');
});
test('dates, text and flags', () => {
  assert.equal(date('20261109T103752'), '2026-11-09'); assert.equal(date('2027-01-19T22:59:00Z '), '2027-01-19'); assert.equal(date(''), null); assert.equal(date('31/01/2027'), '2027-01-31');
  assert.equal(plain('&#60;p&#62;Ciao&#58; &amp;egrave;&#60;/p&#62;'), 'Ciao: è');
  assert.equal(flags('Contabile', 'Richiesta esperienza di almeno 2/3 anni nel ruolo').years, 2);
  assert.equal(flags('Contabile', 'La nostra azienda, da oltre 30 anni, cerca').years, null);
  assert.equal(flags('Contabile', 'Contratto di 12 mesi').years, null);
  assert.equal(flags('Contabile senior', '').senior, true); assert.equal(flags('Contabile junior/senior', '').senior, false);
  assert.equal(flags('Contabile L. 68/99', '').protectedOnly, true);
  assert.equal(flags('Contabile', 'ottima conoscenza della lingua italiana').fluentItalian, true);
});
test('Hays address', () => {
  const j = haysJob('hays:1', 'https://www.hays.com/it-IT/lavoro-dettagli/accounting-specialist-milano_956007');
  assert.deepEqual([j.title, j.place, j.roles.includes('accounting')], ['Accounting specialist', 'Milano', true]);
});
test('tidy titles and contracts', () => {
  assert.equal(tidy('ADDETTO CONTABILE - STUDIO (f/m/nb)'), 'Addetto contabile - studio'); assert.equal(tidy('Supply Chain Specialist ( M/F/NB)'), 'Supply Chain Specialist');
  assert.equal(tidy('REVISORE CONTABILE (“M/F/NB”)'), 'Revisore contabile'); assert.equal(tidy('IMPIEGATO/A CONTABILE'), 'Impiegato/a contabile'); assert.equal(tidy('FP&A Analyst'), 'FP&A Analyst');
  assert.equal(contract(['TEMPORARY', 'FULL_TIME']), 'Temporary'); assert.equal(contract('null'), ''); assert.equal(contract('FULL_TIME'), 'Full time');
  assert.equal(pay({ value: { minValue: 25000, maxValue: 300000, unitText: 'YEAR' } }), 'from €25,000 a year');
});

import { API } from '../worker/apis.ts';
import { withoutCopies } from '../shared/keywords.ts';
test('Jooble answers', () => {
  const j = (o: object) => ({ title: 'Contabile <b>junior</b>', location: 'Monza, MB', snippet: 'Cerchiamo&nbsp;un contabile...', salary: '25k - 28k €', source: 'x.it', type: 'Tempo pieno', link: 'https://it.jooble.org/jdp/1', company: 'Studio Rossi', updated: '2026-12-30T12:55:35.3870000', ...o });
  const body = JSON.stringify({ totalCount: 4, jobs: [j({}), j({ company: 'Adecco Italia S.p.A.' }), j({ location: 'Roma' }), j({ title: 'Saldatore' })] }).replace('"title"', '"id":-8841171645884594933,"title"');
  const [a, ...rest] = API.jooble.read(body);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.job.id, a.job.title, a.job.pay, a.job.posted, a.job.contract, 'milano' in a.job.near], ['jooble:-8841171645884594933', 'Contabile junior', '€25,000–28,000 a year', '2026-12-30', 'Full time', true]);
});
test('search engine limits', () => { assert.ok(API.jooble.count <= 100); });
test('copies show once, marked copy wins, agencies untouched', () => {
  const b = { title: 'Contabile', company: 'Rossi Srl', place: 'Milano', closedOn: null, posted: null };
  assert.deepEqual(withoutCopies([{ ...b, id: '1', source: 'jooble', mark: null }, { ...b, id: '2', source: 'jooble', mark: 'saved' }, { ...b, id: '3', source: 'adecco', mark: null }, { ...b, id: '4', source: 'adecco', mark: null }]).map(x => x.id), ['2', '3', '4']);
});

import { clearing, isInternship } from '../shared/keywords.ts';
test('internships', () => {
  const t = (title: string, contract = '') => isInternship({ title, contract });
  for (const x of ['Internship Back Office Assicurativo Milano', 'Accounting Intern', 'STAGE - Operatore Back Office', 'Stage_Ufficio Liquidazione', 'Tirocinio extra-curriculare', 'Tax Trainee', 'tirocinante contabile']) assert.ok(t(x), x);
  assert.ok(t('Impiegata/o amministrativa', 'Internship'));
  for (const x of ['Internal Audit Specialist', 'Contabile junior', 'International Controller', 'Apprendista contabile', 'Addetto backstage']) assert.ok(!t(x), x);
});
test('Home clears every 14 days at 6:00', () => {
  const c = (s: string) => { const { last, next } = clearing(new Date(s)), f = (d: Date) => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`; return `${f(last)} -> ${f(next)}`; };
  // the short first backup (1 to 3 January) does not empty the lists
  assert.equal(c('2027-01-01T16:00'), '1/1 6 -> 1/18 6'); assert.equal(c('2027-01-04T10:00'), '1/1 6 -> 1/18 6'); assert.equal(c('2027-01-18T05:59'), '1/1 6 -> 1/18 6'); assert.equal(c('2027-01-18T06:00'), '1/18 6 -> 2/1 6');
  assert.equal(c('2027-04-12T06:30'), '4/12 6 -> 4/26 6'); // after the clocks change
  assert.equal(c('2027-04-12T05:30'), '3/29 6 -> 4/12 6');
});

import { readAd } from '../worker/parse.ts';
import { SOURCE } from '../worker/sources.ts';
test('ads with stray characters can be read', () => {
  const ad = (t: string) => readAd(`<script type="application/ld+json">{"@type":"JobPosting","title":"${t}"}</script>`)?.title;
  assert.equal(ad('Impiegata\\o Amministrativo\\a'), 'Impiegata\\o Amministrativo\\a'); assert.equal(ad('Riga\nnuova'), 'Riga nuova');
  assert.equal(ad('Dice \\"ok\\" \\u00e8 \\o'), 'Dice "ok" è \\o'); assert.equal(ad('C:\\\\dir \\o'), 'C:\\dir \\o');
});
test('Manpower topic pages', () => {
  const html = '<html><h2 class="title manpower"><a aria-label="x" href="/it/annuncio-lavoro/a/contabilita/addettoacontabilitaebilancio/1078434">Addetto/a Contabilit&agrave; e bilancio</a></h2><h2><a href="/it/annuncio-lavoro/a/b/saldatore/1078435">Saldatore</a></h2>';
  assert.deepEqual(SOURCE.manpower.read(html).map(x => x.id), ['manpower:1078434']);
});

import { periods } from '../shared/keywords.ts';
test('two-week backup periods', () => {
  const p = (s: string) => periods(new Date(s)).map(x => `${x.from.getMonth() + 1}/${x.from.getDate()}-${x.lastDay.getMonth() + 1}/${x.lastDay.getDate()}`);
  assert.deepEqual(p('2027-01-01T16:00'), ['1/1-1/3']); assert.deepEqual(p('2027-01-04T05:59'), ['1/1-1/3']); assert.deepEqual(p('2027-01-04T06:00'), ['1/4-1/17', '1/1-1/3']);
  assert.deepEqual(p('2027-02-01T10:00'), ['2/1-2/14', '1/18-1/31', '1/4-1/17', '1/1-1/3']);
  for (const x of periods(new Date('2027-06-01')).slice(0, -1)) { assert.equal(x.from.getDay(), 1); assert.equal(x.lastDay.getDay(), 0); } // Monday to Sunday
});

import { analyse, blocks } from '../shared/text.ts';
test('experience from the text', () => {
  const e = (t: string, title = '') => { const r = analyse(t, title); return r.exp === 'years' ? r.years : r.exp; };
  for (const [t, want] of [
    ['Requisiti\nesperienza non richiesta\n- buona volontà', 'none'], ['esperienza da 3 a 5 anni', 3], ['esperienza 1 anno', 1], ['- Esperienza di almeno due anni in ambito amministrativo', 2], ['Esperienza triennale nel ruolo', 3],
    ['Inserimento anche di neolaureati', 'none'], ['- Esperienza pregressa, anche breve, in studi professionali', 'short'], ['- Gradita esperienza nel ruolo', 'plus'], ['- Esperienza pregressa nel ruolo, preferibilmente in aziende', 'some'],
    ['Retribuzione commisurata all\'esperienza maturata', null], ['La nostra azienda, da oltre 30 anni leader nel settore', null], ['Contratto a tempo determinato di 2 anni', null], ['RAL da definire in\nbase alle competenze e alle esperienze maturate.', null],
    ['- Esperienza professionale di almeno 8-10\nanni nel ruolo', 8], ['At least 3 years of experience in accounting', 3], ['offriamo una customer experience unica', null],
  ] as const) assert.equal(e(t), want, t);
  assert.equal(e('Cerchiamo una persona precisa', 'Contabile esperto/a'), 'some');
});
test('languages and tools', () => {
  const r = analyse('- Ottima conoscenza della lingua inglese (C1)\n- Gradita la conoscenza del tedesco\n- Buon uso di Excel, SAP e Zucchetti\nExcellent team');
  assert.deepEqual(r.lang, { English: 'strong', German: 'plus' }); assert.deepEqual(r.tools, ['Excel', 'SAP', 'Zucchetti']);
  assert.deepEqual(analyse('Azienda multinazionale inglese cerca contabile. Excellent team. Mi sap dire').tools, []); assert.deepEqual(analyse('Gruppo tedesco leader').lang, {});
});
test('repeats are hidden, other towns stay', () => {
  const x = (id: string, o: object = {}) => ({ id, source: 'adecco', title: 'Buyer', company: '', place: 'Torino', mark: null, closedOn: null, posted: '2026-12-01', nlp: { ...analyse('a'.repeat(300)) }, ...o });
  const ids = (l: ReturnType<typeof x>[]) => withoutCopies(l).map(j => j.id);
  assert.deepEqual(ids([x('1'), x('2', { posted: '2026-12-21' }), x('3', { place: 'Lodi' })]), ['2', '3']);
  assert.deepEqual(ids([x('1', { mark: 'applied' }), x('2', { posted: '2026-12-21' })]), ['1']); assert.deepEqual(ids([x('1', { nlp: analyse('') }), x('2', { nlp: analyse('') })]), ['1', '2']);
  assert.deepEqual(blocks('Requisiti\nnull\n- SAP\n- SAP').map(b => b.kind), ['head', 'item']);
});

import { explain, agencyError, agencyReason } from '../shared/errors.ts';
test('error codes have a reason', () => {
  assert.deepEqual([explain(503, 'error code: 1102').code, explain(503, 'error code: 1102').title], ['503 / 1102', 'Computing limit reached']);
  assert.equal(explain(429, '<title>Error 1027</title> error code: 1027').title, 'Daily request limit reached'); assert.equal(explain(500, '', 'DB').title, 'Database problem');
  assert.equal(explain(0, '', 'OFFLINE').code, 'OFFLINE'); assert.equal(explain(522).title, 'Server not available'); assert.equal(explain(404).title, 'Not found');
  assert.equal(agencyError(new Error('503')), '503'); assert.equal(agencyError(Object.assign(new Error('The operation timed out'), { name: 'TimeoutError' })), 'TIMEOUT'); assert.equal(agencyError(new TypeError('fetch failed')), 'NETWORK');
  for (const c of ['403', '429', '503', '521', 'EMPTY', 'TIMEOUT', '418']) assert.ok(agencyReason(c).length > 10);
});
import { advise, readCv, body } from '../shared/cv.ts';
import { analyse as read2 } from '../shared/text.ts';
test('which CV to send', () => {
  const job = (title: string, roles: string[], text = '', english = false) => ({ title, roles, english, nlp: read2(text, title) }) as any;
  assert.equal(advise(job('Contabile junior', ['accounting']), []).ideal, 'accounting-it'); assert.equal(advise(job('Junior Data Analyst', ['data'], '', true), []).ideal, 'data-en');
  assert.equal(advise(job('Junior Controller', ['control']), []).ideal, 'finance-it'); assert.equal(advise(job('Impiegato amministrativo', ['admin']), []).ideal, 'general-it');
  const duties = 'Registrazione fatture attive e passive, prima nota, riconciliazioni bancarie, liquidazione IVA, bilancio.';
  assert.equal(advise(job('Impiegato amministrativo', ['admin'], duties), []).ideal, 'accounting-it');
  const it = readCv({ slot: 'accounting-it', md: duties }), en = readCv({ slot: 'finance-en', md: 'Budget, forecast, variance analysis, accounts payable, bank reconciliation' });
  const a = advise(job('Contabile', ['accounting'], duties), [en, it]); assert.equal(a.best.slot, 'accounting-it'); assert.equal(a.best.share, 1); assert.ok(a.all[1].has.includes('Reconciliation')); // across languages
  const d = advise(job('Junior Data Analyst', ['data'], 'Analisi dei dati, dashboard, SQL, Python, reportistica'), [it]); assert.deepEqual([d.best.slot, d.uploaded, d.all[0].slot], ['data-it', false, 'accounting-it']); // right type, missing
  assert.equal(advise(job('Apprendista contabile junior', ['accounting'], 'Archiviazione documenti, azienda di logistica'), []).ideal, 'accounting-it');
  assert.equal(body('# x.pdf\n## Metadata\n- a\n\n## Contents\n### Page 1\nCiao'), 'Ciao');
});
import { town } from '../worker/apis.ts';
import { locate } from '../worker/geo.ts';
test('Jooble towns with a province in brackets', () => {
  assert.deepEqual(town('Moncalieri (TO)'), ['Moncalieri', 'TO']); assert.deepEqual(town('Torino, TO'), ['Torino', 'TO']); assert.deepEqual(town('Milano'), ['Milano', undefined]);
  for (const s of ["Ozzano dell'Emilia (BO)", 'San Lazzaro di Savena (BO)', 'Sesto San Giovanni (MI)', 'Zola Predosa (BO)', 'Cerea (VR)', 'Vimercate (MB)']) { const [a, b] = town(s), p = locate([a], b); assert.ok(p && !p.approx, s); }
});
import { guessSlot } from '../shared/cv.ts';
import { toAd } from '../shared/keywords.ts';
test('a CV goes to the right place by itself', () => {
  for (const [n, s] of [['BeraS_CV_General_EN.pdf', 'general-en'], ['BeraS_CV_Data_IT.pdf', 'data-it'], ['BeraS_CV_Finance_EN.pdf', 'finance-en'], ['BeraS_CV_Accounting_IT.pdf', 'accounting-it'], ['cv finanza italiano.docx', 'finance-it']]) assert.equal(guessSlot(n, ''), s);
  assert.equal(guessSlot('cv (3).pdf', 'Mario Prova\nData Analyst\nI worked with the team for the company and built dashboards with SQL.'), 'data-en');
  assert.equal(guessSlot('curriculum.pdf', 'Mario Prova\nImpiegato contabile\nGestione della prima nota e delle fatture di vendita per il cliente.'), 'accounting-it');
});
test('AI category', () => {
  const row = (ai: any) => toAd({ data: { roles: ['control', 'credit'] }, run: 1, first_seen: '2027-01-01', ai });
  assert.deepEqual(row({ role: 'credit', sure: .9 }).roles, ['credit']); assert.deepEqual(row({ role: 'hr', sure: .3 }).roles, ['control', 'credit']); assert.deepEqual(row(null).roles, ['control', 'credit']);
  const b = row({ role: 'credit', sure: .9, entry: .9, italian: .9 }); assert.deepEqual([b.beginner, b.fluentItalian], [true, true]);
  const o = row({ role: 'none', sure: .8 }); assert.deepEqual([o.other, o.roles], [true, ['control', 'credit']]);
});

test('Gi Group: list, 1970 closing date, town and contract', () => {
  const row = (href: string, title: string, prov: string) => `<a itemprop="url" href="${href}" class="ggp-job-title-url" data-job='{"offerTitle":"x","province":"${prov}"}'><h2 class="ggp-job-item-title">${title}</h2></a>`;
  const list = row('/offerte-lavoro-dettaglio/milano-contabile/1/', 'CONTABILE', 'Milano') + row('/offerte-lavoro-dettaglio/bari-contabile/2/', 'Contabile', 'Bari') + row('/offerte-lavoro-dettaglio/milano-saldatore/3/', 'Saldatore', 'Milano') + row('#', '', '');
  assert.deepEqual(SOURCE.gigroup.read(list).map(x => x.id), ['gigroup:1']);
  const { job } = toJob('gigroup:1', 'gigroup', 'https://x', { title: 'CONTABILE', datePosted: '28/12/2026', validThrough: '1970-04-01', jobLocation: { address: { addressLocality: 'Cernusco sul naviglio', addressRegion: 'Milano' } } });
  assert.equal(job.closes, null); assert.equal(toJob('gigroup:1', 'gigroup', 'https://x', { title: 'Contabile', validThrough: '2026-07-11' }).job.closes, null); assert.equal(job.posted, '2026-12-28'); assert.equal(job.place, 'Cernusco sul Naviglio'); assert.ok('milano' in job.near);
  const c = (s: string) => `<span>Contratto:</span> <span><strong>${s}</strong></span>`;
  assert.equal(giContract(c('Contratto a tempo determinato - in somministrazione'), ''), 'Temporary');
  assert.equal(giContract(c('Contratto a tempo determinato - in azienda'), 'a tempo indeterminato'), '');
  assert.equal(giContract(c('Contratto a tempo indeterminato - in azienda'), ''), 'Permanent');
  assert.equal(giContract('', ''), '');
});

test('LHH: only Italian ads near the cities', () => {
  const u = (s: string) => `<url><lastmod>2026-12-22T10:00:00Z</lastmod><loc>https://www.lhh.com/it-it/cerca-lavoro/${s}</loc></url>`;
  assert.deepEqual(SOURCE.lhh.read(u('contabile-di-cantiere-milano-milano/jn-122026-1') + u('contabile-senior-roma-roma/jn-072026-2') + u('supply-chain-manager-mirandola-modena/jn-092026-3') + u('tecnico-di-laboratorio-legnago-verona/jn-122026-4') + u('contabile-firenze-firenze/jn-122026-5')).map(x => x.id), ['lhh:jn-122026-1', 'lhh:jn-092026-3']);
});
test('work abroad with an Italian province is left out', () => {
  const job = (town: string) => toJob('lhh:1', 'lhh', 'https://x', { title: 'Controller', jobLocation: { address: { addressLocality: town, addressRegion: 'Torino' } } }).job.roles.length;
  assert.equal(job('Berlino'), 0); assert.ok(job('Moncalieri') > 0);
});
test('Umana and AxL lists, and Umana\'s comment inside the ad', () => {
  const u = (s: string) => `<url><loc>${s}</loc></url>`;
  assert.deepEqual(SOURCE.umana.read(u('https://www.umana.it/per-le-persone/offerte-di-lavoro/impiegato-contabile/317450/') + u('https://www.umana.it/per-le-persone/offerte-di-lavoro/saldatore/3/')).map(x => x.id), ['umana:317450']);
  assert.deepEqual(SOURCE.axl.read(u('https://axl.spodshr.com/jobs/0qsh/B3jV') + u('https://axl.spodshr.com/about')).map(x => x.id), ['axl:B3jV']);
  assert.equal(readAd('<script type="application/ld+json">\n{ "@type": "JobPosting",\n  //"employmentType" : "X",\n "url": "https://a.it", "title": "Contabile" }</script>').title, 'Contabile');
});
import { fromMain, SMALL } from '../shared/keywords.ts';
import { distance } from '../web/help.ts';
test('small cities show the distance from a main city', () => {
  const m = Object.fromEntries(SMALL.map(c => [c.id, `${fromMain(c).km} ${fromMain(c).city.name}`]));
  assert.equal(m.como, '39 Milan'); assert.equal(m.treviso, '101 Verona'); assert.match(m.trento, /Verona$/); assert.equal(m.modena, '37 Bologna');
  const ad = (place: string) => { const p = locate([place])!; return distance({ place, lat: p.lat, lon: p.lon, approx: false, near: near(p) } as never); };
  assert.equal(ad('Como'), '39 km from Milan'); assert.equal(ad('Milano'), ''); assert.match(ad('Padova'), /^\d+ km from Treviso, \d+ km from Verona$/); assert.match(ad('Monza'), /^\d+ km from Milan$/);
});
