/* ColbyMajorGuide: the shared layer every page loads after data.js.
 * Program lookup, the course codes pulled out of each route, the "courses I've
 * taken" list (and its tray, on the pages that carry one), and window.CMG, the
 * small surface plan.js, planner.js and report.js read. */

import { deriveSlots, progressWith, electiveSlot } from './slots.js';
import { areasFrom, tagsOf } from './areas.js';
import { TITLES, JAN } from '../courses.js';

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
          } else if (sep.length > 45 || /\band\b|\bplus\b|;|\.|[()]/.test(sep)) flush(); else seps.push(sep);   /* a bracket is an aside, not a choice */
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
  var OPTIONAL = /honou?rs|optional|recommend|if you|students who|may also|may count|can be one|can count|not counted/i;
  var UNITS = Object.create(null);
  /* "two from 120C, 219, 223", "One of CS 341, 343, 346": the courses after are a
     menu, met by any N of them, so they are one choice of N, not N+ requirements */
  var CHOICE = /\b(one|two|three|four|five|six)\b(?![^;.:]*\b(?:credits?|hours?|semesters?)\b)[^;.:]{0,60}?\b(?:from|of)\b[^;.]*$/i;
  var CHOICES = Object.create(null);    /* program id -> [{ n, list }] */
  var NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
  /* the last "N ... from" before a code owns it: "one biology course from 225, 276,
     and one course from PS 352F" is two menus, not one */
  function nearestMenu(lead) {
    var re = /\b(one|two|three|four|five|six)\b/gi, m, best = null;
    while ((m = re.exec(lead)) !== null) {
      var r = CHOICE.exec(lead.slice(m.index));
      if (r && r.index === 0) best = { n: NUMW[m[1].toLowerCase()], at: m.index };
    }
    return best;
  }
  function requiredUnits(p) {
    if (UNITS[p.id]) return UNITS[p.id];
    var rows = stageCodeMap(p), opt = Object.create(null), groups = altGroups(p), choices = {}, menu = {}, outside = {};
    p.path.forEach(function (st, si) {
      var html = st.what, re = /<span class="code">[^<]+<\/span>/g, m, idx = 0;
      while ((m = re.exec(html)) !== null) {
        var cs = rows[si] && rows[si][idx++];
        var from = html.lastIndexOf('.', m.index), to = html.indexOf('.', m.index + m[0].length);
        var sentence = html.slice(from + 1, to < 0 ? html.length : to);
        if (cs && OPTIONAL.test(sentence)) cs.forEach(function (c) { opt[c] = true; });
        /* the clause this code sits in, and the words before its first code */
        var cFrom = Math.max(html.lastIndexOf(';', m.index), html.lastIndexOf('.', m.index));
        /* the clause up to this code: "CH 341 and 342, two courses from 261/263" puts
           261 and 263 in a menu, and leaves 341 and 342 required */
        var lead = html.slice(cFrom + 1, m.index).replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, ' ');
        var ch = cs && nearestMenu(lead);
        if (ch && /\bplus\b/i.test(lead.slice(ch.at))) ch = null;   /* "two from A, B, plus C": C is its own */
        if (ch) {
          var key = si + ':' + cFrom + ':' + ch.at, c0 = choices[key] || (choices[key] = { n: ch.n, list: [] });
          cs.forEach(function (c) { menu[c] = true; if (c0.list.indexOf(c) === -1) c0.list.push(c); });
        } else if (cs) cs.forEach(function (c) { outside[c] = true; });
      }
    });
    CHOICES[p.id] = Object.keys(choices).map(function (k) { return choices[k]; });
    Object.keys(menu).forEach(function (c) { if (!outside[c]) opt[c] = true; });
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
  PROGRAMS.forEach(function (p) {
    var sl = SLOTS[p.id] || (SLOTS[p.id] = []);
    requiredUnits(p);
    /* a menu becomes a slot, unless slots.js already read the same menu */
    CHOICES[p.id].forEach(function (c) {
      var bases = c.list.map(base);
      if (sl.some(function (s) { return s.list && s.list.some(function (x) { return bases.indexOf(x) !== -1; }); })) return;
      sl.push({ label: c.n + ' from ' + c.list.join(', '), n: Math.min(c.n, bases.length), prefixes: [], min: 0, max: 999, list: bases });
    });
    var gap = electiveSlot(p, requiredUnits(p).length + sl.reduce(function (t, s) { return t + s.n; }, 0));
    if (gap) sl.push(gap);
  });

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
  /* a course your transcript records is your record: only "start over" clears it */
  function fromTranscript(c) { return Object.keys(history).some(function (k) { return history[k].indexOf(c) >= 0; }); }
  function removeCourse(c) { if (taken[c] && !fromTranscript(c)) { delete taken[c]; afterChange(); } }
  function afterChange() {
    persist();
    listeners.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  /* The program card: the map's overlay and the index's open row both show it. */
  var KIND_WORD = { major: 'Major', conc: 'Concentration', joint: 'Joint major', minor: 'Minor' };
  var DIV_WORD = { sci: 'Natural sciences', soc: 'Social sciences', hum: 'Humanities' };
  function titleOf(c) { return Object.prototype.hasOwnProperty.call(TITLES, c) ? TITLES[c] : undefined; }
  var JAN_SET = Object.create(null);
  JAN.forEach(function (c) { JAN_SET[c] = true; });
  /* Hover text for course codes: ' data-title="CS 231: Data Structures..."', plus any
     note lines after it, or '' when there is nothing to say. Pass a code or a list. */
  function tipAttr(codes, notes) {
    var lines = [].concat(codes || []).filter(titleOf).map(function (c) { return c + ': ' + titleOf(c); })
      .concat((notes || []).filter(Boolean));
    return lines.length ? ' data-title="' + lines.join('\n').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;') + '"' : '';
  }
  function cardHtml(p) {
    var jumps = (p.links || []).filter(function (t) { return byId[t]; });

    var h = '<article class="pgm">';
    h += '<p class="pgm__tag" data-div="' + p.div + '">' + DIV_WORD[p.div] + ' &middot; ' + KIND_WORD[p.kind] + '</p>';
    h += '<h2 id="readout-h">' + p.name + '</h2>';
    h += '<p class="pgm__dept">' + p.dept + '<br>' + p.size + '</p>';
    h += '<p class="pgm__note">' + p.blurb + '</p>';

    var pr = progressOf(p.id);
    if (pr.done) {
      h += '<p class="pgm__progress">You have finished ' + pr.done + ' of the ' + pr.total +
           ' courses named on this route.</p>';
    }

    h += '<h3>The route</h3><ol class="route">';
    var cmap = stageCodeMap(p);
    p.path.forEach(function (s, si) {
      var row = cmap[si] || [], k = 0;
      var what = s.what.replace(/<span class="code">([^<]+)<\/span>/g, function (full, inner) {
        var codes = row[k++] || [];
        var done = codes.some(function (c) { return isTaken(c); });
        /* hover a bare number and see what course it is */
        var tipped = tipAttr(codes);
        return '<span class="code"' + (done ? ' data-done="yes"' : '') +
          (tipped ? ' tabindex="0"' + tipped : '') + '>' + inner + '</span>';
      });
      h += '<li><span class="route__year">' + s.when + '</span><span class="route__what">' + what + '</span></li>';
    });
    h += '</ol>';

    if (p.rules && p.rules.length) {
      h += '<h3>What can lock you out</h3><ul class="gates">';
      p.rules.forEach(function (r) { h += '<li>' + r + '</li>'; });
      h += '</ul>';
    }
    if (jumps.length) {
      h += '<h3>Shares requirements with ' + jumps.length + '</h3><div class="jump">';
      jumps.forEach(function (t) {
        h += '<button type="button" data-goto="' + t + '">' + byId[t].short + '</button>';
      });
      h += '</div>';
    }
    h += '<p class="pgm__more"><a href="plan.html">Plan your years around it &rarr;</a></p>';
    h += '</article>';

    return h;
  }

  /* Course-name tip for the numbers on a program card. One fixed element in <body>,
     because the map's card scrolls inside itself and would clip anything inside it.
     pointerover also fires on a tap, so phones get it too. */
  var tip = document.createElement('div');
  tip.className = 'code-tip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  function showTip(el) {
    tip.textContent = '';
    el.dataset.title.split('\n').forEach(function (line) {
      var row = document.createElement('p');
      var m = /^([A-Z]{2,3} \d{3}[A-Z]*): (.*)$/.exec(line);
      if (m) {
        var b = document.createElement('b');
        b.textContent = m[1];
        row.appendChild(b);
        row.appendChild(document.createTextNode(m[2]));
      } else {
        row.className = 'code-tip__note';     /* "already done", "click to remove" */
        row.textContent = line;
      }
      tip.appendChild(row);
    });
    tip.hidden = false;
    tipAt = el;
    placeTip();
  }
  var tipAt = null;      /* the code the tip belongs to */
  function placeTip() {
    if (!tipAt || !tipAt.isConnected) { hideTip(); return; }
    var r = tipAt.getBoundingClientRect(), t = tip.getBoundingClientRect();
    var x = Math.max(8, Math.min(r.left + r.width / 2 - t.width / 2, innerWidth - t.width - 8));
    var y = r.top - t.height - 8;
    tip.style.left = x + 'px';
    tip.style.top = (y < 8 ? r.bottom + 8 : y) + 'px';
  }
  function hideTip() { tip.hidden = true; tipAt = null; }
  function tipTarget(ev) { return ev.target.closest && ev.target.closest('[data-title]'); }
  document.addEventListener('pointerover', function (ev) { var el = tipTarget(ev); if (el) showTip(el); });
  document.addEventListener('pointerout', function (ev) { if (tipTarget(ev)) hideTip(); });
  document.addEventListener('focusin', function (ev) { var el = tipTarget(ev); if (el) showTip(el); });
  document.addEventListener('focusout', hideTip);
  /* capture: any scroller, the card's included. The tip follows its code. */
  addEventListener('scroll', function () { if (tipAt) placeTip(); }, true);
  addEventListener('keydown', function (ev) { if (ev.key === 'Escape') hideTip(); });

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
    /* "CS 231" -> "Data Structures and Algorithms", or undefined if the catalogue has none */
    titleOf: titleOf,
    tipAttr: tipAttr,
    /* the catalogue lists it as running in JanPlan */
    janOk: function (c) { return !!JAN_SET[c] || !!JAN_SET[String(c).replace(/[A-Z]+$/, '')]; },
    cardHtml: cardHtml,
    hideTip: hideTip,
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
