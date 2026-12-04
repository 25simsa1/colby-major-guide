/* ColbyMajorGuide: the map. Layout, a three.js world, and interaction.
 * Layout is deterministic: no Math.random anywhere, so the chart is identical on
 * every load and the composition can be judged rather than re-rolled. The layout
 * is worked out on a flat 1600 x 1150 plate exactly as before; three.js then lays
 * that plate on a table and hangs a camera over it. Names and hit targets stay
 * real HTML buttons pinned to the projected positions, so text is crisp and Tab,
 * Enter and screen readers keep working. */

import * as THREE from 'three';
import { FLOW_GLSL } from './flow.js';

(function () {
  'use strict';

  var VW = 1600, VH = 1150;
  var PAD_X = 74, PAD_Y = 78;
  var Y_SPREAD = 1.10;
  var FS = 19;                 /* label size in plate units */
  var CHAR_W = FS * 0.46;      /* Archivo at wdth 84 */
  var GOLDEN = 2.399963229728653;

  var API = window.CMG;
  var byId = API.byId;
  var stage = document.getElementById('map');
  var canvas = document.getElementById('map-gl');
  var labelsEl = document.getElementById('map-labels');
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

  /* ================= the world =================
   * One plate unit is one world unit. x runs east, z runs south (the plate's y),
   * y is height above the table. */
  var renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
    renderer.setClearColor(0x000000, 0);   /* clear, so the drifting sky in CSS shows through */
  } catch (e) {
    stage.classList.add('no-gl');     /* the index of programs carries everything */
    return;
  }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));

  /* the palette lives in CSS as oklch; let the browser resolve it to sRGB */
  var probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  function css(name) {
    var v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = '#000';
    probe.fillStyle = v;
    probe.fillRect(0, 0, 1, 1);
    var d = probe.getImageData(0, 0, 1, 1).data;
    return new THREE.Color().setRGB(d[0] / 255, d[1] / 255, d[2] / 255, THREE.SRGBColorSpace);
  }
  var WHITE = new THREE.Color(1, 1, 1);
  /* the ground is flow.js's Colby Blue ink, so the galaxies borrow its crest blue:
     each division keeps its own hue, pulled a third of the way into the same family */
  function srgb(r, g, b) { return new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace); }
  var CREST = srgb(0.235, 0.529, 0.937), DEEP = srgb(0.020, 0.043, 0.098);
  function bright(c) { return c.clone().lerp(CREST, 0.34).lerp(WHITE, 0.16).multiplyScalar(1.3); }
  var COL = {
    sky: DEEP, edge: css('--edge').lerp(CREST, 0.45), accent: css('--flow-accent'),
    sci: bright(css('--terr-sci')), soc: bright(css('--terr-soc')), hum: bright(css('--terr-hum'))
  };

  var scene = new THREE.Scene();
  scene.fog = new THREE.Fog(COL.sky, 3200, 9000);   /* the far field fades into the dark */
  var camera = new THREE.PerspectiveCamera(32, 1, 10, 20000);

  function flat(geo, y) { geo.rotateX(-Math.PI / 2); geo.translate(0, y, 0); return geo; }
  function P(x, y, h) { return new THREE.Vector3(x - VW / 2, h || 0, y - VH / 2); }

  /* Still no Math.random: a seeded generator, so the sky is the same on every load. */
  var seed = 0x5eed;
  function rnd() {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function gauss() { return (rnd() + rnd() + rnd() - 1.5) / 1.5; }

  /* one soft round glow, reused by every star, dust grain and galaxy core */
  var glowTex = (function () {
    var c = document.createElement('canvas'); c.width = c.height = 128;
    var g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.75)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    var t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  function glow(color, opacity) {
    return new THREE.SpriteMaterial({ map: glowTex, color: color, transparent: true, opacity: opacity,
      blending: THREE.AdditiveBlending, depthWrite: false });
  }
  function dust(positions, colors, size, opacity) {
    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: size, map: glowTex, vertexColors: true,
      transparent: true, opacity: opacity, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true }));
  }

  /* the ground: the hero's moving ink field, laid flat under the galaxies so it sits
     in the same perspective as the map and tilts, pans and zooms with it */
  var SKY = 6;                                   /* plate widths across */
  var skyMat = new THREE.ShaderMaterial({
    uniforms: { uT: { value: 12 } },
    vertexShader: 'varying vec2 vUv;\nvoid main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: ['precision highp float;', 'uniform float uT;', 'varying vec2 vUv;', FLOW_GLSL,
      'void main(){',
      /* about the hero's grain: one plate height spans roughly what the hero shows */
      '  vec2 p = vec2(vUv.x * ' + (VW / VH).toFixed(4) + ', vUv.y) * ' + (SKY * 3.0).toFixed(1) + ';',
      '  vec3 col = flowColour(p, uT * 0.055) * 0.5;',        /* darker, so the stars carry the light */
      '  col *= smoothstep(0.5, 0.22, length(vUv - 0.5));',  /* fades out before its edges */
      '  gl_FragColor = vec4(col, 1.0);',
      '}'].join('\n'),
    depthWrite: false
  });
  var sky = new THREE.Mesh(flat(new THREE.PlaneGeometry(VW * SKY, VH * SKY), -60), skyMat);
  sky.renderOrder = -1;
  scene.add(sky);

  /* the far field: faint stars scattered just above the ground, for depth as you fly */
  (function () {
    var pos = [], col = [];
    for (var i = 0; i < 4200; i++) {
      pos.push((rnd() - 0.5) * VW * 5, -20 - rnd() * 34, (rnd() - 0.5) * VH * 5);
      var b = 0.35 + rnd() * 0.65, tint = rnd();
      col.push(b * (tint > 0.8 ? 0.8 : 1), b * 0.92, b * (tint < 0.3 ? 0.8 : 1));
    }
    scene.add(dust(pos, col, 4, 0.8));
  })();

  /* each division is a small galaxy: a bright core, two spiral arms of dust swept
     through its programs, and a haze of stars clinging to every program */
  var TD = 0;
  var terrObjs = {};
  territories.forEach(function (t, ti) {
    var members = nodes.filter(function (n) { return n.div === t.div; });
    var cx = 0, cz = 0;
    members.forEach(function (n) { cx += n.cx; cz += n.cy; });
    cx /= members.length; cz /= members.length;
    var sx = 0, sz = 0;
    members.forEach(function (n) { sx = Math.max(sx, Math.abs(n.cx - cx)); sz = Math.max(sz, Math.abs(n.cy - cz)); });
    sx *= 1.3; sz *= 1.18;

    var c = COL[t.div], pos = [], col = [], i, k;
    var spin = ti % 2 ? -1 : 1;
    for (i = 0; i < 9000; i++) {
      var u = rnd(), r = Math.pow(u, 0.75);
      var arm = rnd() < 0.5 ? 0 : Math.PI;
      var th = spin * (arm + r * 4.2) + gauss() * (0.25 + 0.35 * (1 - r));
      pos.push(cx - VW / 2 + Math.cos(th) * r * sx, gauss() * 14 * (1 - r) - 2, cz - VH / 2 + Math.sin(th) * r * sz);
      var b = (0.35 + rnd() * 0.65) * (1 - r * 0.55);
      var w = rnd() * 0.5 * (1 - r);                   /* whiter toward the core */
      col.push((c.r * (1 - w) + w) * b, (c.g * (1 - w) + w) * b, (c.b * (1 - w) + w) * b);
    }
    members.forEach(function (n) {
      for (k = 0; k < 70; k++) {
        pos.push(n.cx - VW / 2 + gauss() * n.r * 3.4, gauss() * 6, n.cy - VH / 2 + gauss() * n.r * 3.4);
        var bb = 0.4 + rnd() * 0.6;
        col.push(c.r * bb, c.g * bb, c.b * bb);
      }
    });
    var grp = new THREE.Group();
    grp.add(dust(pos, col, 11, 0.85));
    var core = new THREE.Sprite(glow(c.clone().lerp(WHITE, 0.25), 0.4));
    core.scale.set(Math.min(sx, sz) * 1.6, Math.min(sx, sz) * 1.6, 1);
    core.position.set(cx - VW / 2, -4, cz - VH / 2);
    var haze = new THREE.Sprite(glow(c, 0.16));
    haze.scale.set(Math.max(sx, sz) * 2.6, Math.max(sx, sz) * 2.6, 1);
    haze.position.copy(core.position);
    grp.add(haze, core);
    scene.add(grp);
    terrObjs[t.div] = grp;
  });

  /* programs: stars, brighter and larger the more programs they share requirements with */
  nodes.forEach(function (n) {
    var c = COL[n.div], grp = new THREE.Group(), mats = [];
    function track(m) { mats.push({ m: m, base: m.opacity }); return m; }
    var minor = n.kind === 'minor';
    n.top = 0;
    var halo = new THREE.Sprite(track(glow(c, minor ? 0.45 : 0.7)));
    halo.scale.set(n.r * (minor ? 4.5 : 6.5), n.r * (minor ? 4.5 : 6.5), 1);
    var core = new THREE.Sprite(track(glow(minor ? c : c.clone().lerp(WHITE, 0.4), 1)));
    core.scale.set(n.r * (minor ? 1.4 : 2.2), n.r * (minor ? 1.4 : 2.2), 1);
    grp.add(halo, core);
    n.paint = { halo: halo.material, core: core.material, haloCol: c, coreCol: core.material.color.clone() };
    if (minor || n.kind === 'conc' || n.kind === 'joint') {
      /* an orbit ring: minors and concentrations circle the programs they belong to */
      var ring = new THREE.Mesh(flat(new THREE.RingGeometry(n.r + 2.4, n.r + 3.4, 64), 0),
        track(new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending, depthWrite: false })));
      grp.add(ring);
    }
    n.halo = new THREE.Mesh(flat(new THREE.RingGeometry(n.r + 7, n.r + 8.6, 64), 0.2),
      new THREE.MeshBasicMaterial({ color: COL.accent, transparent: true, opacity: 0.95, side: THREE.DoubleSide, depthWrite: false }));
    n.halo.visible = false;
    grp.add(n.halo);
    grp.position.set(n.cx - VW / 2, 0, n.cy - VH / 2);
    n.color = c;
    n.mats = mats;
    n.obj = grp;
    scene.add(grp);
  });

  /* links: faint light-paths arcing between stars; longer ones arc higher */
  links.forEach(function (e) {
    var n = nodeById[e.a], m = nodeById[e.b];
    var a = P(n.cx, n.cy, 0), b = P(m.cx, m.cy, 0);
    var len = a.distanceTo(b);
    var mid = a.clone().add(b).multiplyScalar(0.5);
    mid.x += (m.cy - n.cy) * 0.09;
    mid.y = len * (e.tether ? 0.06 : 0.16);
    var pts = new THREE.QuadraticBezierCurve3(a, mid, b).getPoints(28);
    var geo = new THREE.BufferGeometry().setFromPoints(pts);
    var color = e.tether ? COL[byId[e.a].div] : COL.edge;
    var base = e.tether ? 0.5 : e.cross ? 0.16 : 0.22;
    var opts = { color: color, transparent: true, opacity: base, blending: THREE.AdditiveBlending, depthWrite: false };
    var matl = e.cross
      ? new THREE.LineDashedMaterial(Object.assign({ dashSize: 6, gapSize: 5 }, opts))
      : new THREE.LineBasicMaterial(opts);
    e.obj = e.cross ? new THREE.Line(geo, matl).computeLineDistances() : new THREE.Line(geo, matl);
    e.color = color;
    e.base = base;
    scene.add(e.obj);
  });

  /* ---------- labels and hit targets: real buttons over the canvas ---------- */
  nodes.forEach(function (n) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'dot';
    b.dataset.id = n.id; b.dataset.div = n.div; b.dataset.kind = n.kind;
    b.setAttribute('aria-label', plainText(n.prog.name) + ', ' + KIND_WORD[n.kind] + ', ' + DIV_WORD[n.div] +
                   '. ' + n.deg + ' connected programs.');
    var s = document.createElement('span');
    s.className = 'dot__name';
    s.textContent = n.text;
    s.dataset.anchor = n.anchor;
    b.appendChild(s);
    labelsEl.appendChild(b);
    n.btn = b; n.label = s;
  });
  /* hubs first in tab order: the same order they claimed their label slots */
  byDegree.forEach(function (n) { labelsEl.appendChild(n.btn); });
  var terrLabels = territories.map(function (t) {
    var s = document.createElement('span');
    s.className = 'terr-name';
    s.dataset.div = t.div;
    s.textContent = t.label;
    s.setAttribute('aria-hidden', 'true');
    labelsEl.insertBefore(s, labelsEl.firstChild);
    return { t: t, el: s };
  });

  /* ================= camera =================
   * A target on the plate, a distance, a pitch away from straight down and a yaw.
   * The resting view is nearly overhead with a slight tilt, like looking down from
   * a plane; the entrance starts high and banked and settles into it. */
  var FOV = 32, TAN = Math.tan(FOV * Math.PI / 360);
  var REST_PITCH = Math.PI / 4;           /* 45 degrees off straight down */
  var cam = { x: 0, z: 40, dist: 4000, pitch: 0.08, yaw: 0.9 };   /* the descent starts overhead and banks in */
  var W = 1, H = 1, dFit = 2000;
  var dirty = true, entered = false, tween = null;

  function place() {
    var s = Math.sin(cam.pitch);
    camera.position.set(cam.x + cam.dist * s * Math.sin(cam.yaw), cam.dist * Math.cos(cam.pitch),
                        cam.z + cam.dist * s * Math.cos(cam.yaw));
    camera.lookAt(cam.x, 0, cam.z);
    camera.updateMatrixWorld();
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
    renderer.setSize(W, H, false);
    camera.aspect = W / H;
    camera.updateProjectionMatrix();
    /* fit the plate under the glass bars at the top and bottom of the window */
    var usable = Math.max(0.4, (H - 170) / H);
    dFit = Math.max(VH * 1.04 / (2 * TAN * usable), VW * 1.04 / (2 * TAN * camera.aspect));
    if (entered && !tween) clampCam();
    place();
  }

  var ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  var groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function groundAt(clientX, clientY) {
    var r = canvas.getBoundingClientRect(), hit = new THREE.Vector3();
    ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    return ray.ray.intersectPlane(groundPlane, hit) ? hit : null;
  }

  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function flyTo(goal, ms) {
    if (reduceMotion.matches || !ms) { Object.assign(cam, goal); clampCam(); place(); tween = null; return; }
    var from = { x: cam.x, z: cam.z, dist: cam.dist, pitch: cam.pitch, yaw: cam.yaw };
    tween = { from: from, goal: Object.assign({}, from, goal), t0: performance.now(), ms: ms };
  }
  function stepTween(now) {
    var t = Math.min(1, (now - tween.t0) / tween.ms), k = ease(t);
    for (var key in tween.goal) cam[key] = tween.from[key] + (tween.goal[key] - tween.from[key]) * k;
    place();
    if (t >= 1) tween = null;
  }
  /* the resting view fills the window with the plate, edge to edge, rather than
     framing all of it: the map is for flying over, and the corners are a drag away */
  /* The resting view shows every program at once, names included, below the search
     bar. The tilt makes the plate a trapezoid, so this is measured, not formula'd:
     step the camera back until every star and its name land inside the window,
     then slide it so the whole cloud sits in the middle of what is left. */
  var FIT = { top: 96, left: 20, right: 84, bottom: 150 };  /* clear of the search bar, key and zoom buttons */
  function fits() {
    var ok = true;
    nodes.forEach(function (n) {
      if (!ok || !onChart(n)) return;
      project(n.cx, n.cy, 0, pa);
      project(n.cx + 10, n.cy, 0, pb);
      var s = Math.hypot(pb.x - pa.x, pb.y - pa.y) / 10;
      /* the name as placeLabels will draw it: same font size, same side of the star */
      var fs = Math.max(10, Math.min(22, FS * s * 0.84)), w = n.tw / FS * fs;
      var lx = pa.x + (n.lx - n.cx) * s;
      var x0 = n.anchor === 'start' ? lx : n.anchor === 'end' ? lx - w : lx - w / 2;
      var y = pa.y + (n.ly - n.cy) * s;
      if (pa.z > 1 || Math.min(x0, pa.x - n.r * s) < FIT.left || Math.max(x0 + w, pa.x + n.r * s) > W - FIT.right ||
          Math.min(pa.y, y - fs) < FIT.top || Math.max(pa.y, y) > H - FIT.bottom) ok = false;
    });
    return ok;
  }
  function fitView() {
    var save = Object.assign({}, cam), d, z = 0, pass, k;
    for (pass = 0; pass < 2; pass++) {
      cam.x = 0; cam.z = z; cam.pitch = REST_PITCH; cam.yaw = 0;
      for (d = dFit * 0.3, k = 0; k < 90; k++, d *= 1.04) { cam.dist = d; place(); if (fits()) break; }
      /* centre the cloud vertically in the space under the search bar */
      var lo = Infinity, hi = -Infinity;
      nodes.forEach(function (n) { project(n.cx, n.cy, 0, pa); lo = Math.min(lo, pa.y); hi = Math.max(hi, pa.y); });
      var want = (FIT.top + H - FIT.bottom) / 2, perPx = 2 * d * TAN / H;
      z += ((lo + hi) / 2 - want) * perPx * 1.3;
    }
    var out = { x: 0, z: cam.z, dist: d, pitch: REST_PITCH, yaw: 0 };
    Object.assign(cam, save); place();
    restD = d;
    return out;
  }
  var restD = 2000;
  function overview(ms) { flyTo(fitView(), ms); }

  /* bring a program to the middle of what the panel leaves visible */
  function flyToNode(id) {
    var n = nodeById[id];
    var dist = Math.min(cam.dist, dFit * 0.55);
    var perPx = 2 * dist * TAN / H;
    var open = panel && !panel.hidden ? panel.getBoundingClientRect().width : 0;
    var shift = W > 780 ? open / 2 * perPx : 0;
    var down = W > 780 ? 0 : H * 0.22 * perPx;        /* bottom sheet on phones */
    flyTo({ x: n.cx - VW / 2 + shift, z: n.cy - VH / 2 + down, dist: dist, pitch: REST_PITCH, yaw: 0 }, 1100);
  }

  /* ---------- projection of labels ---------- */
  var v3 = new THREE.Vector3();
  function project(x, y, h, out) {
    v3.set(x - VW / 2, h, y - VH / 2).project(camera);
    out.x = (v3.x + 1) / 2 * W; out.y = (1 - v3.y) / 2 * H; out.z = v3.z;
    return out;
  }
  var pa = {}, pb = {};
  var ANCHOR = { start: '0%', middle: '-50%', end: '-100%' };
  var LABEL_ZOOM = 1.45;     /* below this, 39 minor names are just noise */
  function placeLabels() {
    var k = restD / cam.dist;
    stage.classList.toggle('is-close', k >= LABEL_ZOOM);
    stage.classList.toggle('is-far', k < 0.62);
    if (zoomNote) zoomNote.hidden = k >= LABEL_ZOOM;
    nodes.forEach(function (n) {
      if (n.btn.hidden) return;
      project(n.cx, n.cy, n.top, pa);
      project(n.cx + 10, n.cy, n.top, pb);
      var s = Math.hypot(pb.x - pa.x, pb.y - pa.y) / 10;
      var size = Math.max(24, 2 * (n.r + 5) * s);
      var b = n.btn.style;
      b.transform = 'translate(' + (pa.x - size / 2).toFixed(1) + 'px,' + (pa.y - size / 2).toFixed(1) + 'px)';
      b.width = b.height = size.toFixed(1) + 'px';
      b.visibility = pa.z > 1 ? 'hidden' : '';
      var fs = Math.max(10, Math.min(22, FS * s * 0.84));
      n.label.style.fontSize = fs.toFixed(1) + 'px';
      /* (lx, ly) is the text baseline at its anchor, as the layout placed it */
      n.label.style.transform = 'translate(' + ((n.lx - n.cx) * s).toFixed(1) + 'px,' +
                                 ((n.ly - n.cy) * s).toFixed(1) + 'px) translate(' + ANCHOR[n.anchor] + ',-80%)';
    });
    terrLabels.forEach(function (o) {
      project(o.t.lx, o.t.ly, TD, pa);
      project(o.t.lx + 10, o.t.ly, TD, pb);
      var s = Math.hypot(pb.x - pa.x, pb.y - pa.y) / 10;
      o.el.style.transform = 'translate(' + pa.x.toFixed(1) + 'px,' + pa.y.toFixed(1) + 'px)';
      o.el.style.fontSize = Math.max(11, o.t.size * s).toFixed(1) + 'px';
    });
  }

  var skyOn = false, skyT0 = 0, skyLast = 0;      /* skyOn: the map is on screen */
  function frame(now) {
    requestAnimationFrame(frame);
    if (tween) stepTween(now);
    /* 30fps is plenty for something this slow, and only while the map is in view */
    if (skyOn && !document.hidden && !reduceMotion.matches && now - skyLast > 33) {
      if (!skyT0) skyT0 = now - 12000;
      skyMat.uniforms.uT.value = (now - skyT0) / 1000;
      skyLast = now;
      dirty = true;
    }
    if (!dirty) return;
    dirty = false;
    renderer.render(scene, camera);
    placeLabels();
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
      var on = onChart(n);
      var isLive = focus === n.id;
      var near = !!(focus && !isLive && neighbours[focus][n.id]);
      var mute = (focus ? (!isLive && !near) : false) || (!!query && !visible(n));
      n.obj.visible = on;
      n.btn.hidden = !on;
      n.btn.classList.toggle('is-live', isLive);
      n.btn.classList.toggle('is-near', near);
      n.btn.classList.toggle('is-mute', mute);
      n.halo.visible = isLive;
      /* the chosen program burns in the accent colour */
      n.paint.halo.color.copy(isLive ? COL.accent : n.paint.haloCol);
      n.paint.core.color.copy(isLive ? WHITE : n.paint.coreCol);
      n.mats.forEach(function (o) { o.m.opacity = o.base * (mute ? 0.22 : 1); });
    });
    links.forEach(function (e) {
      var na = nodeById[e.a], nb = nodeById[e.b];
      e.obj.visible = onChart(na) && onChart(nb);
      var lit = !!focus && (e.a === focus || e.b === focus);
      var mute = (!!focus && !lit) || (!!query && !(visible(na) && visible(nb)));
      e.obj.material.color.copy(lit ? COL.accent : e.color);
      e.obj.material.opacity = lit ? 1 : mute ? 0.04 : e.base;
    });
    BANDS.forEach(function (b) { terrObjs[b.div].visible = live[b.div]; });
    terrLabels.forEach(function (o) { o.el.hidden = !live[o.t.div]; });
    dirty = true;
  }

  /* progress: a ring around each pillar top, as far round as the route is done */
  function paintProgress() {
    nodes.forEach(function (n) {
      var pr = API.progressOf(n.id);
      if (n.prog3) { n.obj.remove(n.prog3); n.prog3.geometry.dispose(); n.prog3 = null; }
      if (!pr.total || !pr.done) return;
      var frac = Math.min(1, pr.done / pr.total);
      var geo = flat(new THREE.RingGeometry(n.r + 3, n.r + 5.6, 64, 1,
        Math.PI / 2 - frac * Math.PI * 2, frac * Math.PI * 2), n.top + 0.25);
      n.prog3 = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COL.accent, side: THREE.DoubleSide, transparent: true, depthWrite: false }));
      n.obj.add(n.prog3);
    });
    if (takenN) { takenN.textContent = API.takenCount(); takenN.dataset.any = API.takenCount() ? 'yes' : 'no'; }
    dirty = true;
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
    if (was && nodeById[was].btn && panel.contains(document.activeElement)) nodeById[was].btn.focus({ preventScroll: true });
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
    var r = canvas.getBoundingClientRect();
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
  labelsEl.addEventListener('focusin', function (ev) {
    var g = ev.target.closest('.dot');
    if (!g || selected || hovered === g.dataset.id) return;
    hovered = g.dataset.id; paint();
  });
  labelsEl.addEventListener('keydown', function (ev) {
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

  /* The descent: the first time the map is properly in view, drop from altitude
     onto the plate, or onto the program the link named. */
  function enter() {
    if (entered) return;
    entered = true;
    stage.classList.add('entered');
    overview(2600);
    if (want) setTimeout(function () { select(want); }, reduceMotion.matches ? 0 : 2000);
  }
  if (reduceMotion.matches) { Object.assign(cam, fitView()); place(); }
  else { cam.dist = dFit * 3.4; place(); }
  if (want) { panel.hidden = false; renderReadout(want); selected = want; paint(); }
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es, obs) {
      if (es.some(function (e) { return e.isIntersecting; })) { obs.disconnect(); enter(); }
    }, { threshold: 0.35 }).observe(stage);
  } else enter();
  /* a background tab never intersects; the map must still arrive */
  if (document.hidden) enter();

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (es) { skyOn = es[0].isIntersecting; }, { threshold: 0 }).observe(stage);
  } else skyOn = true;

  requestAnimationFrame(frame);
})();
