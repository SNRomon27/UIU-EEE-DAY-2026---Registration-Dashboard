# Security & privacy: how registration data reaches the dashboard

**Goal:** visitors see registration *statistics* — total, per trimester, per competition — and nothing else.
The Google Sheets stay private, and no participant's name, ID, phone number or e-mail ever leaves Google.

## Why the website must not read the sheet directly

Every way of reading a Google Sheet *from the browser* needs the sheet to be publicly readable:

| Method | What it requires | What a visitor can do |
|---|---|---|
| *File → Share → Publish to web* (CSV/HTML) | sheet published to the internet | download every row of the published tab, or the whole file |
| `…/gviz/tq` query URL | "Anyone with the link can view" | query any tab and any range, not just the counts |
| Sheets API with an API key | "Anyone with the link can view" | the key and spreadsheet ID are in the page source; open the sheet directly |

Even if the page only *displays* counts, the browser has downloaded the rows: they are visible in DevTools → Network,
and the spreadsheet ID/URL in the page source opens the full sheet. Hidden columns or tabs are not protection — viewers can unhide or copy them.

**Risks of a public registration sheet:** exposure of students' personal data; phishing/scams aimed at participants
("pay your registration fee here"); links that get forwarded, cached or indexed and can't be recalled; and, if edit access
leaks, tampering or deletion of registrations.

## The architecture used here

```
Google Sheets (private)            Google Apps Script web app                 Public website
shared with nobody new  ──read──▶  runs as the sheet owner      ──JSON──▶     (GitHub Pages etc.)
names, IDs, phones                 only reads, never writes       counts      polls every 30 s
                                   counts rows, discards them     only        never sees a row
```

1. **The sheets stay private.** Only the Google account that owns the script needs Viewer access.
2. **Apps Script reads them server-side** (`apps-script/Code.gs`), counts rows, and throws the rows away. The code has no call that
   could write to a sheet, send email or reach another website (`npm test` checks this).
3. **An allowlist builds the response.** `toPublicPayload()` rebuilds the output field by field from whole numbers —
   `total`, 12 trimester counts, 7 competition counts, a timestamp. Even a future code change cannot add a text field
   to it; a unit test feeds it deliberately leaky input to prove this.
4. **The website only knows the script's `/exec` URL.** It never sees a spreadsheet ID, a key or a row. The script's source
   code and the IDs inside it are not visible to visitors.
5. **Failures say nothing.** Errors are logged for the owner; the public gets `{"ok":false,"error":"unavailable"}`.
6. **The endpoint takes no input.** `doGet` ignores all query parameters, so there is nothing to inject or enumerate.
7. **A 20-second server cache** means a burst of visitors triggers one sheet read, limiting quota use.

### Why Apps Script rather than another option

| Option | Verdict |
|---|---|
| **Google Apps Script web app** ✅ | Runs as you, so there are no keys or service-account files to leak; free; hosted by Google; browsers can call it directly. Ideal for this scale. |
| Your own backend (Cloud Run, Cloudflare Worker, Vercel…) + service account | Equally secure if done well, but adds a key to protect and a server to maintain. Worth it only if you outgrow Apps Script's quotas. |
| Scheduled job (e.g. GitHub Actions) writing a static `stats.json` | No public endpoint at all, but updates lag (≥ 5 min, irregular) and the service-account key lives in CI secrets. |
| A separate "public stats" sheet (`IMPORTRANGE` + `COUNTIF`) published to the web | Works, but one wrong click publishes the wrong sheet, and published data refreshes slowly. Weakest option. |
| Publishing / link-sharing the registration sheet | ❌ Exposes everyone's personal data. |

## What is and isn't public

| Public | Private |
|---|---|
| The website files (HTML/CSS/JS, poster) | The Google Sheets and every row in them |
| The aggregate counts the script returns | The script source and spreadsheet IDs (keep them in the Apps Script editor, not in the repo) |
| The script's `/exec` URL (it can only return counts) | The Google account that owns the script |

## Security checklist for organisers

**The registration sheets / forms**
- [ ] Share → General access is **Restricted** (not "Anyone with the link").
- [ ] File → Share → **Publish to web** is *not* active. If it ever was: open it and click **Stop publishing**.
- [ ] Only organisers who need the data have access; prefer **Viewer** over Editor.
- [ ] In each Google Form: Settings → Responses → **View results summary is OFF** (otherwise respondents can see other people's answers).

**The Apps Script**
- [ ] Created as a **standalone** project at script.google.com, *not* via Extensions → Apps Script inside a sheet.
      (A script bound to a sheet can be edited by every editor of that sheet — and whoever can edit the script can change what it publishes.)
- [ ] The script project is shared with **no one** (or only the person who maintains it).
- [ ] The manifest limits it to the one spreadsheet permission: no email, Drive or other access.
- [ ] Deployed with **Execute as: Me** and **Who has access: Anyone**; you opened the `/exec` URL and saw only numbers.
- [ ] Real spreadsheet IDs live only in the Apps Script editor — the repository copy keeps `PASTE_SPREADSHEET_ID_HERE`.

**Ongoing**
- [ ] After editing the script, publish a **new deployment version** (the URL keeps serving the old code until you do).
- [ ] If the dashboard is retired, delete or archive the deployment (Deploy → Manage deployments).

## Residual risks (accepted)

- **Anyone can call the `/exec` URL.** It returns only the same counts the dashboard shows, so there is nothing extra to gain.
  Hammering it could use up Apps Script quotas and make the dashboard show *Reconnecting* for a while; the cache softens this.
- **Small counts are visible** (e.g. "1 student from the 12th trimester"). Counts alone don't identify anyone,
  but if that ever matters, the script can be changed to round or hide counts below a threshold.
