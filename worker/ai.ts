import { ASK } from './ask.ts';
import { renew } from './cache.ts';

// AI sorting on the free daily allowance of Workers AI (10,000 neurons, about 2,000 ads). Ads wait in the table ai_sort.
// The model answered 98 of 99 hand-labelled ads right, against 93 for the keyword rules.
const CRITERIA: Record<string, string> = {
  accounting: 'General bookkeeping and accounting: contabilità generale, prima nota, registrations of both supplier and customer invoices, bank reconciliation, VAT, accounting firm (studio commercialista)',
  apar: 'Mainly one side of invoicing: only supplier accounts (ciclo passivo, contabilità fornitori), only customer accounts (ciclo attivo, contabilità clienti), or issuing invoices (fatturazione)',
  control: 'Management control: controllo di gestione, controller, cost and margin analysis, industrial controlling',
  fpa: 'Financial analyst: financial analysis, budgeting and forecasting, FP&A, group reporting, financial ratings',
  treasury: 'Treasury, cash management, tax advice, tax returns, tax assistance (CAF, 730)',
  credit: 'Credit analysis, customer credit limits, overdue payments and debt collection (recupero crediti)',
  risk: 'Risk management, compliance, anti-money-laundering, external or internal audit, revisione legale',
  insurance: 'Insurance work: claims (sinistri), policies, underwriting, actuarial; also leasing',
  banks: 'Bank branch or bank teller, banking back or middle office, funds, trust companies',
  mna: 'Corporate finance, mergers and acquisitions, company valuation, restructuring, investments',
  data: 'Data analysis, dashboards, business intelligence, reporting with Power BI or SQL',
  ba: 'Business, process or functional analyst, software requirements, ERP consulting',
  admin: 'General office administration or secretary work, documents and data entry, with little or no accounting',
  buying: 'Purchasing, buyer, supply chain, logistics, shipping, production planning',
  customer: 'Customer service, sales back office (back office commerciale), customer orders and quotes, e-commerce',
  hr: 'Human resources, recruiting, payroll, paghe, presenze, amministrazione del personale',
  none: 'None of these, for example a lawyer, technician, seller or factory worker',
};
const MODEL = 'clef-flash';
type Answer = { answers: { role: { choice: string; confidence?: number }; entry: { noul: number }; italian: { noul: number } } };

/** Puts ads that were not sorted yet in the queue, finance and accounting first. */
export const queueAds = (db: D1Database) => db.prepare(`INSERT OR IGNORE INTO ai_sort (id, model) SELECT id, '${ASK}' FROM jobs WHERE state='open' AND data IS NOT NULL
  ORDER BY json_extract(data,'$.roles[0]') IN ('buying','customer','hr'), first_seen DESC`).run();

/** Finds waiting ads without reading the whole table. */
export const WAIT_INDEX = 'CREATE INDEX IF NOT EXISTS ai_wait ON ai_sort(model) WHERE answer IS NULL';
export const WAITING = `SELECT count(*) n FROM ai_sort WHERE model='${ASK}' AND answer IS NULL AND tries < 3`;
/** Sorts the next waiting ads. Returns how many still wait. */
export async function sortAds(db: D1Database, ai: Ai, most = 5): Promise<{ left: number; error?: string }> {
  const rows = (await db.prepare(`SELECT s.id, json_extract(j.data,'$.title') title, substr(j.full_text,1,3500) t FROM ai_sort s JOIN jobs j ON j.id=s.id
    WHERE s.model='${ASK}' AND s.answer IS NULL AND s.tries < 3 ORDER BY s.rowid LIMIT ?`).bind(most).all<{ id: string; title: string; t: string | null }>()).results;
  if (!rows.length) return { left: 0 };
  let error = '', sorted = 0;
  const done = await Promise.all(rows.map(async r => {
    try {
      const a = (await (ai.run as (m: string, i: unknown) => Promise<Answer>)(`@cf/cloudflare/${MODEL}`, {
        model: MODEL, state: `Job title: ${r.title}${r.t ? `\n\nJob ad, in Italian or English:\n${r.t}` : ''}`,
        questions: {
          role: { type: 'choice', instructions: 'Which kind of work is this job mainly about? Judge by the duties, then the title.', criteria: CRITERIA },
          entry: { type: 'noul', instructions: 'Is this job open to a recent graduate with less than one year of work experience?' },
          italian: { type: 'noul', instructions: 'Does the ad explicitly ask for fluent, excellent or native Italian?' },
        },
      })).answers; sorted++; const two = (n: number) => Math.round(n * 100) / 100;
      return db.prepare(`UPDATE ai_sort SET answer=?, sure=?, raw=?, error=NULL WHERE id=? AND model='${ASK}'`).bind(a.role.choice, two(a.role.confidence ?? 0), JSON.stringify({ entry: two(a.entry.noul), italian: two(a.italian.noul) }), r.id);
    } catch (e) {
      error = String((e as Error)?.message ?? e).slice(0, 300);
      const wait = /neuron|allocation|quota|limit|capacity|429/i.test(error) ? 0 : 1; // today's free allowance is used up: go on tomorrow
      return db.prepare(`UPDATE ai_sort SET tries=tries+?, error=? WHERE id=? AND model='${ASK}'`).bind(wait, error, r.id);
    }
  }));
  await db.batch(done);
  const left = (await db.prepare(WAITING).first<{ n: number }>())!.n;
  if (sorted && (!left || error)) await renew(db); // show the new categories
  return { left, ...(error && { error }) };
}
