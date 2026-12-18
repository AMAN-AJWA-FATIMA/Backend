/**
 * Tiny helper shared by the tutor modules so each file works both in the
 * browser (classic <script>, everything hung off `window.TutorLipSync`) and in
 * Node (`require`, used by the automated lip-sync tests).
 */
(function (root) {
  "use strict";

  root.__tutorModule = function define(name, deps, factory) {
    const isNode = typeof module === "object" && module.exports;
    const namespace = (root.TutorLipSync = root.TutorLipSync || {});
    const resolved = deps.map((dep) =>
      isNode ? require("./" + dep + ".js") : namespace[dep]
    );
    const api = factory.apply(null, resolved);

    // Node callers export the result themselves (see the end of each module).
    if (!isNode) namespace[name] = api;
    return api;
  };
})(typeof self !== "undefined" ? self : globalThis);
