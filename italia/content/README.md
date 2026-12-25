# Giro Vagabondo: how to edit windowdude.com/italia/

Everything on the Italy pages comes from this folder. Change a file, commit it to
`main`, and the site rebuilds and goes live in about 2 minutes. If something is
wrong (bad JSON, a missing photo), the GitHub Actions run fails or lists a ⚠️
warning in its summary, and the live site stays as it was.

> ⚠️ This repo is **public**. Never put a host's name, address, phone or email in
> these files. Hosting offers only arrive by email (and in the private server file).

You can always just ask Claude Code, for example *"Italia: add a journal post from
Matera with these 3 photos"* or *"mark Gargano as visited"*.

## Files

| File | What it controls |
|---|---|
| `settings.json` | Title, tagline, intro, **phase**, trip dates, hero and tile photos, what to show |
| `itinerary.json` | The route: every stop, its dates, status and map points |
| `posts/*.md` | Journal entries (one file each; optional `.it.md` Italian version) |
| `pages/chi-sono.md` | The About page (`chi-sono.it.md` = Italian) |
| `photos/` | Original photos. The build resizes them and strips GPS/location data |

## Trip phase (settings.json)

```json
"phase": "planning"
```
- `planning`: countdown to departure
- `traveling`: "Day X of 42" progress bar and the approximate current area (from the stop whose dates include today; set `"currentRegion": false` under `show` to hide it)
- `completed`: final statistics

## Itinerary stops (itinerary.json)

```json
{
  "id": "matera",                       // short, unique, used in links (#matera)
  "title": { "en": "Matera", "it": "Matera" },
  "region": "Basilicata",
  "area": "south",                      // north | centre | south | islands
  "arrive": "2028-10-23",
  "depart": "2028-10-23",
  "status": "planned",                  // planned | confirmed | visited | skipped
  "published": true,                    // false = hidden from the website
  "points": [[40.6664, 16.6043]],       // [lat, lng]; first = map pin, more = route shape
  "description": { "en": "…", "it": "…" },   // links allowed: [Pasta site](https://example.com)
  "explore": { "en": ["…"], "it": ["…"] },
  "photo": "matera-sassi.jpg",          // a file in photos/, or ""
  "photoAlt": { "en": "The Sassi at dusk", "it": "I Sassi al tramonto" },
  "suggestions": [                      // approved visitor suggestions (shown publicly)
    { "name": "Trattoria da Nino", "note": { "en": "Best peperoni cruschi", "it": "…" }, "by": "Maria",
      "link": "https://maps.app.goo.gl/…" }   // optional: makes the name a Maps link
  ]
}
```
- **Who I'll see** (shown on the stop as "Who I'll see", and as a "Friends here" tag on home-page cards).
  Add once something is agreed. Keep it **anonymous**: no names, streets or businesses that identify a home.
  ```json
  "meetups": [
    { "type": "stay",   "note": { "en": "an old friend from Rome", "it": "un vecchio amico di Roma" } },
    { "type": "dinner", "note": { "en": "a local family", "it": "una famiglia del posto" } },
    { "type": "ride",   "note": { "en": "two riders from the area", "it": "due motociclisti della zona" } }
  ]
  ```
  type: `stay` (Staying with) · `dinner` · `coffee` · `tour` (Showing me around) · `ride` · `meet`
  Tip: set the stop's `status` to `confirmed` when its plans are settled.
- **Google Maps links.** In `description` and `explore` text, wrap a place name to link it:
  `[Comacchio](map)` opens Google Maps for "Comacchio, Italy";
  `[Bari vecchia](map:Bari+Vecchia)` searches for different words (use `+` for spaces).
  Each stop also gets a "Google Maps" button, searching its `mapQuery` (or its English title if none):
  `"mapQuery": "Pergine Valsugana"`. Suggestions without a `link` get a Maps link on their name
  automatically; add `"map": "Perugia"` when the name isn't a place (e.g. a festival).
  These are free links: no API key, no map-load charges.
- **Reorder** stops by moving the whole `{ … }` block; numbers follow the order.
- Keep points **approximate** (town level). Never a host's house.
- To get coordinates: long-press a spot in Google Maps; the numbers it shows are `lat, lng`.
- Only add `"by"` to a suggestion if the person ticked "you may show my first name".

## Journal posts (posts/)

File name: `YYYY-MM-DD-short-name.md`, which becomes `/italia/diario/short-name/`.

```markdown
---
title: Into the Dolomites
date: 2028-10-07
category: road
location: Passo Sella
stop: pergine-dolomiti
cover: sella-pass.jpg
cover_alt: The bike at the top of Passo Sella
photos: sella-1.jpg, sella-2.jpg, lunch.jpg
tags: dolomites, passes
status: published
---

Text in Markdown. **Bold**, *italic*, [links](https://…), and photos inline:

![Polenta at the rifugio](lunch.jpg "Lunch at 2,200 m")
```

- `category`: planning | motorcycle | logistics | people | road | food | places | reflections
- `status: draft` keeps it off the site.
- **Quick update from the road:** leave out `title`. It becomes "Location, date" and shows as a short note. The minimum is just `date`, `location` and a few lines of text.
- **Italian version:** same file name ending in `.it.md`, with just `title:` in its header and the Italian text. If it's missing, Italian readers see the English with a short note.

## Photos (photos/)

- JPEG, PNG or WebP. Any size: the build makes 1600px and 800px versions.
- Location (GPS) data is removed automatically.
- iPhone `.HEIC` files are skipped with a warning. Uploading through Safari normally converts them to JPEG; otherwise set Settings → Camera → Formats → Most Compatible.
- To replace a photo, use a **new file name** (browsers cache images for 30 days).

## Form submissions

Host offers, suggestions, follow sign-ups and unsubscribes are emailed to the
address in the GitHub Actions **variable** `GIRO_NOTIFY_TO` (kept out of this public
repo; if it's missing, nothing is emailed but submissions are still saved) from
**giro@yoinkadventures.com** (subject starts with **[Giro]**;
Reply-To is the person who submitted). It sends as yoinkadventures.com because that
domain's email settings authorize the InMotion server; windowdude.com's only allow
Microsoft 365, so mail sent as windowdude.com from InMotion was dropped. A backup
of every submission is also saved **outside the website folder** on InMotion:
cPanel → File Manager → your home folder → `giro-private/` (`host.jsonl`, `suggest.jsonl`,
`follow.jsonl`, `unsubscribe.jsonl`), one submission per line. Nothing is ever
published automatically. The public privacy page is `/italia/privacy/` (text in
`scripts/italia/build.mjs` → PRIVACY). Promises it makes: delete everything by the end
of 2029, and when someone asks to be removed or deleted (subject **UNSUBSCRIBE** or
**DELETE ALL DATA**), remove them from your list and the `giro-private/` files, then reply to confirm. To show a suggestion, add it to that stop's `suggestions`.

Spam limits and the sending address are at the top of `public/italia/api/submit.php`.
To change where notifications go, edit the `GIRO_NOTIFY_TO` variable on GitHub and re-run the deploy.

## Map

The route map uses **Google Maps** when a key is set, otherwise a backup Leaflet map
with OpenStreetMap's own tiles (no key; the attribution in its corner is required). If Google fails or rejects the key, the page shows a notice and
switches to the free map automatically.

The key is **not** in this repo. It comes from GitHub at build time:
- **Secret** `GOOGLE_MAPS_KEY`: GitHub → Settings → Secrets and variables → Actions → *Secrets* → New repository secret
- **Variable** `GOOGLE_MAPS_MAP_ID`: same page → *Variables* tab → New repository variable

After adding or changing either, re-run the deploy: Actions → Deploy to InMotion → Run workflow.

Google Cloud setup (console.cloud.google.com, one-time):
1. Create a project (e.g. "Giro Vagabondo") and link a billing account.
2. APIs & Services → Library → enable **Maps JavaScript API**.
3. Credentials → Create credentials → API key. Edit it:
   - Application restrictions → **Websites**: `https://windowdude.com/*`
   - API restrictions → Restrict key → **Maps JavaScript API** only
4. Google Maps Platform → **Map Management** → Create Map ID → type **JavaScript**, **Vector**. Copy the ID.
   (Optional: Map Styles lets you restyle colors; attach the style to this Map ID.)
5. Recommended: Maps JavaScript API → **Quotas** → "Map loads per day" = 300, so usage
   stays inside the free 10,000 loads a month.
