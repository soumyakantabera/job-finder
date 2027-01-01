import places from './places.json';
import { CITIES, RADIUS_KM } from '../shared/keywords.ts';
import { norm } from './match.ts';

type Town = [string, number, number];
const towns = places.towns as unknown as Record<string, Town[]>;
const prov = places.prov as Record<string, string>;
const cap = places.cap as unknown as Record<string, [number, number]>;
const lookup = <T,>(o: Record<string, T>, k: string): T | undefined => (Object.hasOwn(o, k) ? o[k] : undefined);

const ENGLISH: Record<string, string> = { milan: 'milano', turin: 'torino', mantua: 'mantova', genoa: 'genova', venice: 'venezia', padua: 'padova', rome: 'roma', florence: 'firenze', naples: 'napoli' };

export type Point = { lat: number; lon: number; approx: boolean };

export function km(aLat: number, aLon: number, bLat: number, bLon: number) {
  const r = Math.PI / 180, x = Math.sin((bLat - aLat) * r / 2), y = Math.sin((bLon - aLon) * r / 2);
  return 12742 * Math.asin(Math.sqrt(x * x + Math.cos(aLat * r) * Math.cos(bLat * r) * y * y));
}

/** Towns within the radius, as city id -> km. Empty means too far. */
export function near(p: { lat: number; lon: number }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of CITIES) { const d = km(c.lat, c.lon, p.lat, p.lon); if (d <= RADIUS_KM) out[c.id] = Math.round(d); }
  return out;
}

export function provinceOf(s: string): string | undefined {
  const k = norm(s).replace(/^(provincia di|citta metropolitana di) /, '');
  return lookup(prov, k) ?? (/^[a-z]{2}$/.test(k) && lookup(cap, k.toUpperCase()) ? k.toUpperCase() : undefined);
}

/** Finds a town by name, using the province to separate towns that share a name. */
export function locate(names: string[], province?: string): Point | null {
  const sig = province ? provinceOf(province) : undefined;
  names = names.flatMap(n => (n.includes('/') ? [n, ...n.split('/')] : [n]));
  for (const raw of names) {
    const wide = /provincia|dintorni/i.test(raw);
    const key = norm(raw).replace(/ (e|ed) (provincia|dintorni|hinterland)$/, '').replace(/^provincia di /, '').replace(/ centro$/, '');
    const hits = lookup(towns, lookup(ENGLISH, key) ?? key);
    if (hits) {
      const hit = (sig && hits.find(h => h[0] === sig)) || (hits.length === 1 || !sig ? hits[0] : undefined);
      if (hit) return { lat: hit[1], lon: hit[2], approx: wide };
    }
  }
  for (const s of [sig, ...names.map(provinceOf)]) if (s && lookup(cap, s)) return { lat: cap[s][0], lon: cap[s][1], approx: true };
  return null;
}

/** Hays puts the town at the end of the address: try the last 4, 3, 2, 1 words. */
export function locateTail(slug: string, sig?: string): { point: Point; place: string; rest: string } | null {
  const w = norm(slug).split(' ');
  for (let n = Math.min(4, w.length - 1); n > 0; n--) {
    const tail = w.slice(-n).join(' '), hit = lookup(towns, tail)?.filter(h => !sig || h[0] === sig);
    if (!hit?.length) continue;
    return { point: { lat: hit[0][1], lon: hit[0][2], approx: false }, place: tail.replace(/\b[a-z]/g, c => c.toUpperCase()), rest: w.slice(0, -n).join(' ') };
  }
  return null;
}
