// What a job (or a CV) is about: one name for each topic, found by Italian and English words.
// So an Italian ad can be compared with an English CV. `w` is lower for topics that nearly every ad has.
export type Field = 'general' | 'data' | 'finance' | 'accounting';
type Topic = { name: string; field: Field; re: RegExp; w?: number };
const t = (field: Field, list: [string, RegExp, number?][]): Topic[] => list.map(([name, re, w]) => ({ name, field, re, w }));

export const TOPICS: Topic[] = [
  ...t('accounting', [
    ['General accounting', /contabilit\S{0,2} (generale|ordinaria|semplificata)|partita doppia|scritture contabili|registrazion\S+ contabil|general (ledger|accounting)|bookkeep|journal entr/],
    ['Supplier invoices', /ciclo (attivo e )?passiv|fattur\S+ (\S+ )?(fornitor|passiv)|(attiv[aeio] e|ed?) passiv[aeio]|contabilit\S{0,2} fornitor|accounts? payable|(supplier|vendor|purchase) invoice/],
    ['Customer invoices', /ciclo attiv|fattur\S+ (\S+ )?(attiv|client)|contabilit\S{0,2} client|emissione (di |delle )?fattur|accounts? receivable|(customer|sales) invoice|\bbilling\b/],
    ['Reconciliation', /riconcilia(zion|t|r)|reconcil/], ['Prima nota', /prima nota|petty cash/], ['VAT', /\biva\b|\bvat\b/], ['Intrastat', /intrastat|esterometro/],
    ['Tax filings', /\bf24\b|adempimenti (\S+ )?fiscal|dichiarazion\S+ (\S+ )?(fiscal|dei redditi)|tax (return|filing|complian)|\b730\b|certificazion\S+ unic/],
    ['Annual accounts', /\bbilanc[io]|financial statement|annual accounts|balance sheet/], ['Month-end closing', /chiusur\S+ (\S+ )?(contabil|mensil|period|trimestral|annual|infrannual|di bilancio|del bilancio|di fine)|(month|year|quarter)[- ]end|(monthly|annual|financial) clos/],
    ['Fixed assets', /cespit|fixed asset|ammortament|depreciation/], ['Accounting standards', /\bifrs\b|\bias\b|\boic\b|principi contabil|\bgaap\b|accounting standard/], ['E-invoicing', /fatturazione elettronica|\bsdi\b|e-?invoic|electronic invoic/],
    ['Payments', /\bpagament|\bincass|\bpayments?\b/, .5], ['Expense reports', /note spes|expense report|travel expense/],
  ]),
  ...t('finance', [
    ['Budget and forecast', /\bbudget|forecast|pianificazione (economic|finanziar)|financial planning/], ['Variance analysis', /scostament|varianc/],
    ['Cost analysis', /analisi (dei |di )?cost|centr[oi] di costo|cost[oi] (industrial|di prodott|standard)|contabilit\S{0,2} (analitica|industriale)|cost (analysis|account|control)|marginalit|margin analysis/],
    ['Management control', /controllo di gestione|management control|\bcontrolling\b|report\S* (direzional|gestional)|management report/], ['Consolidation', /bilanci\S* consolidat|consolidamento|consolidation|group reporting/],
    ['Financial analysis', /analisi (\S+ )?(finanziar|economic|di bilancio|dei bilanci)|financial (analysis|ratio)|indici di bilancio/], ['Financial modelling', /modell\S+ (\S+ )?finanziar|financial model|business plan|\bdcf\b/],
    ['M&A and valuation', /\bm ?& ?a\b|due diligence|valutazion\S+ (d.aziend|aziendal)|(company|business|equity) valuation|corporate finance|operazioni straordinarie/],
    ['Treasury', /tesoreri|treasury|cash ?flow|flussi di cassa|cash management|liquidit/], ['Credit analysis', /merito credit|credit (risk|analy|assess|scoring)|rischio di credito|istruttori[ae] (\S+ )?(credit|fid)|affidament\S* (bancar|client)/],
    ['Debt collection', /recupero credit|sollecit\S* (\S+ )?pagament|insolut|debt collection|dunning|credit control|overdue/], ['Risk management', /risk (management|assess|analy)|gestione (del |dei )?risch|analisi (del |dei )?risch/],
    ['Compliance', /\bcompliance\b|d\.?lgs\.? ?231|normativa (bancaria|finanziaria|assicurativa)/], ['Anti-money laundering', /antiriciclaggio|money laundering|\baml\b|\bkyc\b/], ['Audit', /\baudit|revision[ei] (contabil|legal|del bilancio|dei cont)/],
    ['Investments', /investiment|investments?\b|portfolio|asset management|\bfond[io] (comun|d.invest|pension)|securities|strumenti finanziari|equity research/], ['Banking operations', /(operazion\S+|prodott\S+|serviz\S+|filial\S+|sportell\S+) (\S+ )?bancar|bank(ing)? (operations|branch|products)|bonific/],
    ['Insurance', /\bsinistr[io]|polizz[ae]|assicurativ|insurance|underwriting/],
  ]),
  ...t('data', [
    ['Data analysis', /analisi (\S+ )?dati|analizz\S+ (i |dei |grandi )?dati|data analy|analy[sz]\w+ (\w+ )?data\b/], ['Dashboards', /dashboard|cruscott|data visuali/], ['Business intelligence', /business intelligence|\bbi\b/], ['KPIs', /\bkpis?\b|indicatori di performance/],
    ['Data quality', /(pulizia|qualit\S{0,2}) (dei |del )dat|data (clean|quality|preparation|governance)/], ['Statistics', /statistic|regression|econometr/], ['Machine learning', /machine learning|modell\S+ predittiv|predictive|deep learning/],
    ['Databases and ETL', /\betl\b|data ?warehouse|\bdatabases?\b|\bdata ?base\b|data (pipeline|model)|data engineer/], ['Requirements', /requisiti (di business|funzional)|(business|functional) requirement|analisi funzional|functional analysis|user stor/],
    ['Process improvement', /(miglioramento|ottimizzazione|mappatura|analisi) (continuo )?(dei |di )process|process (improvement|mapping|analysis|optimi)|as-is/], ['Reporting', /reportistic|\breporting\b|\breports?\b/, .5],
  ]),
  ...t('general', [
    ['Document filing', /archiviazion|gestione documental|documentazione amministrativ|document management|\bfiling\b/, .5], ['Data entry', /data entry|(inserimento|caricamento) (dei |di )?dati/, .7], ['Reception and secretary', /centralino|reception|front office|segreteri|accoglienza|secretar|switchboard/],
    ['Customer orders', /ordini (\S+ )?client|(gestione|inserimento|evasione) (degli |di )?ordini|order (management|processing|entry)|sales order/], ['Purchasing', /(ufficio|ordini|gestione|responsabile) (degli |di )?acquist|procurement|purchasing|approvvigionament/],
    ['Logistics', /logistic|spedizion|magazzin|shipping|warehous/], ['Customer service', /customer (service|care|support)|assistenza (alla |ai )?client|supporto (alla |ai )?client/], ['Contracts and tenders', /gestione (dei )?contratt|gar[ae] d.appalto|contract management|\btenders?\b/],
    ['Payroll', /payroll|cedolin|bust[ae] paga|\bpaghe\b/], ['Attendance', /(rilevazione|gestione|registrazione) (delle |dei )?presenz|timesheet|attendance/], ['Recruiting', /selezione del personale|recruit|talent acquisition|screening cv/],
  ]),
];
const BY_NAME = new Map(TOPICS.map(x => [x.name, x]));
export const fieldOf = (name: string) => BY_NAME.get(name)?.field;
export const weightOf = (name: string) => BY_NAME.get(name)?.w ?? 1;
const flat = (s: string) => s.toLowerCase().replace(/[’`´]/g, "'").replace(/[*_#|]+/g, ' ').replace(/\s+/g, ' ');
export const topics = (text: string) => { const s = flat(text); return TOPICS.filter(x => x.re.test(s)).map(x => x.name); };

/** Practical facts about the job. */
const FACTS: [string, RegExp][] = [
  ['Remote or hybrid', /smart ?working|lavoro (agile|ibrido|da remoto|da casa)|da remoto|\bibrid[oa]\b|\bhybrid\b|\bremote(ly)?\b|work from home|telelavoro/],
  ['Part time', /part[- ]?time|tempo parziale/], ['Temporary cover', /sostituzione (di )?(maternit|una maternit|malattia)|maternity (cover|leave)/],
  ['Degree asked', /\blaurea\b|laureat[oaie]\b|\bdegree\b|\bgraduates?\b|\bbachelor|\bmaster'?s\b/], ['Diploma is enough', /diploma (o|e\/o|\/) ?(una )?laurea|diploma di (ragioneria|maturit|scuola)|diploma in ragioneria|high school diploma/],
  ['Driving licence or car', /patente|automunit|driving licen[cs]e/], ['Accounting firm', /studio (commercialist|professionale|associato|di commercialist)|studi (commercialist|professionali)|accounting firm/],
];
export function facts(text: string) {
  const s = flat(text).replace(/full[- ]?time o part[- ]?time/g, 'part time').replace(/(no|non (è |e' )?(previsto|possibile)( lo| il)?) (smart ?working|part[- ]?time)/g, ' ');
  const found = FACTS.filter(([, re]) => re.test(s)).map(([n]) => n);
  return found.includes('Diploma is enough') ? found.filter(n => n !== 'Degree asked') : found;
}
export const FACT_NAMES = FACTS.map(f => f[0]);
