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
  var CODE_SHAPE = /^[A-Z]{2,3} \d{3}[A-Z]?$/;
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
          if (sep.length > 45 || /\band\b|;|\.|[()]/.test(sep)) flush(); else seps.push(sep);   /* a bracket is an aside, not a choice */
        }
        if (code && run.indexOf(code) === -1) run.push(code);
        prevEnd = m.index + m[0].length;
      }
      flush();
    });
    return groups;
  }

  /* the open requirements each route leaves ("one Colby computer science course"),
     read from the prose by slots.js: the database of which courses count where */
  var SLOTS = deriveSlots(PROGRAMS);

  /* named courses plus open slots; has(code) is 'done', 'going' or nothing */
  function progressFor(id, codes, has) {
    return progressWith(PROGRAM_COURSES[id] || [], SLOTS[id] || [], codes, has);
  }
  /* "AR 101W" on the list also satisfies a route that names "AR 101" */
  function base(c) { return c.replace(/^([A-Z]{2,3} \d{3})[A-Z]+$/, '$1'); }
  function isTaken(c) {
    if (taken[c]) return true;
    for (var k in taken) if (base(k) === c) return true;
    return false;
  }
  function progressOf(id) {
    return progressFor(id, Object.keys(taken), function (c) { return isTaken(c) ? 'done' : null; });
  }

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
  var tToggle = document.getElementById('taken-toggle');
  if (!tToggle) return;
  var tPanel = document.getElementById('taken-panel');
  var tFind = document.getElementById('course-find');
  var tResults = document.getElementById('course-results');
  var tTray = document.getElementById('taken-tray');
  var tCount = document.getElementById('taken-n');
  var tClear = document.getElementById('taken-clear');
  var tNote = document.getElementById('taken-note');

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

  function renderTray() {
    var codes = Object.keys(taken).sort();
    tTray.innerHTML = '';
    codes.forEach(function (c) { tTray.appendChild(chip(c, true)); });
    tCount.textContent = codes.length;
    tCount.dataset.any = codes.length ? 'yes' : 'no';
    tClear.hidden = !codes.length;
    if (!codes.length) {
      tNote.textContent = 'Nothing added yet. Your list stays on this device.';
    } else {
      var touched = 0;
      PROGRAMS.forEach(function (p) { if (progressOf(p.id).done) touched++; });
      tNote.textContent = codes.length + ' course' + (codes.length === 1 ? '' : 's') +
        ' \u00b7 they appear in ' + touched + ' of the ' + PROGRAMS.length + ' programs charted.';
    }
  }


  tToggle.addEventListener('click', function () {
    var open = tToggle.getAttribute('aria-expanded') === 'true';
    tToggle.setAttribute('aria-expanded', open ? 'false' : 'true');
    tPanel.hidden = open;
    if (!open) tFind.focus();
  });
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
  tTray.addEventListener('click', function (ev) {
    var b = ev.target.closest && ev.target.closest('.chip-course');
    if (b) removeCourse(b.dataset.code);
  });
  tClear.addEventListener('click', function () { CMG.clear(); });

  /* drag is the asked-for gesture; click and Enter above do the same job for touch
     and keyboard, which HTML5 drag-and-drop does not serve */
  document.addEventListener('dragstart', function (ev) {
    var b = ev.target.closest && ev.target.closest('.chip-course');
    if (!b) return;
    ev.dataTransfer.setData('text/plain', b.dataset.code);
    ev.dataTransfer.effectAllowed = 'copyMove';
    b.classList.add('is-dragging');
  });
  document.addEventListener('dragend', function (ev) {
    var b = ev.target.closest && ev.target.closest('.chip-course');
    if (b) b.classList.remove('is-dragging');
    tTray.classList.remove('is-target');
  });
  tTray.addEventListener('dragover', function (ev) {
    ev.preventDefault(); ev.dataTransfer.dropEffect = 'copy';
    tTray.classList.add('is-target');
  });
  tTray.addEventListener('dragleave', function (ev) {
    if (!tTray.contains(ev.relatedTarget)) tTray.classList.remove('is-target');
  });
  tTray.addEventListener('drop', function (ev) {
    ev.preventDefault();
    tTray.classList.remove('is-target');
    addCourse(ev.dataTransfer.getData('text/plain'));
  });
  tResults.addEventListener('dragover', function (ev) { ev.preventDefault(); });
  tResults.addEventListener('drop', function (ev) {   /* drag out of the tray to remove */
    ev.preventDefault();
    removeCourse(ev.dataTransfer.getData('text/plain'));
  });

  CMG.onChange(function () { renderTray(); renderResults(); });
  renderResults();
  renderTray();
})();
