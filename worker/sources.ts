import { MAYBE, matchRoles } from './match.ts';
import { locate, locateTail, near, provinceOf } from './geo.ts';
import { plain, unescape } from './parse.ts';

export type Found = { id: string; url: string; lastmod: string };
type Source = { pages: string[]; read(body: string): Found[] };

export const UA = 'Mozilla/5.0 (compatible; JobFinder/1.0; personal job search)';

// Only pages that each site's robots.txt allows. No logins, and no search pages that robots.txt blocks.
function sitemap(xml: string): { url: string; lastmod: string }[] {
  const out = [];
  // Plain text search is far quicker here than one big pattern.
  for (let at = xml.indexOf('<url>'); at >= 0;) {
    const end = xml.indexOf('</url>', at), m = ['', xml.slice(at + 5, end < 0 ? undefined : Math.min(end, at + 700))];
    at = end < 0 ? -1 : xml.indexOf('<url>', end);
    if (!MAYBE.test(m[1])) continue;
    const loc = m[1].match(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/)?.[1];
    if (loc) out.push({ url: unescape(loc), lastmod: m[1].match(/<lastmod>\s*([\d-]{10})/)?.[1] ?? '' });
  }
  return out;
}
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const parts = (url: string) => url.replace(/^https?:\/\/[^/]+|[?#].*$/g, '').split('/').filter(Boolean).map(p => (p.includes('%') ? decode(p) : p));
const tooFar = (town: string, province?: string) => { const p = locate([town], province); return !!p && !Object.keys(near(p)).length; };
const sixtyDaysAgo = () => new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);

// Manpower's sitemap can lag behind for days, so its topic pages (18 ads each, newest first) are read too.
const MANPOWER: [string, number][] = [['contabilita', 3], ['amministrazione', 5], ['finance', 2], ['legal', 1], ['acquisti', 2], ['customer-care', 2], ['hr', 2]];

// Gi Group's sitemap is empty, so its topic pages are read (20 ads each). "Altro" is large and is read by region.
const GI: [string, number][] = [['contabilita', 4], ['back-office-amministrazione', 5], ['banking-middle-office', 1], ['business-analyst', 1], ['consulenza-strategica', 1], ['insurance-back-office', 1],
  ['impiegatizio-generalista', 1], ['legal', 1], ['life-sciences-legal', 1], ['it-analisi', 1], ['it-dati', 1], ['governo', 1], ['trasporti-impiegatizio', 2], ['contact-center', 1],
  ['servizio-clienti-post-vendita', 1], ['acquisti', 2], ['hr-amministrazione-e-payroll', 2], ['hr-talent-acquisition-formazione-e-sviluppo', 1]];
const GI_OTHER: [string, number][] = [['lombardia', 5], ['piemonte', 3], ['veneto', 3], ['emilia-romagna', 3], ['trentino-alto-adige', 1]];
const giPages = (path: string, n: number) => Array.from({ length: n }, (_, i) => `https://www.gigroup.it/offerte-lavoro/${path}/${i ? `?npage=${i + 1}` : ''}`);

const MP_WORDS = ['contabile', 'accountant', 'controller', 'financial-analyst', 'finance', 'credit', 'tesoreria', 'tax', 'audit', 'risk', 'compliance', 'business-analyst', 'data-analyst', 'back-office', 'corporate-finance', 'buyer', 'payroll', 'customer-service'];
const MP_REGIONS = ['lombardia', 'piemonte', 'veneto', 'emilia-romagna'];

/** Adecco and LHH end the address with town and province, e.g. contabile-nerviano-milano. True when that place is surely too far. */
function farBySlug(slug: string): boolean {
  const w = slug.split('-'), prov = [1, 2, 3].map(n => w.slice(-n).join(' ')).find(x => provinceOf(x));
  if (!prov) return false;
  if (FAR.has(provinceOf(prov)!)) return true;
  const t = locateTail(w.slice(0, -prov.split(' ').length).join(' '), provinceOf(prov));
  return !!t && !Object.keys(near(t.point)).length;
}

export const SOURCE: Record<string, Source> = {
  adecco: {
    pages: ['https://www.adecco.com/sitemap-jobs-italy-it.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const [, , slug, id] = parts(url);
      if (!slug || !id || !matchRoles(slug).length) return [];
      if (farBySlug(slug)) return [];
      return [{ id: `adecco:${id.toLowerCase()}`, url, lastmod }];
    }),
  },
  randstad: {
    pages: ['https://www.randstad.it/sitemaps/jobs/it/sitemap-jobdetails.xml', 'https://www.randstad.it/sitemaps/jobs/it/sitemap-jobdetails-2.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const seg = (parts(url)[1] ?? '').split('_');
      if (seg.length < 3 || !matchRoles(seg[0]).length || tooFar(seg[seg.length - 2])) return [];
      return [{ id: `randstad:${seg[seg.length - 1]}`, url, lastmod }];
    }),
  },
  synergie: {
    pages: ['https://www.synergie-italia.it/sitemap-jobs.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const slug = parts(url)[2] ?? '', id = slug.match(/-(\d+)$/)?.[1];
      // "impiegato/a" becomes "impiegatoa" in the address
      return id && matchRoles(slug).length ? [{ id: `synergie:${id}`, url, lastmod }] : [];
    }),
  },
  manpower: {
    pages: ['https://www.manpower.it/sitemap/italy/it-manpower/sitemap_job-offer.xml',
      ...MANPOWER.flatMap(([topic, n]) => Array.from({ length: n }, (_, i) => `https://www.manpower.it/it/trova-lavoro/funzioni/${topic}${i ? `/p${i + 1}` : ''}`))],
    read: b => { const since = sixtyDaysAgo();
      if (!b.slice(0, 200).includes('<?xml')) return [...b.matchAll(/<h2[^>]*>\s*<a[^>]*href="(\/it\/annuncio-lavoro\/[^"?#]+\/(\d+))"[^>]*>([\s\S]*?)<\/a>/g)]
        .filter(m => matchRoles(plain(m[3])).length).map(m => ({ id: `manpower:${m[2]}`, url: `https://www.manpower.it${m[1]}`, lastmod: '' })); return sitemap(b).flatMap(({ url, lastmod }) => {
      const p = parts(url), id = p[p.length - 1];
      return lastmod >= since && /^\d+$/.test(id) && matchRoles(p[p.length - 2]).length ? [{ id: `manpower:${id}`, url, lastmod }] : [];
    }); },
  },
  lhh: {
    pages: ['https://www.lhh.com/sitemap-jobs-italy-it.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const [, , slug, id] = parts(url);
      return slug && /^jn-[\d-]+$/.test(id ?? '') && matchRoles(slug).length && !farBySlug(slug) ? [{ id: `lhh:${id}`, url, lastmod }] : [];
    }),
  },
  umana: {
    pages: ['https://www.umana.it/jobs-sitemap.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const [, , slug, id] = parts(url);
      return /^\d+$/.test(id ?? '') && matchRoles(slug).length ? [{ id: `umana:${id}`, url, lastmod }] : [];
    }),
  },
  axl: {
    // The addresses do not show the job title, so every new ad is opened once. The pages are small.
    pages: ['https://axl.spodshr.com/sitemap.xml'],
    read: b => [...b.matchAll(/<loc>(https:\/\/axl\.spodshr\.com\/jobs\/\w+\/(\w+))<\/loc>/g)].map(m => ({ id: `axl:${m[2]}`, url: m[1], lastmod: '' })),
  },
  gigroup: {
    pages: [...GI.flatMap(([t, n]) => giPages(`${t}-ap`, n)), ...GI_OTHER.flatMap(([r, n]) => giPages(`altro-ap/${r}-re`, n))],
    read: b => b.split('itemprop="url" href="').slice(1).flatMap(x => {
      const ad = x.slice(0, 2500), path = ad.slice(0, ad.indexOf('"')), id = path.match(/^\/offerte-lavoro-dettaglio\/[^/]+\/(\d+)\/$/)?.[1];
      const title = plain(ad.match(/<h2[^>]*>([\s\S]*?)<\/h2>/)?.[1] ?? ''), prov = provinceOf(ad.match(/"province":"([^"]*)"/)?.[1] ?? '');
      return id && matchRoles(title).length && !(prov && FAR.has(prov)) ? [{ id: `gigroup:${id}`, url: `https://www.gigroup.it${path}`, lastmod: '' }] : [];
    }),
  },
  hays: {
    pages: ['https://www.hays.com/sitemap/it-IT-job-sitemap.xml'],
    read: b => sitemap(b).flatMap(({ url, lastmod }) => {
      const m = (parts(url)[2] ?? '').match(/^(.*)_(\d+)$/);
      const t = m && locateTail(m[1]);
      return m && matchRoles(m[1]).length && !(t && !Object.keys(near(t.point)).length) ? [{ id: `hays:${m[2]}`, url, lastmod }] : [];
    }),
  },
  michaelpage: {
    pages: [
      ...MP_WORDS.flatMap(w => MP_REGIONS.map(r => `https://www.michaelpage.it/jobs/${w}/${r}`)),
      // A page holds 30 ads. Only these searches have more in Lombardy.
      ...['contabile', 'finance', 'back-office'].flatMap(w => [1, 2].map(n => `https://www.michaelpage.it/jobs/${w}/lombardia?page=${n}`)),
      'https://www.michaelpage.it/jobs/trentino-alto-adige', // few ads, so one page holds them all
    ],
    read: b => [...new Set(b.match(/\/job-detail\/[^"?#\s]+\/ref\/jn-[\d-]+/g) ?? [])]
      .filter(p => matchRoles(p.split('/')[2]).length)
      .map(p => ({ id: `michaelpage:${p.split('/ref/')[1]}`, url: `https://www.michaelpage.it${p}`, lastmod: '' })),
  },
};

// Provinces with no town inside any 50 km circle.
import places from './places.json';
const FAR: Set<string> = (() => {
  const ok = new Set<string>(), all = new Set<string>();
  for (const list of Object.values(places.towns) as unknown as [string, number, number][][])
    for (const [p, lat, lon] of list) { all.add(p); if (!ok.has(p) && Object.keys(near({ lat, lon })).length) ok.add(p); }
  return new Set([...all].filter(p => !ok.has(p)));
})();
