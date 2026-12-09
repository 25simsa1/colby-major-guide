<div align="center">

# ColbyMajorGuide

### Every path through Colby College, on one interactive map.

**[colbymajorguide.com](https://colbymajorguide.com)**

[![CI](https://github.com/25simsa1/colby-major-guide/actions/workflows/ci.yml/badge.svg)](https://github.com/25simsa1/colby-major-guide/actions/workflows/ci.yml)
[![Deploy](https://github.com/25simsa1/colby-major-guide/actions/workflows/deploy.yml/badge.svg)](https://github.com/25simsa1/colby-major-guide/actions/workflows/deploy.yml)
![No backend](https://img.shields.io/badge/backend-none-002169)
![Privacy](https://img.shields.io/badge/transcripts-never%20leave%20the%20browser-2e7d32)

<img src="public/og.jpg" alt="The Colby program chart: 101 programs in three coloured territories, linked by shared requirements" width="820">

</div>

---

## The problem

Colby's course catalogue lists 101 majors, minors and concentrations **alphabetically**, one page each. That hides the questions students actually ask:

- *Which majors share a gateway course, so one first-year class opens three doors?*
- *Which majors lock each other out?* (You can only hold one computing major, for example.)
- *I've already taken six classes. How close am I to each program?*

Answering those meant cross-reading dozens of department pages by hand.

## What ColbyMajorGuide does

| Feature | What it does |
|---|---|
| **The map** | All 101 programs as one network: three tinted divisions, a dot per program sized by how connected it is, and **397 requirement links** between programs that share a required course. 86 of those cross a division boundary. Pan, pinch-zoom, search, and open any program's four-year route. |
| **Transcript upload** | Drop in your Workday unofficial transcript (PDF). It's parsed **entirely in your browser**: the site finds the programs you've declared, how far along you are in each, and which other programs you're closest to. |
| **Requirement engine** | Turns catalogue prose like *"two 300-level biology electives from 320, 323, 345"* into slots that any matching course can fill, and ticks off the all-College requirements (Arts, Humanities, Quantitative, Writing…) using designations for **1,194 courses**. |
| **Four-year planner** | Drag the courses you still need into terms, see what's left, and share the plan as a link. Nothing is stored on a server. |
| **Privacy by construction** | There's no backend. Every page ships a Content Security Policy with `connect-src 'none'`, so the browser *cannot* send your data anywhere, even by accident. A privacy page explains exactly what's saved on your device and deletes it in one click. |
| **Works on phones** | Responsive down to 375px, with a bottom-sheet program card, touch pan and zoom, and automated checks that no page scrolls sideways. |

## Engineering highlights

**Zero-backend architecture.** The whole product is static files on GitHub Pages. There are no accounts, no database and no API, which means no server to secure and no student data to leak. State lives in `localStorage` and in shareable URLs.

**Client-side PDF parsing.** `pdf.js` is lazy-loaded only when someone picks a file, then the text layer is rebuilt into rows by baseline and read by a tested parser (`transcript-parse.js`). It handles AP credit, retakes, withdrawals, in-progress courses and lab sections.

**Natural-language requirement slots.** `slots.js` reads free-text route descriptions and turns them into structured, testable slots (`{ n: 2, prefixes: ['BI'], min: 300, list: [...] }`). A phrase it can't read with confidence is left out rather than guessed at, so it never overstates a student's progress.

**Deterministic graph layout.** There's no `Math.random` anywhere: a seeded golden-angle placement plus force relaxation puts every program in the same spot on every load, and label placement scores candidate positions to avoid collisions. On wide screens the plate stretches to the window's shape so the chart fills it. Everything is drawn as SVG, so it stays crisp at any zoom.

**A live WebGL hero.** A fragment-shader flow field runs behind the title and the map. It's capped at 30fps, pauses when off-screen or in a background tab, renders a single still frame under `prefers-reduced-motion`, and falls back to a CSS gradient without WebGL.

**Accessible by default.** Every program dot is a focusable button (Tab, Enter, arrow keys to pan, +/− to zoom, Escape to close). The search is an ARIA combobox, `forced-colors` mode is supported, and text contrast was measured against WCAG 2.1.

**Data you can trust.** `verify.mjs` checks the catalogue data on every build: every link resolves, minors point at a real parent in the same division, nothing is orphaned. The build fails if the data doesn't add up.

## Tested on every pull request

```
CI  ─►  unit tests  ─►  data verify + build  ─►  browser smoke tests  ─►  merge  ─►  deploy to Pages
```

- **Unit tests** (`node --test`): the transcript parser, the requirement-slot engine and all-College area matching, run against the real catalogue data.
- **End-to-end tests** (Playwright): run against the *production* build with its real security policy, on a desktop **and** a phone screen. They cover every page loading with no console errors and no sideways scroll, the map drawing and search, a transcript being read and saved, and the privacy wipe. Any console error fails the run.
- **Continuous deployment**: every merge to `main` builds and publishes to GitHub Pages automatically.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| UI | Vanilla JavaScript, HTML, CSS | No framework needed for four pages; the whole site loads fast |
| Chart | Hand-built SVG + a custom layout | Crisp at any zoom; every program is a real, focusable element |
| Visuals | WebGL fragment shader | A living background for the cost of one full-screen quad |
| PDF | `pdfjs-dist` (lazy-loaded) | Reads transcripts without a server |
| Build | Vite | Multi-page static build with hashed assets |
| Tests | `node:test`, Playwright | Fast unit tests, plus real-browser checks on desktop and phone |
| Hosting | GitHub Pages + GitHub Actions | Free, versioned, deploys on merge |

## Run it locally

```bash
npm install
npm run dev          # local dev server with live reload
npm test             # unit tests
npm run build        # verify the data, then build to dist/
npm run test:e2e     # browser smoke tests (needs a build first)
```

## Project layout

```
src/
  pages/          index.html (hero + map), plan.html, programs.html, requirements.html, privacy.html, resources.html (Registrar forms; PDFs in public/forms/)
  components/
    map.js          deterministic layout and the interactive SVG chart
    transcript*.js  in-browser transcript reading and its parser
    slots.js        catalogue prose → requirement slots
    areas.js        courses → all-College requirements
    plan.js         "Your plan": declared programs and progress
    planner.js      the four-year grid
    flow.js         the WebGL flow-field background
    core.js         shared data layer (window.CMG)
    footer.html     the footer every page shares (inserted at build time)
  data.js         all 100 programs: division, route, exclusion rules, links
  courses.js      every course: title, designations, JanPlan (generated by build-courses.mjs)
  styles/         site.css, tokens.css (design tokens)
test/             unit tests
e2e/              Playwright smoke tests
verify.mjs        data integrity check, run on every build
build-courses.mjs refreshes src/courses.js from the online catalogue
public/forms/     the Registrar's PDF forms linked from resources.html
```

## Where the data comes from

The Colby College course catalogue's department and program requirements, read 27 August 2026, with the programs whose course counts were wrong re-checked against it on 9 December 2026; course titles and designations from the online course catalogue, refreshed by `node build-courses.mjs`; plus the College's academic requirements. Course numbers, credit counts and exclusion rules are quoted from those pages. Grouping requirements into four-year stages is this guide's reading of them, not the registrar's. Always confirm against [the catalogue](https://www.colby.edu/academics/course-catalogue/department-and-program-requirements/) and your advisor before registering.

<details>
<summary><b>Editing the data</b></summary>

- **Add or change a program** in the `PROGRAMS` array in `src/data.js`. Each entry needs `id`, `name`, `short`, `div`, `cluster`, `kind`, `dept`, `size`, `blurb`, `path`, `rules` and `links`; minors also take a `parent`.
- **Links are evidence.** Only connect two programs when they share a required course, form a joint degree, or one is a named substitute for the other.
- **Run `npm run verify` after any data edit.** The whole worth of the chart is that its numbers are real.

</details>

## Keeping the data up to date

Colby publishes a new catalogue each year, and courses, titles and requirements change. Do these steps at least once a year (after the new catalogue is posted, usually late summer), and whenever someone reports an error through the feedback form. Open a pull request for the changes: CI runs every check below, and merging to `main` deploys the site.

### 1. Courses: titles and designations (automatic)

```sh
node build-courses.mjs
```

This reads [the online course catalogue](https://www.colby.edu/academics/course-catalogue/) and rewrites `src/courses.js`: every course's title (shown on hover) and the area designations (A, H, L, N, Q, S) that "Your plan" uses for the all-College requirements. It also updates the "read on" date in the footer. It prints how many courses were added, renamed and kept.

- The online catalogue does not print diversity (U, I), writing (W1–W3) or lab (Lb, OptLb) designations, or which courses run in JanPlan. Those carry over unchanged from the last catalogue that printed them (2024–25). If Colby publishes them again, add them to `build-courses.mjs`.
- If it fails with "the catalogue page changed shape", Colby has redesigned the page and the script needs updating.
- Never edit `src/courses.js` by hand: the next run overwrites it.

### 2. Program requirements (by hand)

Each program's requirements live in its entry in `src/data.js`. Compare each one with its department's page in [Department and Program Requirements](https://www.colby.edu/academics/course-catalogue/department-and-program-requirements/), and update `path` (the year-by-year route), `rules` and `size`. Then update the requirements date in `src/components/footer.html` and in "Where the data comes from" above.

**"Your plan" counts courses by reading the route's wording**, so the way a route is written decides the count. Follow these patterns:

| To say | Write | Counts as |
|---|---|---|
| A required course | `<span class="code">EC 133</span>` | 1 |
| A choice between courses | `<span class="code">CS 251</span> or <span class="code">252</span>`, or `<span class="code">MA 160</span> (or <span class="code">165</span>)` | 1 |
| Pick N from a list | `Two courses from <span class="code">232</span>, <span class="code">233</span>, …` or `One of …` | N |
| Open electives | `Three more economics courses numbered 200 or above` (a department name, or `STS`, `CS`, `Greek or Latin`) | 3 |
| Electives at a level | `one more CS course at the 300 or 400 level`, `at the 300 level or above` | 1 |
| A seminar | `a 400-level senior seminar` | 1 |
| Something not counted | put it in its own sentence with `honours`, `recommended`, `optional`, `may also`, `students who`, `can count` or `not counted` | 0 |

Watch out for:

- **Those optional words make every course in the same sentence optional.** "PH 141 (or 143 Honors Physics)" once dropped all of first-year physics. Keep required courses out of sentences that mention honours or options.
- **"and", "plus", ";" and "." end a choice.** "TD 171, TD 281 or 285" reads as one choice of three; write "TD 171; TD 281 or 285".
- **Course codes need their prefix the first time in a sentence**, then bare numbers inherit it. Check the prefix against the catalogue: Earth sciences is GE, astronomy AS, Latin LT, Latin American studies LA.
- **`size`** should read "N courses" with the catalogue's total. If the named courses and slots add up to fewer, the gap is counted as electives in the program's own department (`electiveSlot` in `src/components/slots.js`). An e2e test fails if a program's count does not match its "N courses" size, which tells you which route to reword.

**Retiring a program** (as with the economics minor, last available to the Class of 2027): delete its entry from `src/data.js`, run `npm run verify`, and update the program count in the pages' `og:description` meta tags and in the lede of `programs.html` (the home page counter updates itself).

### 3. Registrar forms

The Resources page links copies of the Registrar's PDF forms in `public/forms/`. When the [Forms for Students](https://www.colby.edu/people/offices-directory/registrar/resources/forms-for-students/) page posts a new version, replace the PDF and update its file name and revision date in `src/pages/resources.html`.

### 4. Check, then ship

```sh
npm test && npm run build && npm run test:e2e
```

Then open a pull request. CI runs the same checks; merging to `main` deploys the site.

## Team

Built by Colby students:

- **Simon** ([@25simsa1](https://github.com/25simsa1))
- **Alexander Duan** ([@aduan48](https://github.com/aduan48))

## Disclaimer

**This is an unofficial student project.** It is not affiliated with, endorsed by, or produced by Colby College, and it is not an authoritative source for degree requirements. The Colby wordmark and Colby Blue are the College's trademarks, used here to identify the subject of the guide, not to suggest the College made or approved it. The site carries an "Unofficial" tag in the header and a full notice in the footer; **keep both**. The compass mark is an original drawing made for this project, not a College mark.
