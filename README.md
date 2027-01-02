# JobFinder by Soumyakanta Bera

Junior finance, accounting and data ads within 50 km of Milan, Bergamo, Torino, Verona and Bologna, from Adecco, Randstad, Manpower, Synergie, Gi Group, LHH, Umana, AxL, Michael Page and Hays, plus Jooble and Adzuna. Indeed opens as ready-made searches.

One Cloudflare Worker serves the React site, refreshes once a day and keeps every ad in a D1 database. After each refresh the ads are written to Cloudflare KV, and the page reads them from there.

## Put it online

You need Node 22 or newer and a Cloudflare account.

```sh
npm install
npx wrangler login
npm run deploy                            # prints your site address
npx wrangler secret put APP_PASSCODE      # choose a long passcode, it protects your list
```

Open the address, enter the passcode and press **Refresh**. The first refresh opens over 1,000 ads, so leave the page open for about half an hour. If you close it, the timer finishes the work in a few hours. Later refreshes only open ads that are new.

### Jooble and Adzuna

Both are free but need your own key. Without a key the source is simply off.

1. Jooble: ask for a key at https://it.jooble.org/api/about. It must be the Italian site, because each key works for one country.
2. Adzuna: register at https://developer.adzuna.com and copy the app ID and app key.

```sh
npx wrangler secret put JOOBLE_KEY
npx wrangler secret put ADZUNA_APP_ID
npx wrangler secret put ADZUNA_APP_KEY
```

They are read once a day, also when you press Refresh more often: 90 of Jooble's 100 daily requests, and about 900 of Adzuna's 1,000 monthly ones.

The database `job-finder` already exists in your account.

## How it works

- **Daily refresh:** starts at the first timer call after 6:00 Italian time. Work is done in small steps to stay inside Cloudflare's limits.
- **Home:** new ads first, then ads closing within 3 days, the best matches, and the rest by role. Save, Applied, Skip or closing takes an ad off Home.
- **Every two weeks:** the job lists empty on a Monday at 6:00 (first on 18 January 2027). Backups run Monday to Sunday, two weeks each, after a short first one from 1 to 3 January 2027. All ads stay under Refreshes, by the date they were found. Change `CLEAR_DAYS` in `shared/keywords.ts`.
- **Backups:** Refreshes has one JSON file for each two-week period, with every ad, its full text and its Saved, Applied or Skipped status. Downloading deletes nothing.
- **Text processing:** `shared/text.ts` reads each ad for experience, languages and tools, and hides repeats. Raise `VERSION` after changing a rule and stored ads are processed again.
- **Internships:** have their own label, are left out of "Best for you", and can be hidden.
- **New:** found by a refresh in the last 24 hours. After the very first refresh, the label goes by the posting date.
- **Applying:** Apply opens the ad, downloads the CV that fits and then asks if you applied. Status, notes and the CV you sent are kept in the table `apps`. After 10 days without an answer the job shows under Follow up.
- **Review one by one:** left arrow skips, right arrow saves, Enter applies, down arrow goes on, Z goes back. On a phone, swipe left or right.
- **Repeats:** the same job of one employer in several towns is one row. Staffing agencies are left out, because they use one title for many different jobs.
- **Closed ads:** hidden everywhere, except jobs you applied to. An ad counts as closed when its closing date has passed, or when its own page says so after it left the agency's list. Nothing is deleted: the backups and Refreshes keep every ad.
- **Applied jobs:** an ad has one mark, so pressing Applied takes it out of Saved. After 30 days it moves to Archive, grouped by month, with its full text. Change `ARCHIVE_DAYS` in `shared/keywords.ts`.
- **For your CV:** "Copy ad for CV" copies one ad. "Download these ads with full text" saves the ads you are looking at as a JSON file.
- **Fetching:** only pages that each site's robots.txt allows, one request at a time per site, with a pause when a site asks for one. Check the agencies' terms before you share the site with others.

AI: after each refresh Workers AI (clef-flash, free up to 10,000 neurons a day) reads every new ad and answers three questions: kind of work, open to beginners, fluent Italian asked. When it is at least 50% sure, its category replaces the keyword one. See `worker/ai.ts`.

CVs: under Profile you upload up to 8 CVs (general, data, finance, accounting, each in Italian and English). Cloudflare's free converter turns PDF and Word files into text, which stays in your D1 database. `shared/topics.ts` finds the same topics in ads and CVs in both languages, and `shared/cv.ts` picks the CV to send. Ads with little text are judged by their title.

## Change things

- Keywords, cities and radius: `shared/keywords.ts`
- Hour of the daily refresh: `DAILY_HOUR` in `worker/steps.ts`
- Checks: `npm test`
- On your computer: copy `.dev.vars.example` to `.dev.vars`, then `npm run dev`

## Limits

- Hays ads show title and town only, because Hays loads the rest in the browser.
- Jooble and Adzuna give only the start of each ad. Their copies of ads from the six agencies above are left out, and ads they stop showing count as closed after 14 days.
- "2+ years", "Strong Italian" and "Junior" are read from the ad's text by simple rules. Check the ad itself before you apply.
- It runs on Cloudflare's free plan. Visits read ready-made pages from KV (`worker/cache.ts`), not the database. The Refreshes page shows how much of the free daily database limit is used.

Town coordinates: opendatasicilia/comuni-italiani and MatteoHenryChinaski/Comuni-Italiani-2018.
