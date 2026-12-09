/* ColbyMajorGuide: the index of programs (programs.html). Every program by division,
 * filtered by the search box; a row opens that program's card beneath it, and the
 * card links on to the map. */

(function () {
  'use strict';

  var API = window.CMG;
  var find = document.getElementById('find');
  var KIND_WORD = { major: 'Major', conc: 'Concentration', joint: 'Joint major', minor: 'Minor' };
  var KIND_PLURAL = { major: 'majors', conc: 'concentrations', joint: 'joint majors', minor: 'minors' };
  var query = '';
  var openId = null;      /* the one program whose card is open */

  function plainText(html) {
    var d = document.createElement('div');
    d.innerHTML = html;
    return d.textContent || '';
  }
  function matches(p) {
    if (!query) return true;
    var hay = (plainText(p.name) + ' ' + plainText(p.dept) + ' ' + plainText(p.blurb) + ' ' +
      p.path.map(function (s) { return plainText(s.what); }).join(' ') + ' ' +
      p.rules.map(plainText).join(' ')).toLowerCase();
    return hay.indexOf(query) !== -1;
  }

  /* ---------- course codes ---------- */
  function codesIn(html) {
    var out = [], re = /<span class="code">([^<]+)<\/span>/g, m;
    while ((m = re.exec(html)) !== null) out.push(m[1].replace(/&nbsp;/g, ' '));
    return out;
  }
  /* prose writes "CH 141 and 142", so a bare number inherits the last prefix seen */
  function pathCodes(p) {
    if (p._codes) return p._codes;
    var out = [], last = '';
    p.path.forEach(function (stage, i) {
      codesIn(stage.what).forEach(function (c) {
        var m = c.match(/^([A-Z]{2,3})\s+(.+)$/);
        if (m) last = m[1]; else if (last) c = last + ' ' + c;
        out.push({ i: i, c: c });
      });
    });
    p._codes = out;
    return out;
  }
  function stageCodes(p, index) {
    var seen = {}, out = [];
    pathCodes(p).forEach(function (e) {
      if (e.i !== index || seen[e.c]) return;
      seen[e.c] = true; out.push(e.c);
    });
    return out;
  }
  function codeList(list) {
    if (!list.length) return null;
    return list.slice(0, 3).join('  ') + (list.length > 3 ? '  +' + (list.length - 3) : '');
  }

  function renderIndex() {
    var shown = 0;
    ['sci', 'soc', 'hum'].forEach(function (d) {
      var host = document.getElementById('rows-' + d);
      var count = document.getElementById('count-' + d);
      var list = PROGRAMS.filter(function (p) { return p.div === d && matches(p); });
      shown += list.length;

      if (!list.length) {
        count.textContent = 'no matches';
        host.innerHTML = '<p class="empty-note">No program in this division matches that search.</p>';
        return;
      }
      var tally = {};
      list.forEach(function (p) { tally[p.kind] = (tally[p.kind] || 0) + 1; });
      count.textContent = list.length + (query ? ' matching' : '') + ' · ' +
        ['major', 'conc', 'joint', 'minor'].filter(function (k) { return tally[k]; })
          .map(function (k) { return tally[k] + ' ' + (tally[k] === 1 ? KIND_WORD[k].toLowerCase() : KIND_PLURAL[k]); })
          .join(', ');

      list.sort(function (a, b) {
        var ka = a.kind === 'minor' ? 1 : 0, kb = b.kind === 'minor' ? 1 : 0;
        return ka - kb || plainText(a.dept).localeCompare(plainText(b.dept)) ||
               plainText(a.name).localeCompare(plainText(b.name));
      });
      host.innerHTML = list.map(function (p) {
        var start = codeList(stageCodes(p, 0));
        var end = codeList(stageCodes(p, p.path.length - 1));
        var open = p.id === openId;
        return '<button class="entry" type="button" data-div="' + p.div + '" data-open="' + p.id + '"' +
          ' aria-expanded="' + open + '" aria-controls="card-' + p.id + '">' +
          '<span class="entry__key"></span>' +
          '<span class="entry__name">' + p.name + '<small>' + p.dept + '</small></span>' +
          '<span class="entry__cell"><em>Starts with</em>' + (start || 'no fixed gateway') + '</span>' +
          '<span class="entry__cell"><em>Ends with</em>' + (end || 'advisor-chosen capstone') + '</span>' +
          '<span class="entry__kind">' + (API.progressOf(p.id).done
              ? '<span class="entry__prog">' + API.progressOf(p.id).done + '/' + API.progressOf(p.id).total + '</span>'
              : KIND_WORD[p.kind]) + '</span>' +
          '</button>' +
          (open ? '<div class="entry__card" id="card-' + p.id + '">' + API.cardHtml(p) +
            '<p class="entry__map"><button type="button" class="planner__btn" data-goto="' + p.id + '">See it on the map &rarr;</button></p></div>' : '');
      }).join('');
    });

    document.getElementById('index-spec').textContent =
      query ? shown + ' of ' + PROGRAMS.length + ' programs match “' + find.value.trim() + '”'
            : shown + ' of ' + PROGRAMS.length + ' programs · majors first, then minors';
  }

  /* open one card, close the rest, keep focus on the row that was pressed */
  function openCard(id, scroll) {
    openId = openId === id ? null : id;
    /* closing a long card above would pull this row up off the screen: hold it where it was */
    var was = document.querySelector('.entry[data-open="' + id + '"]');
    var top = was && was.getBoundingClientRect().top;
    renderIndex();
    var row = document.querySelector('.entry[data-open="' + id + '"]');
    if (!row) return;
    if (!scroll && was) window.scrollBy({ top: row.getBoundingClientRect().top - top, behavior: 'instant' });
    row.focus({ preventScroll: true });
    if (scroll) row.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }

  document.addEventListener('click', function (ev) {
    if (!ev.target.closest) return;
    var row = ev.target.closest('.entry[data-open]');
    if (row) { openCard(row.getAttribute('data-open'), false); return; }
    var go = ev.target.closest('.entry__card [data-goto]');
    if (!go) return;
    var id = go.getAttribute('data-goto');
    /* "Shares requirements with": open that program here if it is in the list,
       otherwise (and for "See it on the map") go to the map */
    if (go.closest('.jump') && document.querySelector('.entry[data-open="' + id + '"]')) openCard(id, true);
    else API.focus(id);
  });

  var findTimer = null;
  find.addEventListener('input', function () {
    clearTimeout(findTimer);
    findTimer = setTimeout(function () { query = find.value.trim().toLowerCase(); renderIndex(); }, 110);
  });

  API.onChange(renderIndex);
  renderIndex();
})();
