/* ColbyMajorGuide: read a Colby (Workday) unofficial transcript as text.
 * Pure: text in, courses and declared programs out. No DOM, so node can test it.
 *
 * A course line starts "CS 231 - Data Structures and Algorithms" and carries its
 * credits and grade, sometimes a line or two later when a long title wraps. Labs
 * and discussions ("CS 231 L", "GO 111AD") are sections of a course, not courses.
 * "CS 15X" is a family of courses, not one course, so it is reported but not matched. */

var COURSE = /^([A-Z]{2,3}) (\d{2}[\dX])([A-Z]{0,2})(?: ([A-Z]))? - (.*)$/;
var GRADE = /(?:^|\s)(\d{1,2}\.\d{2})\s+(A\+|A-|A|B\+|B-|B|C\+|C-|C|D\+|D-|D|F|PL|CR|IP|P|WF|W|NC|S|U|INC|I|AU)(?=\s|$)/;

/* placed out (AP) and credit by exam satisfy a route as well as a grade does */
var DONE = { 'A+': 1, A: 1, 'A-': 1, 'B+': 1, B: 1, 'B-': 1, 'C+': 1, C: 1, 'C-': 1,
             'D+': 1, D: 1, 'D-': 1, P: 1, S: 1, CR: 1, PL: 1 };
var RANK = { done: 3, inprogress: 2, none: 1 };

export function statusOf(grade) {
  if (DONE[grade]) return 'done';
  if (grade === 'IP') return 'inprogress';
  return 'none';                                   /* F, W, NC, incomplete, audit */
}

export function parseTranscript(text) {
  var lines = String(text || '').replace(/\r/g, '').split('\n')
    .map(function (l) { return l.replace(/\s+/g, ' ').trim(); })
    .filter(Boolean);

  /* "Program of Study: Computer Science Major" and the lines under it */
  var declared = [];
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(/Program of Study:?\s*(.*)$/i);
    if (!m) continue;
    var first = m[1];
    if (first) declared.push(first);
    for (var j = i + 1; j < lines.length && /\b(Major|Minor|Concentration)$/i.test(lines[j]); j++) declared.push(lines[j]);
    break;
  }
  declared = declared.map(function (s) {
    var k = s.match(/^(.*?)\s+(Major|Minor|Concentration)$/i);
    return k ? { name: k[1].trim(), kind: k[2].toLowerCase() } : { name: s.trim(), kind: 'major' };
  }).filter(function (d) { return d.name; });

  var byCode = Object.create(null), order = [], terms = [], term = '', credits = 0;
  for (i = 0; i < lines.length; i++) {
    /* "Period Start Date Sep 3, 2025 Fall 2025 Period End Date ..." opens a term */
    var t = lines[i].match(/\b(Fall|Spring|January|Summer) (\d{4})\b/);
    if (t && /Period|^(Fall|Spring|January|Summer) \d{4}$/.test(lines[i])) {
      term = t[1] + ' ' + t[2];
      if (terms.indexOf(term) === -1) terms.push(term);
    }
    var cum = lines[i].match(/Cumulative Credits Earned\s+(\d+(?:\.\d+)?)/);
    if (cum) credits = parseFloat(cum[1]);
    var c = lines[i].match(COURSE);
    if (!c) continue;
    var suffix = c[3], section = c[4];
    if (section || suffix.length === 2) continue;          /* "CS 231 L", "GO 111AD" */
    /* the grade is on this line, or on a wrapped line before the next course starts */
    var g = null;
    for (j = i; j < Math.min(lines.length, i + 3); j++) {
      if (j > i && COURSE.test(lines[j])) break;
      g = lines[j].match(GRADE);
      if (g) break;
    }
    if (!g) continue;                                       /* a header, not a course */
    var code = c[1] + ' ' + c[2] + suffix;
    var title = c[5].replace(GRADE, ' ').replace(/\s\d{1,2}\.\d{2}.*$/, '').trim();
    var entry = {
      code: code, base: c[1] + ' ' + c[2], title: title,
      credits: parseFloat(g[1]), grade: g[2], status: statusOf(g[2]), term: term,
      family: /X/.test(c[2])
    };
    var had = byCode[code];
    if (!had) { byCode[code] = entry; order.push(code); }
    else if (RANK[entry.status] > RANK[had.status]) byCode[code] = entry;   /* a retake that passed */
  }

  return { declared: declared, courses: order.map(function (k) { return byCode[k]; }),
           terms: terms, creditsEarned: credits };
}

/* What a transcript settles of the all-College requirements, and nothing it does not.
   Distribution areas and diversity are not printed on it, so they are left alone. */
var MODERN = ['CN', 'JA', 'FR', 'GM', 'IT', 'RU', 'SP'], CLASSICAL = ['LA', 'GK'];
export function standing(r) {
  var sems = r.terms.filter(function (t) { return /^(Fall|Spring)/.test(t); }).length;
  var done = r.courses.filter(function (c) { return c.status === 'done'; });
  var out = { reqs: {} };
  if (sems) out.year = ['fy', 'so', 'jr', 'sr'][Math.min(3, Math.floor((sems - 1) / 2))];
  /* a January term counts once something in it is finished */
  var jans = {};
  done.forEach(function (c) { if (/^January/.test(c.term)) jans[c.term] = true; });
  out.reqs.jan = Object.keys(jans).length;
  if (r.creditsEarned) out.reqs.cr = r.creditsEarned;
  /* Colby marks W1 courses with a W after the number ("AR 101W") */
  if (done.some(function (c) { return /\d[W]$/.test(c.code); })) out.reqs.W1 = true;
  /* three semesters of one language: done at 127 (modern) or 131 (classical) */
  if (done.some(function (c) {
    var pre = c.code.slice(0, 2), n = parseInt(c.code.slice(3), 10);
    return (MODERN.indexOf(pre) !== -1 && n >= 127) || (CLASSICAL.indexOf(pre) !== -1 && n >= 131);
  })) out.reqs.lang = true;
  return out;
}
