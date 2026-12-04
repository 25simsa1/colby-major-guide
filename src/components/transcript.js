/* ColbyMajorGuide: upload a transcript (plan.html).
 * Reads a PDF or pasted text entirely in this browser: nothing is sent anywhere,
 * and nothing is saved until the student presses a button. Then it says which
 * programs the transcript declares, how far along each is, which other programs
 * are closest, and offers to put the courses into "Courses you've taken". */

import { parseTranscript } from './transcript-parse.js';

(function () {
  'use strict';

  var API = window.CMG, PLAN = window.CMGPlan;
  var fileIn = document.getElementById('tx-file');
  var textIn = document.getElementById('tx-text');
  var readBtn = document.getElementById('tx-read');
  var out = document.getElementById('tx-out');
  if (!fileIn || !API) return;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function plain(html) {
    var d = document.createElement('div'); d.innerHTML = html; return d.textContent || '';
  }

  /* pdf.js is large, so it only loads when someone actually picks a PDF */
  async function pdfText(file) {
    var pdfjs = await import('pdfjs-dist');
    var worker = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    var doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    var lines = [];
    for (var p = 1; p <= doc.numPages; p++) {
      var content = await (await doc.getPage(p)).getTextContent();
      /* rebuild rows: items sharing a baseline are one line, read left to right */
      var rows = [];
      content.items.forEach(function (it) {
        if (!it.str || !it.str.trim()) return;
        var y = it.transform[5], x = it.transform[4];
        var row = rows.find(function (r) { return Math.abs(r.y - y) < 2.5; });
        if (!row) rows.push(row = { y: y, items: [] });
        row.items.push({ x: x, s: it.str });
      });
      rows.sort(function (a, b) { return b.y - a.y; });
      rows.forEach(function (r) {
        r.items.sort(function (a, b) { return a.x - b.x; });
        lines.push(r.items.map(function (i) { return i.s.trim(); }).join(' '));
      });
    }
    return lines.join('\n');
  }

  /* a transcript names "AR 101W"; routes name "AR 101". Try the exact code first. */
  function onRoute(c) {
    if (c.family) return null;
    if (API.programsWith(c.code).length) return c.code;
    if (API.programsWith(c.base).length) return c.base;
    return null;
  }

  /* "Computer Science Major" -> the program called Computer Science of that kind */
  var KIND_OF = { major: ['major', 'joint'], minor: ['minor'], concentration: ['conc'] };
  function findProgram(d) {
    var want = d.name.toLowerCase();
    return API.programs.find(function (p) {
      return KIND_OF[d.kind].indexOf(p.kind) !== -1 && plain(p.name).toLowerCase() === want;
    }) || null;
  }

  function progress(id, done, going) {
    var all = API.coursesOf(id), d = 0, g = 0;
    all.forEach(function (c) { if (done[c]) d++; else if (going[c]) g++; });
    return { done: d, going: g, total: all.length };
  }

  function bar(pr) {
    var t = pr.total || 1;
    return '<span class="tx-bar" role="img" aria-label="' + pr.done + ' of ' + pr.total + ' done, ' + pr.going + ' in progress">' +
      '<span class="tx-bar__done" style="width:' + (100 * pr.done / t).toFixed(1) + '%"></span>' +
      '<span class="tx-bar__going" style="width:' + (100 * pr.going / t).toFixed(1) + '%"></span></span>';
  }
  function row(p, pr) {
    return '<li class="tx-prog"><a href="./?p=' + encodeURIComponent(p.id) + '">' + p.name +
      ' <small>' + p.kind.replace('conc', 'concentration') + '</small></a>' + bar(pr) +
      '<span class="tx-prog__n"><b>' + pr.done + '</b> of ' + pr.total + ' named courses done' +
      (pr.going ? ', ' + pr.going + ' in progress' : '') + '</span></li>';
  }

  var last = null;

  function show(text) {
    var r = parseTranscript(text);
    if (!r.courses.length && !r.declared.length) {
      out.innerHTML = '<p class="tx-note">No courses found in that. It reads the unofficial transcript Workday gives you as a PDF, or its text pasted in.</p>';
      last = null;
      return;
    }
    var done = Object.create(null), going = Object.create(null);
    var groups = { done: [], inprogress: [], none: [] }, offRoute = 0;
    r.courses.forEach(function (c) {
      var k = onRoute(c);
      c.route = k;
      if (!k) offRoute++;
      if (k && c.status === 'done') done[k] = true;
      if (k && c.status === 'inprogress') going[k] = true;
      groups[c.status].push(c);
    });

    var declared = [], unknown = [];
    r.declared.forEach(function (d) {
      var p = findProgram(d);
      if (p) declared.push(p); else unknown.push(d.name + ' ' + d.kind);
    });

    var ranked = API.programs.map(function (p) { return { p: p, pr: progress(p.id, done, going) }; })
      .filter(function (o) { return o.pr.total && (o.pr.done || o.pr.going) && declared.indexOf(o.p) === -1; })
      .sort(function (a, b) {
        return (b.pr.done + b.pr.going * 0.5) / b.pr.total - (a.pr.done + a.pr.going * 0.5) / a.pr.total ||
               b.pr.done - a.pr.done;
      }).slice(0, 6);

    var h = '<p class="tx-sum">Found <b>' + r.courses.length + ' courses</b>: ' + groups.done.length + ' finished or placed out, ' +
      groups.inprogress.length + ' in progress' + (groups.none.length ? ', ' + groups.none.length + ' not counted (failed, withdrawn or incomplete)' : '') +
      '. ' + (r.courses.length - offRoute) + ' of them are named on a route here.</p>';

    if (declared.length || unknown.length) {
      h += '<h3 class="datum__sub">You are declared in</h3><ul class="tx-progs">';
      declared.forEach(function (p) { h += row(p, progress(p.id, done, going)); });
      h += '</ul>';
      if (unknown.length) h += '<p class="tx-note">Not on this chart: ' + unknown.map(esc).join(', ') + '.</p>';
    } else {
      h += '<p class="tx-note">The transcript does not list a declared program yet.</p>';
    }
    if (ranked.length) {
      h += '<h3 class="datum__sub">' + (declared.length ? 'Also closest' : 'Closest programs') + '</h3><ul class="tx-progs">';
      ranked.forEach(function (o) { h += row(o.p, o.pr); });
      h += '</ul>';
    }

    h += '<details class="tx-list"><summary>Every course it read</summary><ul>';
    r.courses.forEach(function (c) {
      h += '<li data-status="' + c.status + '"><span class="code">' + esc(c.code) + '</span> ' + esc(c.title) +
        ' <small>' + esc(c.grade) + (c.route ? '' : ' &middot; not on any route') + '</small></li>';
    });
    h += '</ul></details>';

    var adds = groups.done.filter(function (c) { return c.route && !API.isTaken(c.route); });
    var goingAdds = groups.inprogress.filter(function (c) { return c.route && !API.isTaken(c.route); });
    var newDecl = declared.filter(function (p) { return PLAN && PLAN.declared().indexOf(p.id) === -1; });
    h += '<div class="tx-actions">';
    if (adds.length) h += '<button type="button" class="planner__btn" data-tx="done">Add ' + adds.length + ' finished course' + (adds.length === 1 ? '' : 's') + ' to my list</button>';
    if (goingAdds.length) h += '<button type="button" class="planner__btn planner__btn--quiet" data-tx="going">Also add ' + goingAdds.length + ' in progress</button>';
    if (newDecl.length && PLAN) h += '<button type="button" class="planner__btn planner__btn--quiet" data-tx="declare">Declare ' + newDecl.map(function (p) { return plain(p.short || p.name); }).join(' and ') + ' below</button>';
    if (!adds.length && !goingAdds.length && !newDecl.length) h += '<p class="tx-note">Everything here is already in your list.</p>';
    h += '</div>';
    h += '<p class="tx-note">Counts are of courses <b>named on a route</b>, the same as everywhere on this site, so electives a route leaves open are not counted. Workday holds the real audit.</p>';

    out.innerHTML = h;
    last = { adds: adds, goingAdds: goingAdds, declare: newDecl };
  }

  out.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-tx]');
    if (!b || !last) return;
    var kind = b.dataset.tx;
    if (kind === 'done') last.adds.forEach(function (c) { API.add(c.route); });
    if (kind === 'going') last.goingAdds.forEach(function (c) { API.add(c.route); });
    if (kind === 'declare') last.declare.forEach(function (p) { PLAN.pick(p.id); });
    b.disabled = true;
    b.textContent = 'Done';
  });

  fileIn.addEventListener('change', async function () {
    var f = fileIn.files && fileIn.files[0];
    if (!f) return;
    out.innerHTML = '<p class="tx-note">Reading ' + esc(f.name) + '&hellip;</p>';
    try {
      var isPdf = /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name);
      show(isPdf ? await pdfText(f) : await f.text());
    } catch (e) {
      out.innerHTML = '<p class="tx-note">Could not read that file. Try pasting the transcript text instead.</p>';
    }
    fileIn.value = '';                    /* the same file can be picked again */
  });
  readBtn.addEventListener('click', function () { show(textIn.value); });
})();
