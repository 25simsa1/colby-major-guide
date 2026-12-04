/* ColbyMajorGuide: which all-College requirements a list of courses settles.
 * Pure: codes in, requirements out, from the designations the catalogue prints
 * (src/designations.js). AP placements and credit by exam are left out: the
 * catalogue says they "may" count toward certain areas, which is the registrar's
 * call, not something a course number can settle. */

import { DESIGNATIONS } from '../designations.js';

/* "AR 101W" is listed as itself; a route's "AR 101" falls back to the base number */
export function tagsOf(code) {
  var hit = DESIGNATIONS[code] || DESIGNATIONS[code.replace(/^([A-Z]{2,3} \d{3})[A-Z]+$/, '$1')];
  return hit ? hit.split(' ') : [];
}

var CHECK = { A: 'A', H: 'H', L: 'L', Q: 'Q', S: 'S', U: 'divU', I: 'divI', W1: 'W1' };

/* -> { reqs: { A: true, N: 2, Nlab: true, ... }, from: { A: ['MU 111'], ... } } */
export function areasFrom(codes) {
  var reqs = {}, from = {};
  function credit(key, code) { (from[key] || (from[key] = [])).push(code); }
  codes.forEach(function (code) {
    var tags = tagsOf(code);
    tags.forEach(function (t) {
      if (CHECK[t]) { reqs[CHECK[t]] = true; credit(CHECK[t], code); }
    });
    if (tags.indexOf('N') !== -1) {
      reqs.N = (reqs.N || 0) + 1; credit('N', code);
      if (tags.indexOf('Lb') !== -1) { reqs.Nlab = true; credit('Nlab', code); }
    }
  });
  return { reqs: reqs, from: from };
}
