/* ColbyMajorGuide: the map. Layout, a three.js world, and interaction.
 * Layout is deterministic: no Math.random anywhere, so the chart is identical on
 * every load and the composition can be judged rather than re-rolled. The layout
 * is worked out on a flat 1600 x 1150 plate and drawn as one SVG, so every mark is
 * a crisp vector at any zoom. Each program is a focusable SVG button, so Tab, Enter
 * and screen readers keep working. */

(function () {
  'use strict';

  var VH = 1150;
  /* on a wide window the plate widens to the space fitView leaves it, so the chart fills
     the screen; phones keep 1600. shortcut: set once at load, a later resize only rescales */
  var VW = (function (el) {
    var w = el.clientWidth, h = el.clientHeight;
    if (w <= 780 || !h) return 1600;
    return Math.round(Math.min(2400, Math.max(1600, VH * (w - 152) / Math.max(1, h - 148))));
  })(document.getElementById('map'));
  var PAD_X = 74, PAD_Y = 78;
  var Y_SPREAD = 1.10;
  var FS = 22;                 /* label size in plate units */
  var CHAR_W = FS * 0.48;      /* Archivo at wdth 84, weight 600 */
  var GOLDEN = 2.399963229728653;

  var API = window.CMG;
  var byId = API.byId;
  var stage = document.getElementById('map');
  var svg = document.getElementById('chart');
  var panel = document.getElementById('readout-panel');
  var readout = document.getElementById('readout');
  var find = document.getElementById('find');
  var resetBtn = document.getElementById('reset');
  var terrBtns = Array.prototype.slice.call(document.querySelectorAll('.terr-btn[data-div]'));
  var minorBtn = document.getElementById('toggle-minors');
  var zoomNote = document.getElementById('zoom-note');
  var takenN = document.getElementById('taken-n');

  var bandById = Object.create(null);
  BANDS.forEach(function (b) { bandById[b.div] = b; });

  function plainText(html) {
    var d = document.createElement('div');
    d.innerHTML = html;
    return d.textContent || '';
  }

  /* ---------- links: symmetric, de-duplicated, unknown ids dropped ---------- */
  var links = [];
  var seenKey = {};
  PROGRAMS.forEach(function (p) {
    (p.links || []).forEach(function (t) {
      if (!byId[t] || t === p.id) return;
      var key = p.id < t ? p.id + '|' + t : t + '|' + p.id;
      if (seenKey[key]) return;
      seenKey[key] = true;
      var tether = byId[p.id].parent === t || byId[t].parent === p.id;
      links.push({ a: p.id, b: t, cross: byId[p.id].div !== byId[t].div, tether: tether });
    });
  });

  /* ---------- nodes ---------- */
  var nodes = PROGRAMS.map(function (p, i) {
    var c = CLUSTERS[p.cluster];
    var ring = 44 + (i % 3) * 27;
    var ay = (0.5 + (c.y - 0.5) * Y_SPREAD) * VH;
    return {
      id: p.id, div: p.div, kind: p.kind, prog: p,
      cx: c.x * VW + Math.cos(i * GOLDEN) * ring,
      cy: ay + Math.sin(i * GOLDEN) * ring,
      ax: c.x * VW, ay: ay,
      deg: 0, r: 10
    };
  });
  var nodeById = {};
  nodes.forEach(function (n) { nodeById[n.id] = n; });
  links.forEach(function (e) { nodeById[e.a].deg++; nodeById[e.b].deg++; });

  /* radius carries the degree: a hub has to look like a hub */
  var KIND_SCALE = { major: 1, conc: 0.86, joint: 0.9, minor: 0.8 };
  nodes.forEach(function (n) {
    n.r = (7 + Math.sqrt(n.deg) * 2.4) * (KIND_SCALE[n.kind] || 1);
    n.text = plainText(n.prog.short);
    n.tw = n.text.length * CHAR_W;          /* needed during layout, not just after */
  });

  /* ---------- deterministic relaxation ---------- */
  function relax(iterations) {
    var i, j, k, n, m, e, dx, dy, d, push;
    for (k = 0; k < iterations; k++) {
      var alpha = 1 - k / iterations;

      for (i = 0; i < nodes.length; i++) {
        for (j = i + 1; j < nodes.length; j++) {
          n = nodes[i]; m = nodes[j];
          dx = m.cx - n.cx; dy = m.cy - n.cy;
          d = Math.sqrt(dx * dx + dy * dy) || 0.01;
          var tight = (n.kind === 'minor' || m.kind === 'minor') ? 0.74 : 1;
          /* a node is really a disc plus the name beside it, so long names push harder */
          var label = (n.tw + m.tw) * 0.20;
          var minD = ((n.div === m.div ? 128 : 92) + (n.r + m.r) * 0.55 + label) * tight;
          if (d < minD) {
            push = ((minD - d) / d) * 0.5 * alpha;
            n.cx -= dx * push; n.cy -= dy * push;
            m.cx += dx * push; m.cy += dy * push;
          }
        }
      }

      for (i = 0; i < links.length; i++) {
        e = links[i];
        n = nodeById[e.a]; m = nodeById[e.b];
        dx = m.cx - n.cx; dy = m.cy - n.cy;
        d = Math.sqrt(dx * dx + dy * dy) || 0.01;
        var rest, strength;
        if (e.tether) { rest = n.r + m.r + 46; strength = 0.075; }   /* hold the satellite close */
        else if (e.cross) { rest = 310; strength = 0.006; }
        else { rest = 172; strength = 0.020; }
        push = ((d - rest) / d) * strength * alpha;
        n.cx += dx * push; n.cy += dy * push;
        m.cx -= dx * push; m.cy -= dy * push;
      }

      for (i = 0; i < nodes.length; i++) {
        n = nodes[i];
        n.cx += (n.ax - n.cx) * 0.020 * alpha;
        n.cy += (n.ay - n.cy) * 0.020 * alpha;

        var band = bandById[n.div];
        /* A hard clamp, not a spring. The spring pulled back 55% a pass and lost
           to repulsion, so nodes settled outside their band and the pools had to
           overlap to keep containing them. The inset scales with the band because
           a flat one left the 256-unit social sciences band almost no interior. */
        var bw = (band.x1 - band.x0) * VW;
        /* the node's own radius counts: clamping the centre to the wall leaves a
           22-unit hub half outside the band, and then the hull cannot wrap it
           without crossing into the gutter */
        var pad = Math.min(PAD_X, bw * 0.14) + n.r;
        var lo = band.x0 * VW + pad, hi = band.x1 * VW - pad;
        if (n.cx < lo) n.cx = lo;
        if (n.cx > hi) n.cx = hi;
        if (n.cy < PAD_Y) n.cy += (PAD_Y - n.cy) * 0.55;
        if (n.cy > VH - PAD_Y) n.cy -= (n.cy - (VH - PAD_Y)) * 0.55;
      }
    }
  }
  relax(620);

  /* ---------- territories: a smoothed hull around each division's cloud ---------- */
  function hullOf(pts) {
    var s = pts.slice().sort(function (a, b) { return a.x - b.x || a.y - b.y; });
    function cross(o, a, b) { return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x); }
    var lower = [], upper = [], i;
    for (i = 0; i < s.length; i++) {
      while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], s[i]) <= 0) lower.pop();
      lower.push(s[i]);
    }
    for (i = s.length - 1; i >= 0; i--) {
      while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], s[i]) <= 0) upper.pop();
      upper.push(s[i]);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);          /* counter-clockwise */
  }

  /* offset each hull vertex outward along the bisector of its two edge normals */
  function expand(h, dist) {
    var n = h.length;
    return h.map(function (p, i) {
      var prev = h[(i - 1 + n) % n], next = h[(i + 1) % n];
      function normal(a, b) {
        var dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
        return { x: dy / len, y: -dx / len };
      }
      var n1 = normal(prev, p), n2 = normal(p, next);
      var bx = n1.x + n2.x, by = n1.y + n2.y;
      var len = Math.hypot(bx, by) || 1;
      return { x: p.x + (bx / len) * dist, y: p.y + (by / len) * dist };
    });
  }

  function smoothClosedPath(pts) {
    var n = pts.length;
    function mid(a, b) { return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; }
    var start = mid(pts[n - 1], pts[0]);
    var d = 'M' + start.x.toFixed(1) + ' ' + start.y.toFixed(1);
    for (var i = 0; i < n; i++) {
      var cur = pts[i], m = mid(cur, pts[(i + 1) % n]);
      d += ' Q' + cur.x.toFixed(1) + ' ' + cur.y.toFixed(1) + ' ' + m.x.toFixed(1) + ' ' + m.y.toFixed(1);
    }
    return d + ' Z';
  }

  /* Territories stay inside their own lane and inside the plate frame, so the three
     divisions read as adjacent regions rather than overlapping blobs. */
  var FRAME_M = 10;

  /* smoothClosedPath draws quadratics THROUGH edge midpoints with the hull vertices as
     control points, so the curve never reaches a vertex - it cuts every corner, and a
     node sitting on a corner ends up outside its own pool. Rather than guess an offset
     big enough, grow the hull until the rendered path provably contains every member. */
  var hitCtx = document.createElement('canvas').getContext('2d');
  function pathHolds(dStr, members) {
    if (typeof Path2D !== 'function') return true;      /* cannot verify, do not block */
    var path = new Path2D(dStr);
    for (var i = 0; i < members.length; i++) {
      var n = members[i], rr = n.r + 5;
      if (!hitCtx.isPointInPath(path, n.cx, n.cy)) return false;
      /* 24 points, not 8. Eight leaves 45 degrees between samples, and at a corner
         the curve dips inside the rim between two passing samples: four nodes were
         reported contained while a slice of each sat outside its own pool. */
      for (var a = 0; a < 24; a++) {
        var th = a * Math.PI / 12;
        if (!hitCtx.isPointInPath(path, n.cx + Math.cos(th) * rr, n.cy + Math.sin(th) * rr)) return false;
      }
    }
    return true;
  }

  var territories = BANDS.map(function (b, bi) {
    var members = nodes.filter(function (n) { return n.div === b.div; });
    var pts = members.map(function (n) { return { x: n.cx, y: n.cy }; });
    /* A pool may bulge past its own band, but never more than halfway into the
       gutter it shares with a neighbour, so a channel always survives between
       them. The outer edges have nothing to collide with and stay generous. */
    var prev = BANDS[bi - 1], next = BANDS[bi + 1], CHAN = 14;
    var laneLo = prev ? Math.max(b.x0 * VW - 40, (prev.x1 + b.x0) / 2 * VW + CHAN)
                      : b.x0 * VW - 40;
    var laneHi = next ? Math.min(b.x1 * VW + 40, (b.x1 + next.x0) / 2 * VW - CHAN)
                      : b.x1 * VW + 40;
    function fence(q) {
      return {
        x: Math.min(Math.max(q.x, Math.max(laneLo, FRAME_M + 7)), Math.min(laneHi, VW - FRAME_M - 7)),
        y: Math.min(Math.max(q.y, FRAME_M + 7), VH - FRAME_M - 7)
      };
    }
    var base = hullOf(pts), h = null, dStr = null, grow;
    /* the ceiling can be generous now: the lane fence bounds how far a pool may
       spread sideways, so extra growth only fills space that is already its own */
    for (grow = 54; grow <= 340; grow += 8) {
      h = expand(base, grow).map(fence);
      dStr = smoothClosedPath(h);
      if (pathHolds(dStr, members)) break;
    }
    /* the name sits just above its region, clear of the node cloud inside it */
    var minX = Math.min.apply(null, h.map(function (q) { return q.x; }));
    var minY = Math.min.apply(null, h.map(function (q) { return q.y; }));
    /* the social sciences band is only 16% of the width; a fixed 25px name overran it
       into the humanities one. Size each name to the band that owns it. */
    var bandW = (b.x1 - b.x0) * VW;
    var size = Math.max(15, Math.min(26, bandW / (b.label.length * 0.78)));
    return {
      div: b.div, label: b.label, d: dStr, h: h, size: size, grow: grow,
      lx: Math.max(minX, b.x0 * VW), ly: Math.max(minY - 16, FRAME_M + size + 14)
    };
  });

  /* ---------- label placement: eight slots per node, hubs choose first ---------- */
  nodes.forEach(function (n) {
    var band = bandById[n.div];
    var mid = (band.x0 + band.x1) / 2 * VW;
    n.side = n.cx > mid ? -1 : 1;
  });

  function rectOf(n, cand) {
    var x = n.cx + cand.dx, y = n.cy + cand.dy, x0;
    if (cand.anchor === 'start') x0 = x;
    else if (cand.anchor === 'end') x0 = x - n.tw;
    else x0 = x - n.tw / 2;
    return { x0: x0, y0: y - FS * 0.82, x1: x0 + n.tw, y1: y + FS * 0.26 };
  }
  function overlap(a, b) {
    var w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
    var h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
    return w > 0 && h > 0 ? w * h : 0;
  }

  var discBoxes = nodes.map(function (n) {
    return { x0: n.cx - n.r - 3, y0: n.cy - n.r - 3, x1: n.cx + n.r + 3, y1: n.cy + n.r + 3 };
  });

  var placed = [];
  var byDegree = nodes.slice().sort(function (a, b) { return b.deg - a.deg; });
  byDegree.forEach(function (n, rank) {
    n.rank = rank;
    var g = n.r + 8;
    var slots = [
      { dx: g, dy: FS * 0.3, anchor: 'start' },
      { dx: -g, dy: FS * 0.3, anchor: 'end' },
      { dx: 0, dy: -(n.r + 9), anchor: 'middle' },
      { dx: 0, dy: n.r + FS + 3, anchor: 'middle' },
      { dx: g * 0.8, dy: -(n.r + 7), anchor: 'start' },
      { dx: -g * 0.8, dy: -(n.r + 7), anchor: 'end' },
      { dx: g * 0.8, dy: n.r + FS + 1, anchor: 'start' },
      { dx: -g * 0.8, dy: n.r + FS + 1, anchor: 'end' }
    ];
    if (n.side < 0) slots = [slots[1], slots[0], slots[2], slots[3], slots[5], slots[4], slots[7], slots[6]];

    var best = null, bestScore = Infinity;
    slots.forEach(function (cand, ci) {
      var r = rectOf(n, cand), score = ci * 30;
      /* distance from the dot is the thing that makes a label look orphaned, so it
         is scored heavily: a slightly overlapped label near its node beats a clean
         one floating in space */
      score += (Math.abs(cand.dx) + Math.abs(cand.dy)) * 2.2;
      for (var i = 0; i < placed.length; i++) score += overlap(r, placed[i]) * 9;
      for (var j = 0; j < discBoxes.length; j++) score += overlap(r, discBoxes[j]) * 12;
      if (r.x0 < 6) score += (6 - r.x0) * 40;
      if (r.x1 > VW - 6) score += (r.x1 - (VW - 6)) * 40;
      if (r.y0 < 6) score += (6 - r.y0) * 40;
      if (r.y1 > VH - 6) score += (r.y1 - (VH - 6)) * 40;
      if (score < bestScore) { bestScore = score; best = { cand: cand, rect: r }; }
    });
    n.lx = n.cx + best.cand.dx;
    n.ly = n.cy + best.cand.dy;
    n.anchor = best.cand.anchor;
    placed.push(best.rect);
  });

  /* ---------- words ---------- */
  var KIND_WORD = { major: 'Major', conc: 'Concentration', joint: 'Joint major', minor: 'Minor' };
  var DIV_WORD = { sci: 'Natural sciences', soc: 'Social sciences', hum: 'Humanities' };

  var neighbours = {};
  nodes.forEach(function (n) { neighbours[n.id] = {}; });
  links.forEach(function (e) { neighbours[e.a][e.b] = true; neighbours[e.b][e.a] = true; });

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- readings in the hero ---------- */
  function countUp(el2, target) {
    if (!el2) return;
    if (reduceMotion.matches) { el2.textContent = target; return; }
    var start = performance.now(), dur = 900;
    function step(now) {
      var t = Math.min(1, (now - start) / dur);
      el2.textContent = Math.round(target * (1 - Math.pow(1 - t, 3)));
      if (t < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  }
  countUp(document.getElementById('n-programs'), PROGRAMS.length);
  countUp(document.getElementById('n-links'), links.length);
  countUp(document.getElementById('n-cross'), links.filter(function (e) { return e.cross; }).length);
  countUp(document.getElementById('n-minors'), PROGRAMS.filter(function (p) { return p.kind === 'minor'; }).length);

  /* ================= the plate: one SVG =================
   * The chart is drawn as vector marks, so every line, dot and name stays sharp at
   * any zoom. Everything hangs off one group; panning and zooming only rewrite that
   * group's transform. */
  var SVGNS = 'http://www.w3.org/2000/svg';
  function el(name, attrs) {
    var e = document.createElementNS(SVGNS, name);
    for (var k in attrs) if (attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    return e;
  }

  var root = el('g');
  svg.appendChild(root);
  var gPlate = el('g'), gTerr = el('g'), gLinks = el('g'), gDots = el('g');
  root.appendChild(gPlate); root.appendChild(gTerr); root.appendChild(gLinks); root.appendChild(gDots);

  /* graticule + plate border with tick marks */
  var M = FRAME_M, G = 100;
  gPlate.appendChild(el('rect', { 'class': 'plate', x: M, y: M, width: VW - M * 2, height: VH - M * 2 }));
  for (var gx = M + G; gx < VW - M; gx += G) {
    gPlate.appendChild(el('line', { 'class': 'graticule', x1: gx, y1: M, x2: gx, y2: VH - M }));
  }
  for (var gy = M + G; gy < VH - M; gy += G) {
    gPlate.appendChild(el('line', { 'class': 'graticule', x1: M, y1: gy, x2: VW - M, y2: gy }));
  }
  gPlate.appendChild(el('rect', { 'class': 'frame', x: M, y: M, width: VW - M * 2, height: VH - M * 2 }));
  for (var tx = M; tx <= VW - M; tx += 50) {
    var long = (tx - M) % G === 0 ? 9 : 5;
    gPlate.appendChild(el('line', { 'class': 'frame-tick', x1: tx, y1: M, x2: tx, y2: M + long }));
    gPlate.appendChild(el('line', { 'class': 'frame-tick', x1: tx, y1: VH - M, x2: tx, y2: VH - M - long }));
  }
  for (var ty = M; ty <= VH - M; ty += 50) {
    var longY = (ty - M) % G === 0 ? 9 : 5;
    gPlate.appendChild(el('line', { 'class': 'frame-tick', x1: M, y1: ty, x2: M + longY, y2: ty }));
    gPlate.appendChild(el('line', { 'class': 'frame-tick', x1: VW - M, y1: ty, x2: VW - M - longY, y2: ty }));
  }

  /* territories */
  var terrEls = {};
  territories.forEach(function (t) {
    var path = el('path', { 'class': 'territory', 'data-div': t.div, d: t.d });
    gTerr.appendChild(path);
    var name = el('text', { 'class': 'terr-name', 'data-div': t.div, x: t.lx, y: t.ly,
                            'font-size': t.size.toFixed(1) });
    name.textContent = t.label;
    gTerr.appendChild(name);
    terrEls[t.div] = [path, name];
  });

  /* links: a slight bow, so two links between neighbours do not lie on each other */
  links.forEach(function (e) {
    var n = nodeById[e.a], m = nodeById[e.b];
    var mx = (n.cx + m.cx) / 2, my = (n.cy + m.cy) / 2;
    var bow = (m.cy - n.cy) * 0.09;
    e.el = el('path', {
      'class': 'link' + (e.cross ? ' link--cross' : '') + (e.tether ? ' link--tether' : ''),
      'data-div': e.tether ? byId[e.a].div : undefined,
      d: 'M' + n.cx.toFixed(1) + ' ' + n.cy.toFixed(1) +
         ' Q' + (mx + bow).toFixed(1) + ' ' + my.toFixed(1) +
         ' ' + m.cx.toFixed(1) + ' ' + m.cy.toFixed(1)
    });
    gLinks.appendChild(e.el);
  });

  /* dots: each one is a focusable button with its name beside it */
  nodes.forEach(function (n) {
    var g = el('g', {
      'class': 'dot', 'data-div': n.div, 'data-id': n.id, 'data-kind': n.kind,
      tabindex: '0', role: 'button',
      'aria-label': plainText(n.prog.name) + ', ' + KIND_WORD[n.kind] + ', ' + DIV_WORD[n.div] +
                    '. ' + n.deg + ' connected programs.'
    });
    var cx = n.cx.toFixed(1), cy = n.cy.toFixed(1);
    /* an invisible pad, so small dots are still easy to hit */
    g.appendChild(el('circle', { 'class': 'dot__pad', cx: cx, cy: cy, r: Math.max(n.r + 6, 16).toFixed(1) }));
    g.appendChild(el('circle', { 'class': 'dot__halo', cx: cx, cy: cy, r: (n.r + 7).toFixed(1) }));
    n.arc = el('circle', {
      'class': 'dot__prog', cx: cx, cy: cy, r: (n.r + 4).toFixed(1),
      'stroke-dasharray': '0 9999',
      transform: 'rotate(-90 ' + cx + ' ' + cy + ')'
    });
    g.appendChild(n.arc);
    if (n.kind === 'conc' || n.kind === 'joint') {
      g.appendChild(el('circle', { 'class': 'dot__disc', cx: cx, cy: cy, r: (n.r + 3.6).toFixed(1), 'fill-opacity': '0', 'stroke-opacity': '0.75' }));
    }
    g.appendChild(el('circle', { 'class': 'dot__disc', cx: cx, cy: cy, r: n.r.toFixed(1) }));
    if (n.kind !== 'minor') {
      g.appendChild(el('circle', { 'class': 'dot__core', cx: cx, cy: cy, r: (n.r * 0.3).toFixed(1) }));
    }
    var label = el('text', { 'class': 'dot__name', x: n.lx.toFixed(1), y: n.ly.toFixed(1), 'text-anchor': n.anchor });
    label.textContent = n.text;
    g.appendChild(label);
    n.el = g;
  });
  /* hubs first in tab order: the same order they claimed their label slots */
  byDegree.forEach(function (n) { gDots.appendChild(n.el); });

  /* ================= view =================
   * A point of the plate held at the middle of the window, and a distance. The
   * distance is kept from the earlier camera so zoom limits and flights read the
   * same: the window shows 2 * dist * TAN plate units from top to bottom. */
  var TAN = Math.tan(32 * Math.PI / 360);
  var cam = { x: 0, z: 0, dist: 4000 };
  var view = { k: 1, tx: 0, ty: 0 };
  var W = 1, H = 1, dFit = 2000, restD = 2000;
  var dirty = true, entered = false, tween = null;

  function place() {
    view.k = H / (2 * cam.dist * TAN);
    view.tx = W / 2 - (cam.x + VW / 2) * view.k;
    view.ty = H / 2 - (cam.z + VH / 2) * view.k;
    dirty = true;
  }
  function clampCam() {
    cam.dist = Math.min(Math.max(dFit * 1.6, restD * 1.4), Math.max(dFit * 0.16, cam.dist));
    cam.x = Math.min(VW / 2, Math.max(-VW / 2, cam.x));
    cam.z = Math.min(VH / 2, Math.max(-VH / 2, cam.z));
  }
  function resize() {
    W = stage.clientWidth; H = stage.clientHeight;
    if (!W || !H) return;
    dFit = Math.max(VH * 1.04 / (2 * TAN), VW * 1.04 / (2 * TAN * (W / H)));
    if (entered && !tween) clampCam();
    place();
  }

  /* the spot of the plate under a point of the window, in the camera's units */
  function groundAt(clientX, clientY) {
    var r = svg.getBoundingClientRect();
    return { x: (clientX - r.left - view.tx) / view.k - VW / 2, z: (clientY - r.top - view.ty) / view.k - VH / 2 };
  }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function flyTo(goal, ms) {
    if (reduceMotion.matches || !ms) { Object.assign(cam, goal); clampCam(); place(); tween = null; return; }
    var from = { x: cam.x, z: cam.z, dist: cam.dist };
    tween = { from: from, goal: Object.assign({}, from, goal), t0: performance.now(), ms: ms };
  }
  function stepTween(now) {
    var t = Math.min(1, (now - tween.t0) / tween.ms), k = ease(t);
    for (var key in tween.goal) cam[key] = tween.from[key] + (tween.goal[key] - tween.from[key]) * k;
    place();
    if (t >= 1) tween = null;
  }

  /* The resting view shows the whole framed plate, in the space the search bar, the
     key and the zoom buttons leave free. */
  function fitView() {
    var wide = W > 780;
    var top = wide ? 80 : 64, bottom = wide ? 68 : 12, side = wide ? 76 : 8;
    var aw = Math.max(120, W - side * 2), ah = Math.max(120, H - top - bottom);
    var k = Math.min(aw / VW, ah / VH);
    restD = H / (2 * TAN * k);
    return { x: 0, z: (H / 2 - (top + ah / 2)) / k, dist: restD };
  }
  function overview(ms) { flyTo(fitView(), ms); }

  /* bring a program to the middle of what the panel leaves visible */
  function flyToNode(id) {
    var n = nodeById[id];
    var dist = Math.min(cam.dist, dFit * 0.55);
    var perPx = 2 * dist * TAN / H;
    var open = panel && !panel.hidden ? panel.getBoundingClientRect().width : 0;
    var shift = W > 780 ? open / 2 * perPx : 0;
    var down = W > 780 ? 0 : H * 0.22 * perPx;        /* bottom sheet on phones */
    flyTo({ x: n.cx - VW / 2 + shift, z: n.cy - VH / 2 + down, dist: dist }, 900);
  }

  var LABEL_ZOOM = 1.45;     /* below this, 39 minor names are just noise */
  /* nothing on the chart moves by itself, so a frame is only drawn when something changed */
  function frame(now) {
    requestAnimationFrame(frame);
    if (tween) stepTween(now);
    if (!dirty) return;
    dirty = false;
    root.setAttribute('transform', 'translate(' + view.tx.toFixed(2) + ' ' + view.ty.toFixed(2) + ') scale(' + view.k.toFixed(5) + ')');
    var z = restD / cam.dist;
    stage.classList.toggle('is-close', z >= LABEL_ZOOM);
    stage.classList.toggle('is-far', z < 0.62);
    if (zoomNote) zoomNote.hidden = z >= LABEL_ZOOM;
  }

  /* ================= state ================= */
  var selected = null, hovered = null, query = '';
  var live = { sci: true, soc: true, hum: true };
  var showMinors = true;

  function matches(p) {
    if (!query) return true;
    var hay = (plainText(p.name) + ' ' + plainText(p.dept) + ' ' + plainText(p.blurb) + ' ' +
      p.path.map(function (s) { return plainText(s.what); }).join(' ') + ' ' +
      p.rules.map(plainText).join(' ')).toLowerCase();
    return hay.indexOf(query) !== -1;
  }
  function onChart(n) { return live[n.div] && (showMinors || n.kind !== 'minor'); }
  function visible(n) { return onChart(n) && matches(n.prog); }

  function paint() {
    var focus = selected || hovered;
    nodes.forEach(function (n) {
      var e = n.el;
      e.style.display = onChart(n) ? '' : 'none';
      e.classList.toggle('is-live', focus === n.id);
      e.classList.toggle('is-near', !!(focus && focus !== n.id && neighbours[focus][n.id]));
      e.classList.toggle('is-mute',
        (focus ? (focus !== n.id && !neighbours[focus][n.id]) : false) || (!!query && !visible(n)));
    });
    links.forEach(function (e) {
      var na = nodeById[e.a], nb = nodeById[e.b];
      e.el.style.display = (onChart(na) && onChart(nb)) ? '' : 'none';
      var lit = !!focus && (e.a === focus || e.b === focus);
      e.el.classList.toggle('is-live', lit);
      e.el.classList.toggle('is-mute', (!!focus && !lit) || (!!query && !(visible(na) && visible(nb))));
    });
    BANDS.forEach(function (b) {
      terrEls[b.div].forEach(function (e) { e.style.display = live[b.div] ? '' : 'none'; });
    });
  }

  /* progress: an arc around each dot, as far round as the route is done */
  function paintProgress() {
    nodes.forEach(function (n) {
      var pr = API.progressOf(n.id);
      if (!pr.total || !pr.done) { n.arc.setAttribute('stroke-dasharray', '0 9999'); return; }
      var C = 2 * Math.PI * (n.r + 4);
      var frac = Math.min(1, pr.done / pr.total);
      n.arc.setAttribute('stroke-dasharray', (C * frac).toFixed(1) + ' ' + C.toFixed(1));
    });
    if (takenN) { takenN.textContent = API.takenCount(); takenN.dataset.any = API.takenCount() ? 'yes' : 'no'; }
  }

  /* ---------- readout: an overlay card over the map ---------- */
  function renderReadout(id) {
    var p = byId[id];
    if (!p) return;
    var jumps = (p.links || []).filter(function (t) { return byId[t]; });

    var h = '<article class="pgm">';
    h += '<p class="pgm__tag" data-div="' + p.div + '">' + DIV_WORD[p.div] + ' &middot; ' + KIND_WORD[p.kind] + '</p>';
    h += '<h2 id="readout-h">' + p.name + '</h2>';
    h += '<p class="pgm__dept">' + p.dept + '<br>' + p.size + '</p>';
    h += '<p class="pgm__note">' + p.blurb + '</p>';

    var pr = API.progressOf(id);
    if (pr.done) {
      h += '<p class="pgm__progress">You have finished ' + pr.done + ' of the ' + pr.total +
           ' courses named on this route.</p>';
    }

    h += '<h3>The route</h3><ol class="route">';
    var cmap = API.stageCodes(p);
    p.path.forEach(function (s, si) {
      var row = cmap[si] || [], k = 0;
      var what = s.what.replace(/<span class="code">([^<]+)<\/span>/g, function (full, inner) {
        var codes = row[k++];
        var done = codes && codes.some(function (c) { return API.isTaken(c); });
        return done ? '<span class="code" data-done="yes">' + inner + '</span>' : full;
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

    readout.innerHTML = h;
    readout.scrollTop = 0;
  }

  /* the URL carries the selection, so a route can actually be sent to someone */
  function writeUrl(id) {
    if (!window.history || !history.replaceState) return;
    var url = location.pathname + (id ? '?p=' + encodeURIComponent(id) : '') + location.hash;
    history.replaceState(null, '', url);
  }

  function select(id) {
    selected = id;
    hovered = null;
    panel.hidden = false;
    renderReadout(id);
    paint();
    writeUrl(id);
    flyToNode(id);
  }
  function clearSelection() {
    var was = selected;
    selected = null;
    panel.hidden = true;
    readout.innerHTML = '';
    paint();
    writeUrl(null);
    if (was && nodeById[was].el && panel.contains(document.activeElement)) nodeById[was].el.focus({ preventScroll: true });
  }

  /* ---------- pointer: drag pans, pinch and ctrl-scroll zoom, a tap selects ---------- */
  var pointers = new Map();
  var dragged = false, pinch = null, downDot = null, anchor = null;

  function zoomAt(clientX, clientY, factor) {
    var before = groundAt(clientX, clientY);
    cam.dist /= factor;
    clampCam(); place();
    var after = groundAt(clientX, clientY);
    if (before && after) { cam.x += before.x - after.x; cam.z += before.z - after.z; }
    clampCam(); place();
  }
  function zoomCentre(factor) {
    var r = svg.getBoundingClientRect();
    zoomAt(r.left + r.width / 2, r.top + r.height / 2, factor);
  }

  stage.addEventListener('pointerdown', function (ev) {
    if (ev.target.closest('.map__ui')) return;          /* the glass panels are not the map */
    tween = null;
    downDot = ev.target.closest('.dot');
    stage.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    dragged = false;
    anchor = groundAt(ev.clientX, ev.clientY);
    if (pointers.size === 2) {
      var pts = Array.from(pointers.values());
      pinch = { d: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y), dist: cam.dist };
    }
    stage.classList.add('is-panning');
  });
  stage.addEventListener('pointermove', function (ev) {
    if (!pointers.has(ev.pointerId)) {
      /* hover: a pointer over a name lights its routes until something is selected */
      if (selected || ev.pointerType !== 'mouse') return;
      var g = ev.target.closest && ev.target.closest('.dot');
      var id = g ? g.dataset.id : null;
      if (id !== hovered) { hovered = id; paint(); }
      return;
    }
    var start = pointers.get(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY, sx: start.sx == null ? start.x : start.sx, sy: start.sy == null ? start.y : start.sy });
    if (pointers.size === 2 && pinch) {
      var pts = Array.from(pointers.values());
      var d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.d > 0) zoomAt((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2, cam.dist / (pinch.dist * pinch.d / d));
      dragged = true;
      return;
    }
    var p0 = pointers.get(ev.pointerId);
    if (Math.abs(ev.clientX - p0.sx) + Math.abs(ev.clientY - p0.sy) > 4) dragged = true;
    if (!dragged || !anchor) return;
    /* keep the grabbed spot of the plate under the pointer */
    var now = groundAt(ev.clientX, ev.clientY);
    if (!now) return;
    cam.x += anchor.x - now.x; cam.z += anchor.z - now.z;
    clampCam(); place();
  });
  function endPointer(ev) {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) {       /* the finger left behind re-grabs where it is */
      var rest = pointers.values().next().value;
      anchor = groundAt(rest.x, rest.y);
    }
    if (pointers.size === 0) stage.classList.remove('is-panning');
  }
  stage.addEventListener('pointerup', function (ev) {
    if (!pointers.has(ev.pointerId)) return;
    var wasDrag = dragged, g = downDot;    /* capture retargets pointerup to the stage */
    downDot = null;
    endPointer(ev);
    if (wasDrag || pointers.size) return;
    if (g) select(g.dataset.id);
    else if (selected) clearSelection();
  });
  stage.addEventListener('pointercancel', endPointer);
  stage.addEventListener('pointerleave', function () {
    if (!selected && hovered) { hovered = null; paint(); }
  });
  stage.addEventListener('dblclick', function (ev) {
    if (ev.target.closest('.map__ui') || ev.target.closest('.dot')) return;
    tween = null;
    zoomAt(ev.clientX, ev.clientY, 1.8);
  });
  /* plain wheel scrolls the page, so the map never traps the reader on the way to
     the footer; trackpad pinch arrives as wheel + ctrlKey, so that path zooms */
  stage.addEventListener('wheel', function (ev) {
    if (!ev.ctrlKey && !ev.metaKey) return;
    if (ev.target.closest('.map__ui')) return;
    ev.preventDefault();
    tween = null;
    zoomAt(ev.clientX, ev.clientY, Math.exp(-ev.deltaY * 0.0026));
  }, { passive: false });

  /* ---------- keyboard ---------- */
  svg.addEventListener('focusin', function (ev) {
    var g = ev.target.closest('.dot');
    if (!g || selected || hovered === g.dataset.id) return;
    hovered = g.dataset.id; paint();
  });
  svg.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    var g = ev.target.closest('.dot');
    if (!g) return;
    ev.preventDefault();
    select(g.dataset.id);
  });
  stage.addEventListener('keydown', function (ev) {
    if (ev.target.closest('input, textarea, select')) return;
    if (ev.key === 'Escape' && selected) { clearSelection(); return; }
    var step = 90 * cam.dist / dFit;
    var moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[ev.key] && !ev.target.closest('.readout')) {
      ev.preventDefault();
      tween = null;
      cam.x += moves[ev.key][0]; cam.z += moves[ev.key][1];
      clampCam(); place();
    } else if (ev.key === '+' || ev.key === '=') { tween = null; zoomCentre(1.4); }
    else if (ev.key === '-' || ev.key === '_') { tween = null; zoomCentre(1 / 1.4); }
  });

  panel.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-close]')) { clearSelection(); return; }
    var b = ev.target.closest('[data-goto]');
    if (!b) return;
    var id = b.getAttribute('data-goto');
    if (!live[byId[id].div] || (byId[id].kind === 'minor' && !showMinors)) {
      live[byId[id].div] = true;
      if (byId[id].kind === 'minor') showMinors = true;
      syncButtons();
    }
    select(id);
  });

  /* ---------- controls ---------- */
  function syncButtons() {
    terrBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', live[b.getAttribute('data-div')] ? 'true' : 'false');
    });
    if (minorBtn) minorBtn.setAttribute('aria-pressed', showMinors ? 'true' : 'false');
  }
  if (minorBtn) {
    minorBtn.addEventListener('click', function () {
      showMinors = !showMinors;
      syncButtons();
      if (selected && byId[selected].kind === 'minor' && !showMinors) clearSelection();
      paint();
    });
  }
  terrBtns.forEach(function (b) {
    b.addEventListener('click', function () {
      var d = b.getAttribute('data-div');
      live[d] = !live[d];
      if (!live.sci && !live.soc && !live.hum) live[d] = true;   /* never blank the map */
      syncButtons();
      if (selected && !live[byId[selected].div]) clearSelection();
      paint();
    });
  });

  /* ---------- find your major: type, pick, fly there ---------- */
  var findList = document.getElementById('find-list');
  var hits = [], active = -1;
  function rank(p, q) {
    var name = plainText(p.name).toLowerCase(), short = plainText(p.short).toLowerCase();
    if (name.indexOf(q) === 0 || short.indexOf(q) === 0) return 0;
    if ((' ' + name).indexOf(' ' + q) !== -1) return 1;
    if (name.indexOf(q) !== -1 || short.indexOf(q) !== -1) return 2;
    if (plainText(p.dept).toLowerCase().indexOf(q) !== -1) return 3;
    return matches(p) ? 4 : -1;                  /* course codes and route text */
  }
  function KIND_ORDER(p) { return { major: 0, joint: 1, conc: 2, minor: 3 }[p.kind]; }
  function openList(open) {
    findList.hidden = !open;
    find.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (!open) { active = -1; find.removeAttribute('aria-activedescendant'); }
  }
  function renderList() {
    var q = find.value.trim().toLowerCase();
    if (!q) { hits = []; openList(false); return; }
    hits = PROGRAMS.map(function (p) { return { p: p, r: rank(p, q) }; })
      .filter(function (o) { return o.r >= 0; })
      .sort(function (a, b) { return a.r - b.r || KIND_ORDER(a.p) - KIND_ORDER(b.p) || plainText(a.p.name).localeCompare(plainText(b.p.name)); })
      .slice(0, 8).map(function (o) { return o.p; });
    active = hits.length ? 0 : -1;
    findList.innerHTML = hits.length ? hits.map(function (p, i) {
      return '<li role="option" id="find-opt-' + i + '" data-id="' + p.id + '" data-div="' + p.div + '"' +
        (i === active ? ' aria-selected="true"' : '') + '><span class="find-list__key"></span>' + p.name +
        '<small>' + KIND_WORD[p.kind] + ' &middot; ' + DIV_WORD[p.div] + '</small></li>';
    }).join('') : '<li class="find-list__none">No program matches that</li>';
    if (active >= 0) find.setAttribute('aria-activedescendant', 'find-opt-' + active);
    openList(true);
  }
  function setActive(i) {
    if (!hits.length) return;
    active = (i + hits.length) % hits.length;
    Array.prototype.forEach.call(findList.children, function (li, j) {
      if (j === active) li.setAttribute('aria-selected', 'true'); else li.removeAttribute('aria-selected');
    });
    find.setAttribute('aria-activedescendant', 'find-opt-' + active);
  }
  function choose(id) {
    var p = byId[id];
    find.value = '';
    query = '';
    openList(false);
    if (!live[p.div] || (p.kind === 'minor' && !showMinors)) { live[p.div] = true; showMinors = true; }
    select(id);
  }
  var findTimer = null;
  find.addEventListener('input', function () {
    renderList();
    clearTimeout(findTimer);
    findTimer = setTimeout(function () {         /* everything that does not match dims */
      query = find.value.trim().toLowerCase();
      paint();
    }, 110);
  });
  find.addEventListener('keydown', function (ev) {
    if (ev.key === 'ArrowDown') { ev.preventDefault(); setActive(active + 1); }
    else if (ev.key === 'ArrowUp') { ev.preventDefault(); setActive(active - 1); }
    else if (ev.key === 'Enter' && hits[active]) { ev.preventDefault(); choose(hits[active].id); }
    else if (ev.key === 'Escape') { openList(false); }
  });
  find.addEventListener('focus', function () { if (find.value.trim()) renderList(); });
  find.addEventListener('blur', function () { setTimeout(function () { openList(false); }, 150); });
  findList.addEventListener('pointerdown', function (ev) {
    var li = ev.target.closest('[data-id]');
    if (li) { ev.preventDefault(); choose(li.dataset.id); }
  });

  document.getElementById('zoom-in').addEventListener('click', function () { tween = null; zoomCentre(1.5); });
  document.getElementById('zoom-out').addEventListener('click', function () { tween = null; zoomCentre(1 / 1.5); });

  if (resetBtn) resetBtn.addEventListener('click', function () {
    selected = null; hovered = null; query = '';
    find.value = '';
    live = { sci: true, soc: true, hum: true };
    showMinors = true;
    syncButtons();
    panel.hidden = true;
    readout.innerHTML = '';
    writeUrl(null);
    paint();
    overview(900);
  });

  /* ---------- go ---------- */
  new ResizeObserver(resize).observe(stage);
  resize();
  syncButtons();
  paint();
  paintProgress();
  API.onChange(function () { paintProgress(); if (selected) renderReadout(selected); });
  API.focus = function (id) { if (byId[id]) select(id); };

  /* ?p=<id> opens straight to a program */
  var want = null;
  try { want = new URLSearchParams(location.search).get('p'); } catch (e) {}
  if (want && !byId[want]) { writeUrl(null); want = null; }

  /* The arrival: the first time the map is properly in view it eases in a little
     closer, onto the whole chart or onto the program the link named. */
  function enter() {
    if (entered) return;
    entered = true;
    stage.classList.add('entered');
    overview(900);
    if (want) setTimeout(function () { select(want); }, reduceMotion.matches ? 0 : 700);
  }
  Object.assign(cam, fitView());
  if (!reduceMotion.matches) cam.dist *= 1.12;
  place();
  if (want) { panel.hidden = false; renderReadout(want); selected = want; paint(); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es, obs) {
      if (es.some(function (e) { return e.isIntersecting; })) { obs.disconnect(); enter(); }
    }, { threshold: 0.35 }).observe(stage);
  } else enter();
  /* a background tab never intersects; the map must still arrive */
  if (document.hidden) enter();

  requestAnimationFrame(frame);
})();
