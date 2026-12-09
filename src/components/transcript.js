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
      out.innerHTML = '<p class="tx-note">No courses found in that. Only the <b>unofficial</b> transcript from Workday works, as its PDF or its text pasted in. Official transcripts can&rsquo;t be read.</p>';
      last = null;
      return;
    }
    /* every code the transcript holds, as itself and as its route form ("AR 101W" and "AR 101") */
    var status = Object.create(null), codes = [];
    var groups = { done: [], inprogress: [], none: [] };
    r.courses.forEach(function (c) {
      groups[c.status].push(c);
      if (c.status === 'none') return;                  /* "CS 15X" credit stays: it meets the CS gateway */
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

    /* One sentence and one button. Progress, credits and requirements are shown once,
       further down the page, after "Use this transcript" puts them there. */
    var names = declared.map(function (p) { return plain(p.short || p.name); });
    /* counted the way they will be added, so the next line's number matches */
    var nDone = groups.done.filter(function (c) { return c.keep; }).length;
    var nGoing = groups.inprogress.filter(function (c) { return c.keep; }).length;
    var h = '<p class="tx-sum">Found <b>' + nDone + ' finished course' + (nDone === 1 ? '' : 's') + '</b>' +
      (nGoing ? ' and <b>' + nGoing + '</b> you&rsquo;re taking now' : '') +
      (st.year ? '. You&rsquo;re a <b>' + YEAR_WORD[st.year] + '</b>' : '') +
      (names.length ? ', declared in <b>' + names.map(esc).join('</b> and <b>') + '</b>' : '') + '.</p>';
    if (unknown.length) h += '<p class="tx-note">Not on this site yet: ' + unknown.map(esc).join(', ') + '.</p>';

    var doneCodes = groups.done.filter(function (c) { return c.keep; }).map(function (c) { return c.keep; });
    var goingCodes = groups.inprogress.filter(function (c) { return c.keep; }).map(function (c) { return c.keep; });
    h += '<div class="tx-actions">';
    h += '<button type="button" class="planner__btn" data-tx="use">Use this transcript</button>';
    if (goingCodes.length) h += '<label class="tx-going"><input type="checkbox" id="tx-going"> Also add the ' + goingCodes.length + ' I&rsquo;m taking now</label>';
    h += '</div>';

    h += '<details class="tx-list"><summary>Check what it read</summary><ul>';
    r.courses.forEach(function (c) {
      h += '<li data-status="' + c.status + '"><span class="code">' + esc(c.code) + '</span> ' + esc(c.title) +
        ' <small>' + esc(c.grade) + (c.term ? ' &middot; ' + esc(c.term) : '') + '</small></li>';
    });
    h += '</ul></details>';
    if (!declared.length && ranked.length) {
      /* nothing declared yet: the one place to see which programs these courses lean toward */
      h += '<details class="tx-more"><summary>Programs these courses lean toward</summary><ul class="tx-progs">';
      ranked.forEach(function (o) { h += row(o.p, o.pr); });
      h += '</ul></details>';
    }

    out.innerHTML = h;
    /* which grid term each course sat in: the first fall is year 1, January and spring
       belong to the fall before them. Placements are not courses taken in a term. */
    var hist = {}, first = null;
    r.courses.forEach(function (c) {
      var m = /^(Fall|January|Spring) (\d{4})$/.exec(c.term || '');
      if (!m || !c.keep || /^(PL|CR)$/.test(c.grade) || c.status === 'none') return;
      var ay = m[1] === 'Fall' ? +m[2] : +m[2] - 1;
      if (first === null) first = ay;
      var key = 'y' + (ay - first + 1) + { Fall: 'f', January: 'j', Spring: 's' }[m[1]];
      (hist[key] || (hist[key] = [])).push(c.keep);
    });
    last = { history: hist, placed: groups.done.filter(function (c) { return /^(PL|CR)$/.test(c.grade) && c.keep; }).map(function (c) { return c.keep; }),
             count: doneCodes.length, done: doneCodes, going: goingCodes, standing: st, programs: declared.map(function (p) { return p.id; }) };
  }

  out.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-tx="use"]');
    if (!b || !last) return;
    var going = document.getElementById('tx-going');
    API.addMany(last.done.concat(going && going.checked ? last.going : []));
    API.markPlaced(last.placed);
    API.setHistory(last.history);
    if (PLAN) PLAN.apply({ year: last.standing.year, reqs: last.standing.reqs, programs: last.programs });
    /* the reading has done its job: one line, and the page below takes over */
    var added = last.done.length + (going && going.checked ? last.going.length : 0);
    out.innerHTML = '<p class="tx-sum">&#10003; Added <b>' + added + ' course' + (added === 1 ? '' : 's') + '</b> from your transcript.</p>';
    var next = document.querySelector('#plan [data-reveal="3"].phase') || document.getElementById('plan-out');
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
