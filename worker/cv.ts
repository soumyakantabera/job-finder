// CVs: converted to text by Cloudflare's own converter (Workers AI toMarkdown, free for PDF and Word), stored in D1.
const SLOT = /^(general|data|finance|accounting)-(it|en)$/, MAX = 5_000_000;
export class BadCv extends Error { constructor(public code: string, public detail = '') { super(code); } }

export async function toText(ai: Ai, name: string, file: ArrayBuffer): Promise<string> {
  if (!file.byteLength || file.byteLength > MAX) throw new BadCv('CV_SIZE');
  if (/\.(md|txt)$/i.test(name)) return new TextDecoder().decode(file);
  if (!/\.(pdf|docx|odt)$/i.test(name)) throw new BadCv('CV_TYPE');
  const end = name.toLowerCase().split('.').pop()!, type = { pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', odt: 'application/vnd.oasis.opendocument.text' }[end];
  let r: { format: string; data?: string; error?: string };
  try { r = (await ai.toMarkdown({ name: `cv.${end}`, blob: new Blob([file], { type }) })) as unknown as typeof r; } catch (e) { throw new BadCv('CV_BUSY', String((e as Error)?.message ?? e)); }
  if (r.format === 'error' || !r.data) throw new BadCv('CV_READ', r.error);
  return r.data;
}
export const list = async (db: D1Database) => (await db.prepare('SELECT slot, name, added, size, md, file IS NOT NULL file FROM cvs').all()).results;
export const file = (db: D1Database, slot: string) => db.prepare('SELECT name, file FROM cvs WHERE slot=?').bind(slot).first();
export async function save(db: D1Database, b: { slot?: unknown; name?: unknown; size?: unknown; md?: unknown; file?: unknown } | null) {
  if (typeof b?.slot !== 'string' || !SLOT.test(b.slot) || typeof b.name !== 'string' || typeof b.md !== 'string' || b.md.length > 200_000) throw new BadCv('CV_READ');
  await db.prepare('INSERT INTO cvs (slot,name,added,size,md,file) VALUES (?1,?2,?3,?4,?5,?6) ON CONFLICT(slot) DO UPDATE SET name=?2, added=?3, size=?4, md=?5, file=?6')
    .bind(b.slot, b.name.slice(0, 200), new Date().toISOString(), Number(b.size) || 0, b.md, typeof b.file === 'string' && b.file.length < 1_750_000 ? b.file : null).run();
}
export const remove = (db: D1Database, slot: string) => db.prepare('DELETE FROM cvs WHERE slot=?').bind(slot).run();
