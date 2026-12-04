/* ColbyMajorGuide: upload a transcript (plan.html).
 * Reads a PDF or pasted text entirely in this browser: nothing is sent anywhere,
 * and nothing is saved until the student presses a button. Then it says which
 * programs the transcript declares, how far along each is, which other programs
 * are closest, and offers to put the courses into "Courses you've taken". */

import { parseTranscript, standing } from './transcript-parse.js';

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

  function bar(pr) {
    var t = pr.total || 1;
    return '<span class="tx-bar" role="img" aria-label="' + pr.done + ' of ' + pr.total + ' done, ' + pr.going + ' in progress">' +
      '<span class="tx-bar__done" style="width:' + (100 * pr.done / t).toFixed(1) + '%"></span>' +
      '<span class="tx-bar__going" style="width:' + (100 * pr.going / t).toFixed(1) + '%"></span></span>';
  }
  function row(p, pr) {
    var fills = pr.fills.filter(function (f) { return f.status === 'done'; });
    return '<li class="tx-prog"><a href="./?p=' + encodeURIComponent(p.id) + '">' + p.name +
      ' <small>' + p.kind.replace('conc', 'concentration') + '</small></a>' + bar(pr) +
      '<span class="tx-prog__n"><b>' + pr.done + '</b> of ' + pr.total + ' requirements' +
      (pr.going ? ', ' + pr.going + ' in progress' : '') + '</span>' +
      (fills.length ? '<span class="tx-prog__fills">' + fills.map(function (f) {
        return '<b>' + esc(f.code) + '</b> counts as ' + esc(f.slot.replace(/^(\w)/, function (x) { return x.toLowerCase(); }));
      }).join(' &middot; ') + '</span>' : '') + '</li>';
  }

  var YEAR_WORD = { fy: 'first-year', so: 'sophomore', jr: 'junior', sr: 'senior' };
  var last = null;

  function show(text) {
    var r = parseTranscript(text);
    if (!r.courses.length && !r.declared.length) {
      out.innerHTML = '<p class="tx-note">No courses found in that. It reads the unofficial transcript Workday gives you as a PDF, or its text pasted in.</p>';
      last = null;
      return;
    }
    /* every code the transcript holds, as itself and as its route form ("AR 101W" and "AR 101") */
    var status = Object.create(null), codes = [];
    var groups = { done: [], inprogress: [], none: [] };
    r.courses.forEach(function (c) {
      groups[c.status].push(c);
      if (c.family || c.status === 'none') return;
      c.keep = c.code;                         /* every course, not only route ones */
      [c.code, c.base].forEach(function (k) {
        if (!status[k]) codes.push(k);
        if (status[k] !== 'done') status[k] = c.status === 'done' ? 'done' : 'going';
      });
    });
    function has(c) { return status[c] || null; }
    function progress(id) { return API.progressFor(id, codes, has); }

    var declared = [], unknown = [];
    r.declared.forEach(function (d) {
      var p = findProgram(d);
      if (p) declared.push(p); else unknown.push(d.name + ' ' + d.kind);
    });

    var ranked = API.programs.map(function (p) { return { p: p, pr: progress(p.id) }; })
      .filter(function (o) { return o.pr.total && (o.pr.done || o.pr.going) && declared.indexOf(o.p) === -1; })
      .sort(function (a, b) {
        return (b.pr.done + b.pr.going * 0.5) / b.pr.total - (a.pr.done + a.pr.going * 0.5) / a.pr.total ||
               b.pr.done - a.pr.done;
      }).slice(0, 5);

    var st = standing(r);
    var settles = [];
    if (st.year) settles.push('you are a <b>' + YEAR_WORD[st.year] + '</b>');
    if (st.reqs.cr) settles.push('<b>' + st.reqs.cr + '</b> of 128 credits');
    settles.push('<b>' + st.reqs.jan + '</b> of 3 January programs');
    settles.push(st.reqs.lang ? 'language <b>done</b>' : 'language not yet');

    var h = '<p class="tx-sum">Read <b>' + r.courses.length + ' courses</b>: ' + groups.done.length + ' finished or placed out, ' +
      groups.inprogress.length + ' in progress' + (groups.none.length ? ', ' + groups.none.length + ' not counted (failed, withdrawn or incomplete)' : '') +
      '. It also shows ' + settles.join(', ') + '.</p>';

    if (declared.length) {
      h += '<h3 class="datum__sub">You are declared in</h3><ul class="tx-progs">';
      declared.forEach(function (p) { h += row(p, progress(p.id)); });
      h += '</ul>';
    }
    if (unknown.length) h += '<p class="tx-note">Not on this chart: ' + unknown.map(esc).join(', ') + '.</p>';
    if (!declared.length && !unknown.length) h += '<p class="tx-note">The transcript does not list a declared program yet.</p>';
    if (ranked.length) {
      /* folded away when there is a declared program to look at first */
      h += declared.length
        ? '<details class="tx-more"><summary>' + ranked.length + ' other programs you are close to</summary><ul class="tx-progs">'
        : '<h3 class="datum__sub">Closest programs</h3><ul class="tx-progs">';
      ranked.forEach(function (o) { h += row(o.p, o.pr); });
      h += declared.length ? '</ul></details>' : '</ul>';
    }

    h += '<details class="tx-list"><summary>Every course it read</summary><ul>';
    r.courses.forEach(function (c) {
      h += '<li data-status="' + c.status + '"><span class="code">' + esc(c.code) + '</span> ' + esc(c.title) +
        ' <small>' + esc(c.grade) + (c.term ? ' &middot; ' + esc(c.term) : '') + '</small></li>';
    });
    h += '</ul></details>';

    var doneCodes = groups.done.filter(function (c) { return c.keep; }).map(function (c) { return c.keep; });
    var goingCodes = groups.inprogress.filter(function (c) { return c.keep; }).map(function (c) { return c.keep; });
    h += '<div class="tx-actions">';
    h += '<button type="button" class="planner__btn" data-tx="use">Use this transcript</button>';
    if (goingCodes.length) h += '<label class="tx-going"><input type="checkbox" id="tx-going"> also count the ' + goingCodes.length + ' in progress</label>';
    h += '</div>';
    h += '<p class="tx-note">That adds your finished courses below, declares your programs, sets your class year and ticks what the transcript settles. Distribution areas and diversity are not printed on a transcript, so those stay yours to tick. Workday holds the real audit.</p>';

    out.innerHTML = h;
    last = { placed: groups.done.filter(function (c) { return /^(PL|CR)$/.test(c.grade) && c.keep; }).map(function (c) { return c.keep; }),
             summary: settles, count: doneCodes.length, done: doneCodes, going: goingCodes, standing: st, programs: declared.map(function (p) { return p.id; }) };
  }

  out.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-tx="use"]');
    if (!b || !last) return;
    var going = document.getElementById('tx-going');
    API.addMany(last.done.concat(going && going.checked ? last.going : []));
    API.markPlaced(last.placed);
    if (PLAN) PLAN.apply({ year: last.standing.year, reqs: last.standing.reqs, programs: last.programs });
    /* the reading has done its job: fold it to one line and let the steps below take over */
    var full = out.innerHTML.replace(/<div class="tx-actions">[\s\S]*$/, '');
    out.innerHTML = '<p class="tx-sum">Added <b>' + last.count + ' courses</b> to your list' +
      (last.programs.length ? ' and declared ' + last.programs.map(function (id) { return plain(API.byId[id].short || API.byId[id].name); }).join(' and ') : '') +
      '. ' + last.summary.join(', ').replace(/^./, function (x) { return x.toUpperCase(); }) + '.</p>' +
      '<details class="tx-more"><summary>Show what it read</summary>' + full + '</details>';
    var next = document.querySelector('#plan [data-reveal="3"].step') || document.getElementById('plan-out');
    if (next) next.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
