/* ColbyMajorGuide: the shared layer every page loads after data.js.
 * Program lookup, the course codes pulled out of each route, the "courses I've
 * taken" list (and its tray, on the pages that carry one), and window.CMG, the
 * small surface plan.js, planner.js, seats.js, timetable.js and report.js read. */

import { deriveSlots, progressWith } from './slots.js';
import { areasFrom, tagsOf } from './areas.js';

(function () {
  'use strict';

  /* Object.create(null), not {}: a plain object inherits constructor, toString and
     friends, so byId['constructor'] was truthy and ?p=constructor walked straight
     past the "is this a real program" guard into a TypeError. */
  var byId = Object.create(null);
  PROGRAMS.forEach(function (p) { byId[p.id] = p; });

  /* ================= courses the student has already taken =================
   * The route prose is written for humans, so pulling real course numbers out of it
   * needs care: "at the 300 level" is not a course, "CS 15X" is a family rather than
   * one class, and "BI/ES 271" is one course cross-listed under two codes. */
  var SPAN_RE = /<span class="code">([^<]+)<\/span>/g;
  var CODE_SHAPE = /^[A-Z]{2,3} \d{2}[\dX][A-Z]?$/;   /* "CS 15X" is credit for any of CS 150-159 */
  function bare(html) {
    return html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ');
  }

  /* returns, per stage, the resolved code for each <span class="code"> in order,
     or null where that span is not a real course */
  function stageCodeMap(p) {
    if (p._codeMap) return p._codeMap;
    var map = [], last = '';
    p.path.forEach(function (stage) {
      var html = stage.what, row = [], m;
      SPAN_RE.lastIndex = 0;
      while ((m = SPAN_RE.exec(html)) !== null) {
        var raw = m[1].replace(/&nbsp;/g, ' ').trim();
        var before = bare(html.slice(Math.max(0, m.index - 50), m.index)).replace(/\s+$/, '');
        var after = bare(html.slice(m.index + m[0].length, m.index + m[0].length + 34));
        var codes = null;
        var slash = raw.match(/^([A-Z]{2,3})\/([A-Z]{2,3})\s+(\d{3}[A-Z]?)$/);
        var pre = raw.match(/^([A-Z]{2,3})\s+(\d{3}[A-Z]?)$/);
        if (/X/.test(raw)) codes = null;                        /* CS 15X is a family */
        else if (slash) { last = slash[1]; codes = [slash[1] + ' ' + slash[3], slash[2] + ' ' + slash[3]]; }
        else if (pre) { last = pre[1]; codes = [raw]; }
        else if (/^\d{3}[A-Z]?$/.test(raw)) {
          if (/00$/.test(raw)) codes = null;                    /* a bare "300" is a level */
          else if (last) codes = [last + ' ' + raw];
        }
        if (codes && /\b(numbered|above|level|at the|excluding|except|not)$/i.test(before)) codes = null;
        if (codes && /^\s*(or above|or higher|and above|-level|level\b)/i.test(after)) codes = null;
        if (codes) codes = codes.filter(function (c) { return CODE_SHAPE.test(c); });
        row.push(codes && codes.length ? codes : null);
      }
      map.push(row);
    });
    p._codeMap = map;
    return map;
  }

  var COURSE_OWNERS = Object.create(null);    /* code -> { id: true } */
  var PROGRAM_COURSES = Object.create(null);  /* program id -> [code] */
  PROGRAMS.forEach(function (p) {
    var seen = {};
    stageCodeMap(p).forEach(function (row) {
      row.forEach(function (codes) {
        if (!codes) return;
        codes.forEach(function (c) {
          seen[c] = true;
          (COURSE_OWNERS[c] || (COURSE_OWNERS[c] = Object.create(null)))[p.id] = true;
        });
      });
    });
    PROGRAM_COURSES[p.id] = Object.keys(seen);
  });
  var ALL_COURSES = Object.keys(COURSE_OWNERS).sort();

  var STORE = 'colbymajorguide.taken';
  var taken = Object.create(null);
  var listeners = [];            /* plan.js subscribes here */
  try {
    var saved = JSON.parse(localStorage.getItem(STORE) || '[]');
    if (Array.isArray(saved)) saved.forEach(function (c) { if (CODE_SHAPE.test(c)) taken[c] = true; });
  } catch (e) { /* private mode, or nothing stored */ }
  function persist() {
    try { localStorage.setItem(STORE, JSON.stringify(Object.keys(taken))); } catch (e) {}
  }
  function takenCount() { return Object.keys(taken).length; }

  /* Routes list choices as runs of codes joined by "or" ("CS 151, 152, 153 or 166",
     "MA 160 or 165"): one requirement, not four. A run breaks at "and", a full stop,
     or a long stretch of prose between two codes. */
  function altGroups(p) {
    var rows = stageCodeMap(p), groups = [];
    p.path.forEach(function (st, si) {
      var html = st.what, re = /<span class="code">[^<]+<\/span>/g, m, idx = 0, prevEnd = null;
      var run = [], seps = [], codes = rows[si] || [];
      function flush() {
        if (run.length > 1 && seps.some(function (x) { return /\bor\b/.test(x); })) groups.push(run.slice());
        run = []; seps = [];
      }
      while ((m = re.exec(html)) !== null) {
        var cs = codes[idx++], code = cs && cs[0];
        if (prevEnd !== null) {
          var sep = html.slice(prevEnd, m.index).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ');
          if (/\(\s*or\s*$/.test(sep)) {
            /* "MA 274 (or 165 ...)": the bracketed option pairs with the course just before it */
            var lastCode = run.pop();
            flush();
            run = lastCode ? [lastCode] : []; seps = ['or'];
          } else if (sep.length > 45 || /\band\b|;|\.|[()]/.test(sep)) flush(); else seps.push(sep);   /* a bracket is an aside, not a choice */
        }
        if (code && run.indexOf(code) === -1) run.push(code);
        prevEnd = m.index + m[0].length;
      }
      flush();
    });
    return groups;
  }

  /* What a program actually requires: each choice once, and nothing the route marks
     as optional ("Honours students run CS 483/484"). A course in a sentence about
     honours, options or recommendations is not counted against anyone. */
  var OPTIONAL = /honou?rs|optional|recommend|if you|students who|may also/i;
  var UNITS = Object.create(null);
  function requiredUnits(p) {
    if (UNITS[p.id]) return UNITS[p.id];
    var rows = stageCodeMap(p), opt = Object.create(null), groups = altGroups(p);
    p.path.forEach(function (st, si) {
      var html = st.what, re = /<span class="code">[^<]+<\/span>/g, m, idx = 0;
      while ((m = re.exec(html)) !== null) {
        var cs = rows[si] && rows[si][idx++];
        var from = html.lastIndexOf('.', m.index), to = html.indexOf('.', m.index + m[0].length);
        var sentence = html.slice(from + 1, to < 0 ? html.length : to);
        if (cs && OPTIONAL.test(sentence)) cs.forEach(function (c) { opt[c] = true; });
      }
    });
    var units = [], seen = Object.create(null);
    (PROGRAM_COURSES[p.id] || []).forEach(function (c) {
      if (opt[c] || seen[c]) return;
      var g = groups.find(function (gr) { return gr.indexOf(c) !== -1 && !gr.every(function (x) { return seen[x]; }); });
      if (g) {
        var keep = g.filter(function (x) { return !opt[x]; });
        keep.forEach(function (x) { seen[x] = true; });
        units.push(keep.length > 1 ? keep : keep[0]);
      } else { seen[c] = true; units.push(c); }
    });
    return (UNITS[p.id] = units);
  }

  /* the open requirements each route leaves ("one Colby computer science course"),
     read from the prose by slots.js: the database of which courses count where */
  var SLOTS = deriveSlots(PROGRAMS);

  /* named courses plus open slots; has(code) is 'done', 'going' or nothing */
  function progressFor(id, codes, has) {
    return progressWith(byId[id] ? requiredUnits(byId[id]) : [], SLOTS[id] || [], codes, has);
  }
  /* "AR 101W" on the list also satisfies a route that names "AR 101" */
  function base(c) { return c.replace(/^([A-Z]{2,3} \d{3})[A-Z]+$/, '$1'); }
  function isTaken(c) {
    if (taken[c]) return true;
    for (var k in taken) {
      if (base(k) === c) return true;
      if (/X/.test(k) && new RegExp('^' + k.replace(/X/g, '\\d') + '$').test(c)) return true;
    }
    return false;
  }
  function progressOf(id) {
    return progressFor(id, Object.keys(taken), function (c) { return isTaken(c) ? 'done' : null; });
  }

  var HISTORY_STORE = 'colbymajorguide.history', history = {};
  try { history = JSON.parse(localStorage.getItem(HISTORY_STORE) || '{}') || {}; } catch (e) {}

  /* AP placements and credit by exam: on the list, but they do not settle areas */
  var PLACED_STORE = 'colbymajorguide.placed', placed = Object.create(null);
  try { (JSON.parse(localStorage.getItem(PLACED_STORE) || '[]') || []).forEach(function (c) { placed[c] = true; }); } catch (e) {}
  function markPlaced(list) {
    list.forEach(function (c) { placed[c] = true; });
    try { localStorage.setItem(PLACED_STORE, JSON.stringify(Object.keys(placed))); } catch (e) {}
  }
  /* the all-College requirements the list settles on its own, and which course did it */
  function autoReqs() {
    return areasFrom(Object.keys(taken).filter(function (c) { return !placed[c]; }));
  }

  /* any real code, not only route-named ones: an unnamed course can still fill an open slot */
  function addCourse(c) { if (CODE_SHAPE.test(c) && !taken[c]) { taken[c] = true; afterChange(); } }
  function addMany(list) {
    var any = false;
    list.forEach(function (c) { if (CODE_SHAPE.test(c) && !taken[c]) { taken[c] = true; any = true; } });
    if (any) afterChange();
  }
  function removeCourse(c) { if (taken[c]) { delete taken[c]; afterChange(); } }
  function afterChange() {
    persist();
    listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  /* taken is reassigned on "clear all", so it is reached through accessors rather
     than handed out by reference. focus() is replaced by map.js on the home page;
     anywhere else it opens the program on the map. */
  window.CMG = {
    programs: PROGRAMS,
    byId: byId,
    exclGroups: typeof EXCL_GROUPS === 'object' ? EXCL_GROUPS : {},
    coursesOf: function (id) { return (PROGRAM_COURSES[id] || []).slice(); },
    programsWith: function (code) { return Object.keys(COURSE_OWNERS[code] || {}); },
    stageCodes: stageCodeMap,
    progressOf: progressOf,
    progressFor: progressFor,
    slotsOf: function (id) { return (SLOTS[id] || []).slice(); },
    altGroups: altGroups,
    requiredUnits: function (id) { return byId[id] ? requiredUnits(byId[id]).slice() : []; },
    /* which courses you took in which term, from a transcript: { termKey: [codes] } */
    history: function () { return JSON.parse(JSON.stringify(history)); },
    setHistory: function (h) {
      history = h || {};
      try { localStorage.setItem(HISTORY_STORE, JSON.stringify(history)); } catch (e) {}
      afterChange();
    },
    /* "CS 151, 152, 153 or 166": one way to write a choice everywhere */
    orList: function (codes) {
      var pre = codes[0].split(' ')[0];
      var parts = codes.map(function (c, i) { return i && c.split(' ')[0] === pre ? c.split(' ')[1] : c; });
      return parts.length < 2 ? parts[0] : parts.slice(0, -1).join(', ') + ' or ' + parts[parts.length - 1];
    },
    addMany: addMany,
    isTaken: isTaken,
    isPlaced: function (c) { return !!placed[c]; },
    markPlaced: markPlaced,
    autoReqs: autoReqs,
    tagsOf: tagsOf,
    taken: function () { return Object.keys(taken).sort(); },
    takenCount: takenCount,
    add: addCourse,
    remove: removeCourse,
    clear: function () { taken = Object.create(null); afterChange(); },
    focus: function (id) { if (byId[id]) location.href = './?p=' + encodeURIComponent(id); },
    onChange: function (fn) { if (typeof fn === 'function') listeners.push(fn); }
  };

  /* ---- tray UI, only on pages that carry it ---- */
  /* only the search that adds a course: the list itself lives in "Your courses" */
  var tFind = document.getElementById('course-find');
  var tResults = document.getElementById('course-results');
  if (!tFind || !tResults) return;

  function chip(code, inTray) {
    var owners = Object.keys(COURSE_OWNERS[code] || {}).length;
    var li = document.createElement('li');
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip-course';
    b.setAttribute('draggable', 'true');
    b.dataset.code = code;
    if (!inTray && taken[code]) b.dataset.in = 'yes';
    b.innerHTML = code + ' <small>' + owners + '</small>';
    b.title = inTray ? 'Remove ' + code
                     : code + ' is named in ' + owners + ' program' + (owners === 1 ? '' : 's');
    b.setAttribute('aria-label', b.title);
    li.appendChild(b);
    return li;
  }

  function renderResults() {
    var q = (tFind.value || '').trim().toUpperCase().replace(/\s+/g, ' ');
    tResults.innerHTML = '';
    if (!q) {
      var hint = document.createElement('li');
      hint.className = 'chips__empty';
      hint.textContent = ALL_COURSES.length + ' courses are named across the chart. Start typing a code.';
      tResults.appendChild(hint);
      return;
    }
    var hits = ALL_COURSES.filter(function (c) { return c.replace(/\s/g, '').indexOf(q.replace(/\s/g, '')) === 0; });
    if (!hits.length) hits = ALL_COURSES.filter(function (c) { return c.replace(/\s/g, '').indexOf(q.replace(/\s/g, '')) !== -1; });
    if (!hits.length) {
      var none = document.createElement('li');
      none.className = 'chips__empty';
      none.textContent = 'No course on the chart matches that. Only courses named in a route are listed.';
      tResults.appendChild(none);
      return;
    }
    hits.slice(0, 40).forEach(function (c) { tResults.appendChild(chip(c, false)); });
    if (hits.length > 40) {
      var more = document.createElement('li');
      more.className = 'chips__empty';
      more.textContent = '+' + (hits.length - 40) + ' more, keep typing';
      tResults.appendChild(more);
    }
  }

  var findTimer2 = null;
  tFind.addEventListener('input', function () {
    clearTimeout(findTimer2);
    findTimer2 = setTimeout(renderResults, 90);
  });
  tFind.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter') return;                 /* Enter adds the first hit */
    ev.preventDefault();
    var first = tResults.querySelector('.chip-course:not([data-in="yes"])');
    if (first) { addCourse(first.dataset.code); tFind.select(); }
  });
  tResults.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('.chip-course');
    if (b) addCourse(b.dataset.code);
  });
  CMG.onChange(renderResults);
  renderResults();
})();
