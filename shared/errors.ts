// What an error code means, in plain words. Cloudflare codes: developers.cloudflare.com/workers/observability/errors
export type Problem = { code: string; title: string; reason: string; fix: string };

const SERVER: Record<string, [string, string, string]> = {
  '1102': ['Computing limit reached', 'One call needed more computing time than the free Cloudflare plan allows. Your data is safe.', 'The site already tried 4 times. Wait a few minutes, then reload the page. If it stays, tell Claude.'],
  '1027': ['Daily request limit reached', 'The free Cloudflare plan allows 100,000 requests a day.', 'It works again after midnight UTC (1:00 in Italy in winter, 2:00 in summer).'],
  '1101': ['The site’s code crashed', 'Something unexpected happened while the server handled this action.', 'Try once more. If it comes back, send a screenshot to Claude.'],
  '1105': ['Cloudflare is busy', 'Cloudflare could not run the site for a moment.', 'Wait a minute, then reload the page.'],
  DB_LIMIT: ['Database limit reached', 'The free plan limits how much the database can read and write in a day.', 'It works again after midnight UTC (1:00 in Italy in winter, 2:00 in summer).'],
  DB: ['Database problem', 'The server could not read or save your data just now.', 'Wait a minute and try again. Nothing already saved is lost.'],
  '400': ['Request not understood', 'The page sent something the server did not expect, often after an update.', 'Press Ctrl + F5 to load the newest version.'],
  '401': ['Wrong passcode', 'The passcode does not match the one saved in Cloudflare.', 'Type it again, or set a new APP_PASSCODE in Cloudflare.'],
  '403': ['Access refused', 'Cloudflare blocked this request.', 'Turn off a VPN if you use one, then reload the page.'],
  '404': ['Not found', 'The page is older or newer than the server, usually right after an update.', 'Press Ctrl + F5 to load the newest version.'],
  '429': ['Too many requests', 'Too many actions in a short time.', 'Wait a minute, then continue.'],
  '500': ['Server error', 'The server failed while handling this action.', 'Try once more. If it comes back, send a screenshot to Claude.'],
  '503': ['Server not available', 'The server is over its limit or restarting after an update.', 'The site already tried 4 times. Wait a minute, then reload the page.'],
  NO_PASSCODE: ['No passcode set', 'The site is locked until a passcode is saved in Cloudflare.', 'In Cloudflare, add the secret APP_PASSCODE to this Worker.'],
  CV_TYPE: ['File type not supported', 'The site reads PDF, Word (.docx), OpenDocument, .md and .txt files.', 'Save your CV as PDF or .docx and upload it again.'],
  CV_SIZE: ['File too big or empty', 'A CV can be up to 5 MB.', 'Save a smaller PDF and upload it again.'],
  CV_BUSY: ['The converter did not answer', 'Cloudflare’s file converter had a problem with this file or was busy.', 'Try again in a minute. If it stays, save the CV as .docx and upload that.'],
  CV_READ: ['No text found in the file', 'The file may be a scan or a picture, so there are no letters to read.', 'Export your CV from Word or Google Docs as PDF and upload that.'],
  OFFLINE: ['No connection', 'Your browser could not reach the site.', 'Check your internet connection, then reload the page.'],
};
/** From an HTTP status and the text of the answer, which holds Cloudflare's own code ("error code: 1102"). */
export function explain(status: number, body = '', code = ''): Problem {
  const inner = code || body.match(/error(?: code)?:?\s*(1\d{3})\b/i)?.[1] || '', key = SERVER[inner] ? inner : SERVER[String(status)] ? String(status) : status >= 500 ? '503' : '400';
  const [title, reason, fix] = SERVER[key];
  return { code: [status || '', inner].filter(Boolean).join(' / ') || key, title, reason, fix };
}

const AGENCY: Record<string, string> = {
  '403': 'it blocked the site from reading', '404': 'its list moved to another address, so the site needs an update', '429': 'it asked for a pause because of too many requests',
  '500': 'its website has an internal error', '502': 'its website is down', '503': 'its website is down or under maintenance', '504': 'its website was too slow', TIMEOUT: 'it did not answer within 25 seconds', NETWORK: 'its website could not be reached',
  EMPTY: 'its list had no matching ads, so the website may have changed', LIMIT: 'the daily limit of the free key is used up', KEY: 'it refused the key', FORMAT: 'its answer could not be read, so the website may have changed',
};
export const agencyReason = (code: string) => AGENCY[code] ?? (/^5/.test(code) ? 'its website has a problem' : 'it refused the request');
/** Agency errors are stored as "CODE", for example "503". */
export function agencyError(e: unknown): string {
  const m = (e as Error)?.message ?? '', n = (e as Error)?.name ?? '';
  return /^[A-Z]+$|^\d{3}$/.test(m) ? m : n === 'TimeoutError' || n === 'AbortError' ? 'TIMEOUT' : 'NETWORK';
}
