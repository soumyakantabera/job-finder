// Test of AI sorting on the free daily allowance of Workers AI. Ads wait in the table ai_sort, one row per ad and model.
// Nothing on the site uses the answers yet.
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
export const MODELS: Record<string, string> = { 'clef-flash': '@cf/cloudflare/clef-flash', clef: '@cf/cloudflare/clef' };
type Answer = { answers: { role: { choice: string; confidence?: number; probabilities?: unknown } }; usage?: { total_tokens?: number; input_tokens?: number } };

/** Sorts the next waiting ads. Returns how many still wait. */
export async function sortAds(db: D1Database, ai: Ai, most = 5): Promise<{ left: number; error?: string }> {
  const rows = (await db.prepare(`SELECT s.id, s.model, json_extract(j.data,'$.title') title, substr(j.full_text,1,3500) t FROM ai_sort s JOIN jobs j ON j.id=s.id
    WHERE s.answer IS NULL AND s.tries < 3 ORDER BY s.model DESC, s.rowid LIMIT ?`).bind(most).all<{ id: string; model: string; title: string; t: string }>()).results;
  if (!rows.length) return { left: 0 };
  let error = '';
  const done = await Promise.all(rows.map(async r => {
    try {
      const a = await (ai.run as (m: string, i: unknown) => Promise<Answer>)(MODELS[r.model], {
        model: r.model, state: `Job title: ${r.title}\n\nJob ad, in Italian or English:\n${r.t}`,
        questions: { role: { type: 'choice', instructions: 'Which kind of work is this job mainly about? Judge by the duties, then the title.', criteria: CRITERIA } },
      });
      return db.prepare('UPDATE ai_sort SET answer=?, sure=?, raw=?, error=NULL WHERE id=? AND model=?').bind(a.answers.role.choice, a.answers.role.confidence ?? null, JSON.stringify(a), r.id, r.model);
    } catch (e) {
      error = String((e as Error)?.message ?? e).slice(0, 300);
      return db.prepare('UPDATE ai_sort SET tries=tries+1, error=? WHERE id=? AND model=?').bind(error, r.id, r.model);
    }
  }));
  await db.batch(done);
  const left = (await db.prepare('SELECT count(*) n FROM ai_sort WHERE answer IS NULL AND tries < 3').first<{ n: number }>())!.n;
  return { left, ...(error && { error }) };
}
