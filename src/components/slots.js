/* ColbyMajorGuide: open requirement slots, read from the route prose.
 * Pure (no DOM), so node can test it against the real data.
 *
 * Routes name some courses outright ("MA 253") and leave others open: "one Colby
 * computer science course", "three more mathematics courses numbered 200 or above",
 * "two 300-level biology electives from 320, 323, 345". Counting only the named
 * ones under-reports every student, so this turns the open phrases into slots:
 *   { label, n, prefixes: ['CS'], min: 200, max: 999, list: ['BI 320', ...], not: ['MA 484'] }
 * A phrase it cannot read with confidence is left out rather than guessed at. */

var NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };

function strip(html) {
  return String(html).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ');
}

/* department words -> course prefix. Written out rather than learned, because the
   data cannot tell it: statistics courses are SC though the Statistics route is mostly
   MA, Earth sciences is GE (EA is East Asian) and astronomy is AS. Every prefix here appears on a route in data.js. */
var DEPTS = {
  'computer science': 'CS', cs: 'CS', mathematics: 'MA', math: 'MA', maths: 'MA',
  statistics: 'SC', physics: 'PH', astronomy: 'AS', biology: 'BI', chemistry: 'CH',
  'earth sciences': 'GE', 'environmental studies': 'ES', economics: 'EC', psychology: 'PS',
  government: 'GO', sociology: 'SO', anthropology: 'AY', history: 'HI', english: 'EN',
  philosophy: 'PL', 'religious studies': 'RE', art: 'AR', music: 'MU', education: 'ED',
  spanish: 'SP', russian: 'RU', french: 'FR', italian: 'IT', german: 'GM', chinese: 'CN',
  japanese: 'JA', cinema: 'CI', 'cinema studies': 'CI', theater: 'TD', 'american studies': 'AM',
  'jewish studies': 'JS', latin: 'LT', greek: 'GK', classics: 'CL', sts: 'ST',
  'science, technology & society': 'ST'
};
/* interdisciplinary programs draw seminars from any department, but courses taught or
   cross-listed for them carry the program's own code: that code fills elective gaps */
var PROGRAM_CODE = { 'african american studies': 'AA', 'latin american studies': 'LA' };
export function prefixTable() { return DEPTS; }

/* a route of a single department: a bare "one further 300-level course" is its own */
function homePrefix(p) {
  var dept = strip(String(p.dept).replace(/&amp;/g, '&')).toLowerCase().replace(/\s+/g, ' ').trim();
  return DEPTS[dept] || null;
}

var SLOT = /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b(?: or more)?(?: more| further| additional)?((?: [\w&\/-]+){0,5}?) (courses?|electives?)\b([^.;]{0,90})/gi;

/* The level range a phrase asks for. "numbered 200 or above" and "300+" are open
   upward; "at the 300 level" means the 300s; "300 or 400 level" means 300 to 499.
   Only the words up to the first comma count: after it the prose usually adds a
   sub-rule ("four electives, at least two at the 300 level") that is not the slot's. */
function levelOf(text) {
  var scope = text.split(/,|;| then | plus /)[0];
  /* a level is a number the prose marks as one: "300-level", "numbered 150 or above",
     "228 and above", "the 300 or 400 level". A bare list of course numbers is not. */
  var re = /\b([1-4]\d\d)(?=\+|-level| level| or above| or higher| and above|-or-above| or [1-4]00 level| and [1-4]00 level)/g;
  var nums = [], m;
  while ((m = re.exec(scope)) !== null) nums.push(+m[1]);
  if (!nums.length) return { min: 0, max: 999 };
  var lo = Math.min.apply(null, nums), hi = Math.max.apply(null, nums);
  var open = /\+| or above| or higher| and above|-or-above/.test(scope);
  return { min: lo, max: open ? 999 : Math.floor(hi / 100) * 100 + 99 };
}

function slotsIn(text, table, home) {
  var out = [], m;
  SLOT.lastIndex = 0;
  while ((m = SLOT.exec(text)) !== null) {
    var tail = m[4];
    /* the tail is only read, not eaten: "One CS course, three maths courses" is two slots */
    SLOT.lastIndex = m.index + m[0].length - tail.length;
    var words = m[2].toLowerCase().replace(/\b[1-4]00(-level)?(-or-above)?\b/g, ' ')
      .replace(/\b(colby|upper|level|lower|related|elective)\b/g, ' ').trim().replace(/\s+/g, ' ');
    if (/^\s*(must|should|may|can|are|is)\b/i.test(tail)) continue;   /* a rule about courses, not more of them */
    if (/^\s*(each|in each|at each)\b/i.test(tail)) continue;          /* "one course each in four of": the count is elsewhere */
    if (/at most\s*$/i.test(text.slice(Math.max(0, m.index - 12), m.index))) continue;   /* a cap, not a requirement */
    if (/\b(among|of|outside|in) the\s*$/i.test(text.slice(Math.max(0, m.index - 14), m.index))) continue;   /* "among the ten courses" points back, adds nothing */
    var prefixes = [];
    /* "physics or astronomy", "maths/CS": each named department counts */
    words.split(/\s*(?:\/| or |, )\s*/).forEach(function (w) {
      w = w.trim();
      if (!w) return;
      prefixes.push(table[w] || null);
    });
    if (!words && home) prefixes.push(home);
    if (!prefixes.length || prefixes.indexOf(null) !== -1) continue;   /* a word it does not know */
    tail = tail.split(/\b(?:and|plus) (?:one|two|three|four|a|an)\b/i)[0];   /* the next requirement starts there */
    var foreign = (tail.match(/\b[A-Z]{2}(?= \d{3})/g) || []).filter(function (x) { return prefixes.indexOf(x) === -1; });
    if (foreign.length) continue;   /* a menu across departments ("from AM 493, AY 231"): core.js reads those */
    var lv = levelOf(m[2] + ' ' + tail);
    var slot = { label: m[0].trim(), n: NUM[m[1].toLowerCase()], prefixes: prefixes, min: lv.min, max: lv.max };
    /* "from 320, 323, 345" or "from CH 261 or 263" pins the slot to a list */
    var bareTail = tail.replace(/\b[A-Z]{2} (?=\d{3})/g, '');
    var from = bareTail.match(/^\s*(?:\([^)]*\)\s*)?from ((?:\d{3}[A-Z]?(?:\/\d{3})?(?:,|, or| or| and|, and)?\s*)+)/);
    if (from) {
      slot.list = [];
      from[1].match(/\d{3}[A-Z]?/g).forEach(function (num) { slot.list.push(prefixes[0] + ' ' + num); });
    }
    var not = bareTail.match(/excluding ((?:\d{3}[A-Z]?(?:,| and| or)?\s*)+)/);
    if (not) slot.not = not[1].match(/\d{3}/g).map(function (num) { return prefixes[0] + ' ' + num; });
    out.push(slot);
  }
  return out;
}

/* "A 400-level senior seminar", "one economics senior seminar", "at least two 300-level
   research seminars": a seminar the route asks for without naming its number. Becomes a
   slot like any other, flagged seminar. A senior seminar with no level is 400-level. A
   seminar the sentence names right after ("seminar (EN 493)") is already a course, and
   "a single course may count for ... a seminar" is a rule, not a requirement. */
var SEM = /\b(a|an|one|two|three|the)\b((?: (?:single|advanced|elective|research|senior|capstone|[1-4]00-level|[1-4]00- or [1-4]00-level|[\w-]+(?= senior| seminar| research| capstone)))*) (seminars?)\b([^.;]{0,60})/gi;
function seminarsIn(text, table, home) {
  var out = [], m;
  SEM.lastIndex = 0;
  while ((m = SEM.exec(text)) !== null) {
    var words = m[2].toLowerCase(), tail = m[4];
    if (/\bsingle\b/.test(words) || /^\s*(at once|requirement)/i.test(tail)) continue;
    if (/^[^.]{0,30}\b[A-Z]{2} \d{3}/.test(tail)) continue;           /* named right after */
    if (/\b[A-Z]{2} \d{3}[A-Z]?,?\s*$/.test(text.slice(0, m.index))) continue;   /* "EN 493, the senior seminar" */
    if (/count for[^.]*$/i.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
    var prefixes = [];
    Object.keys(table).forEach(function (w) {
      if (new RegExp('\\b' + w + '\\b').test(words) && prefixes.indexOf(table[w]) === -1) prefixes.push(table[w]);
    });
    if (!prefixes.length && home) prefixes.push(home);
    var lv = levelOf(m[2] + ' ' + tail);
    var span = /([1-4])00- or ([1-4])00-level/.exec(words);              /* "300- or 400-level" */
    if (span) lv = { min: +span[1] * 100, max: +span[2] * 100 + 99 };
    if (!lv.min && /senior/.test(words)) lv = { min: 400, max: 999 };
    var n = NUM[m[1].toLowerCase()] || 1;
    out.push({ label: m[0].replace(tail, '').trim(), n: n, prefixes: prefixes, min: lv.min, max: lv.max, seminar: true });
  }
  return out;
}

export function deriveSlots(programs) {
  var all = Object.create(null);
  programs.forEach(function (p) {
    var list = [], home = homePrefix(p);
    p.path.forEach(function (s) {
      var text = strip(s.what);
      list = list.concat(slotsIn(text, DEPTS, home), seminarsIn(text, DEPTS, home));
    });
    /* routes restate a requirement across years ("begin the four upper courses" ...
       "finish the four courses numbered 228 and above"): same count and department is
       one requirement, and the narrower wording is the precise one */
    var kept = [];
    list.forEach(function (sl) {
      var twin = kept.find(function (k) { return k.n === sl.n && k.prefixes.join() === sl.prefixes.join() && !k.list && !sl.list && !k.seminar === !sl.seminar; });
      if (!twin) kept.push(sl);
      else if (sl.max - sl.min < twin.max - twin.min) kept[kept.indexOf(twin)] = sl;
    });
    all[p.id] = kept;
  });
  return all;
}

/* The route prose often leaves electives uncounted ("plus the remaining electives"),
   so a program that states an exact "10 courses" but whose named courses and slots
   add up to fewer gets the shortfall as electives in its own department.
   shortcut: any level of that department counts; give a route its own slot if it limits levels. */
export function electiveSlot(p, counted) {
  var m = /^(\d+) courses\b/.exec(strip(p.size || '')), prefixes = electivePrefixes(p);
  if (!m || !prefixes || +m[1] <= counted) return null;
  var n = +m[1] - counted;
  return { label: n + ' more ' + strip(p.dept).toLowerCase() + ' elective' + (n === 1 ? '' : 's'), n: n, prefixes: prefixes, min: 0, max: 999, elective: true };
}

/* The department's own prefix; else the one prefix every course on the route shares
   ("French & Italian" routes name only FR or only IT); else each department of a joint
   one ("Computer Science, Mathematics & Statistics"). Null when none is certain. */
function electivePrefixes(p) {
  var home = homePrefix(p) || PROGRAM_CODE[strip(p.dept).toLowerCase().trim()];
  if (home) return [home];
  var seen = {};
  p.path.forEach(function (s) { (strip(s.what).match(/\b[A-Z]{2}(?= \d{3})/g) || []).forEach(function (x) { seen[x] = true; }); });
  var own = Object.keys(seen);
  if (own.length === 1) return own;
  var parts = strip(String(p.dept).replace(/&amp;/g, "&")).toLowerCase().split(/\s*(?:,|&| and )\s*/).filter(Boolean);
  var mapped = parts.map(function (w) { return DEPTS[w.trim()]; });
  return mapped.length > 1 && mapped.every(Boolean) ? mapped : null;
}

export function fits(slot, code) {
  var m = code.match(/^([A-Z]{2,3}) (\d{3})/);
  if (!m) return false;
  if (slot.list) return slot.list.indexOf(m[1] + ' ' + m[2]) !== -1;
  if (slot.not && slot.not.indexOf(m[1] + ' ' + m[2]) !== -1) return false;
  /* a seminar the route ties to no department takes one from any */
  return (!slot.prefixes.length || slot.prefixes.indexOf(m[1]) !== -1) && +m[2] >= slot.min && +m[2] <= slot.max;
}

/* Count one program: named courses first, then the open slots, tightest slot
   first, each course used once. has(code) says 'done', 'going' or falsy. */
export function progressWith(named, slots, codes, has) {
  var used = Object.create(null), done = 0, going = 0, fills = [];
  /* a named entry is a course, or a choice of courses (["CS 151", "CS 152"]):
     either way one requirement, met by the best of its options */
  named.forEach(function (c) {
    var opts = Array.isArray(c) ? c : [c], best = null, by = null;
    opts.forEach(function (o) {
      var st = used[o] ? null : has(o);              /* one course meets one requirement */
      if (st === 'done' && best !== 'done') { best = 'done'; by = o; }
      else if (st === 'going' && !best) { best = 'going'; by = o; }
    });
    if (by) used[by] = true;
    if (best === 'done') done++; else if (best === 'going') going++;
  });
  var ordered = slots.slice().sort(function (a, b) { return (a.list ? 0 : 1) - (b.list ? 0 : 1) || (a.max - a.min) - (b.max - b.min); });
  /* done courses fill before in-progress ones, so a slot reports what is finished */
  ['done', 'going'].forEach(function (want) {
    ordered.forEach(function (slot) {
      codes.forEach(function (c) {
        if (slot._got >= slot.n || used[c] || has(c) !== want || !fits(slot, c)) return;
        slot._got = (slot._got || 0) + 1;
        used[c] = true;
        if (want === 'done') done++; else going++;
        fills.push({ code: c, slot: slot.label, status: want });
      });
    });
  });
  ordered.forEach(function (s) { delete s._got; });
  var total = named.length + slots.reduce(function (t, s) { return t + s.n; }, 0);
  return { done: done, going: going, total: total, fills: fills };
}
