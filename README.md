# ColbyMajorGuide

**<https://colbymajorguide.com>**

Every Colby College program charted as one network: 101 programs, 397 requirement links,
86 of them crossing a division boundary, plus the all-College requirements every student
owes whichever major they pick.

**This is an unofficial student project.** It is not affiliated with, endorsed by, or
produced by Colby College, and it is not an authoritative source for degree requirements.
The Colby wordmark and Colby Blue are the College's trademarks, used here to identify the
subject of the guide, not to suggest the College made or approved it. The page carries an
"Unofficial" tag in the header and a full notice in the colophon. **Keep both.** The compass
mark in the colophon and the tab icon is an original drawing made for this page, not a College mark.

If this ever goes anywhere public-facing beyond a personal site, it is worth a note to
Colby Communications about the wordmark.

## What's here

```
src/
  pages/        index.html (hero, the map, footer), plan.html, programs.html, requirements.html
  components/   core.js (shared data layer, window.CMG), map.js (three.js galaxy map),
                plan.js, planner.js, report.js, seats.js, programs.js, flow.js
  styles/       site.css (every page), tokens.css (design tokens, exported)
  data.js       every program: division, kind, department, four-year route, exclusion rules, links
public/         copied as-is: fonts/, colby-wordmark.png, og.jpg, CNAME, seats.data.js, seats.sample.js
```

| File | What it is |
| --- | --- |
| `src/components/map.js` | Deterministic layout, then a three.js scene: each division a small galaxy, each program a star. Names are real buttons pinned over the canvas. |
| `src/components/transcript.js` | Upload a Workday unofficial transcript (PDF or pasted text): declared programs, progress, closest programs. Read in the browser, never sent. Parser in `transcript-parse.js`, tested by `npm test`. |
| `src/components/slots.js` | The requirement database: turns route prose ("one Colby computer science course", "two 300-level biology electives from ...") into slots any matching course can fill. Tested against the real data by `npm test`. |
| `src/components/core.js` | Course codes per route, the "courses I've taken" list and tray, and `window.CMG` for the other scripts. |
| `verify.mjs` | Data integrity check. `npm run verify`, exits non-zero on any problem. |
| `build-seats.mjs`, `build-colby.mjs` | Write `public/seats.data.js` from a seat feed. See `SEATS.md`. |
| `public/fonts/` | Archivo and Azeret Mono, self-hosted. See `public/fonts/README.md` before touching them. |
| `public/CNAME` | The custom domain. |

## Running it

```bash
npm install
npm run dev       # local server with reload
npm run build     # verify.mjs, then a static build into dist/
```

`.github/workflows/deploy.yml` builds and publishes `dist/` to GitHub Pages on every push
to `main`. Pages must be set to **Settings → Pages → Source: GitHub Actions**.

## Checking the data

```bash
node verify.mjs
```

Confirms every link resolves to a real program, every required field is present, clusters
match their division, minors point at a parent that exists in the same division (or declare
`parent: null` if they are genuinely standalone), nothing is orphaned, and the
`<span class="code">` markup around course numbers is intact. **Run it after any edit to
`src/data.js`**. The whole worth of this chart is that its numbers are real.

## Sharing a program

The URL carries the selection: `?p=englit` opens straight to English. Selecting a program
updates the address bar, so any route can be sent to someone.

## "Courses I've taken"

The tray above the chart lets a student search the 375 course codes named across all the
routes and drag the ones they have finished into their list (clicking or pressing Enter does
the same, since HTML5 drag-and-drop does not work on touch or by keyboard). The list is kept
in `localStorage` on that device only, nothing is sent anywhere.

Programs then show progress: an arc on the node, a count in the index, a tick beside each
finished course in the route. The wording is deliberately **"courses named on this route"**
rather than "requirements": the routes name specific courses but also say things like "four
electives at the 200 level", which no code list can capture.

## Running it locally

Because the page loads `data.js` and `map.js` as separate scripts, some browsers block
them over `file://`. Serve the folder instead:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

## Putting it on the internet

It's a static site, so anything that serves files will host it. Three options, easiest first.

### Netlify Drop: fastest, no account setup

1. Go to <https://app.netlify.com/drop>
2. Drag the whole `ColbyMajorGuide` folder onto the page.
3. It's live in about ten seconds at a random subdomain. Rename it under
   Site configuration → Change site name.

### GitHub Pages: free, versioned, good if you'll keep editing

```bash
git init
git add .
git commit -m "Chart every Colby program and the all-College requirements"
git branch -M main
git remote add origin https://github.com/<your-username>/colby-major-guide.git
git push -u origin main
```

Then in the repo: **Settings → Pages → Source: Deploy from a branch → `main` / `/ (root)` → Save.**
Live at `https://<your-username>.github.io/colby-major-guide/` within a minute or two.

### Cloudflare Pages or Vercel: if you want a custom domain later

Connect the GitHub repo, leave the build command empty, set the output directory to `/`.
Both give you free HTTPS and a one-click custom domain.

### A custom domain

Buy one (Namecheap, Cloudflare Registrar, Porkbun), then point it at your host:

- **GitHub Pages**: add a `CNAME` file containing your domain, then set an `ALIAS`/`CNAME`
  DNS record to `<your-username>.github.io`.
- **Netlify / Cloudflare / Vercel**: add the domain in the dashboard and follow its DNS
  instructions.

## Where the data came from

The Colby College course catalogue, department and program requirements, read 27 August 2026,
plus `academic-program/academic-requirements` for the all-College rules. Course numbers,
credit counts and exclusion rules are quoted from those pages. Grouping requirements into
four-year stages is this chart's reading of them, not the registrar's.

Requirements change between catalogue years and several programs are mid-transition by class
year. Confirm anything you're about to register for against
[the catalogue](https://www.colby.edu/academics/course-catalogue/department-and-program-requirements/)
and your advisor.

## Editing it

- **Add or change a program**: edit the `PROGRAMS` array in `data.js`. Every entry needs
  `id`, `name`, `short`, `div`, `cluster`, `kind`, `dept`, `size`, `blurb`, `path`, `rules`,
  `links`. Minors also take a `parent`.
- **Links are evidence, not vibes.** Only connect two programs when they share a required
  course, form a joint degree, or one is a named substitution for the other.
- **Layout is deterministic**, with no `Math.random` anywhere, so the chart looks identical on
  every load. Change `CLUSTERS` in `data.js` to move a group; the relaxation does the rest.
- **Colours** live in `:root` in `index.html` (and mirrored in `tokens.css`). Colby Blue
  doubles as the selection signal, so the three division hues are deliberately kept off its
  hue angle.
- **The masthead flow** is a fragment shader in `flow.js`, deliberately confined to the
  title band. The chart below is hairlines and 101 labels and needs a still, light ground.
  A scrim over the canvas keeps white text at 8.8:1 whatever the field is doing. It renders
  a single frame under `prefers-reduced-motion`, caps at 30fps, drops to 0 when scrolled
  past or the tab is hidden, and renders at 55% of a DPR-capped buffer.
