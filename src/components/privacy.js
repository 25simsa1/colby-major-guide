/* ColbyMajorGuide: the privacy page's "Delete my saved data" button. */
(function () {
  'use strict';
  var btn = document.getElementById('wipe'), out = document.getElementById('wipe-out');
  if (!btn) return;
  btn.addEventListener('click', function () {
    var n = 0;
    try {
      /* every key this site writes starts with this prefix (core.js, plan.js, planner.js) */
      Object.keys(localStorage).forEach(function (k) {
        if (k.indexOf('colbymajorguide.') === 0) { localStorage.removeItem(k); n++; }
      });
      out.textContent = n ? 'Done. Everything this site saved in this browser is deleted.' : 'Nothing was saved in this browser.';
    } catch (e) {
      out.textContent = 'Your browser blocked access to its storage, so nothing could be saved here in the first place.';
    }
  });
})();
