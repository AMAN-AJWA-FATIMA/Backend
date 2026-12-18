/**
 * Facial expressions for the tutor SVG avatar.
 *
 * One table is shared by the student tutor and the admin gesture preview.
 * The values are the original hand-tuned brow / eye / mouth shapes of
 * `assets/student_tutor_avatar.svg`; `line` describes the same mouth as
 * numbers so the viseme mouth can keep the emotion's corners while speaking.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("expressions", [], function () {
    const EXPRESSIONS = ["smile", "worry", "angry", "thinking", "listening"];

    const FACES = {
      smile: {
        leftBrow: "M257 213 Q286 194 317 210",
        rightBrow: "M402 210 Q432 194 462 213",
        eye: [16, 21],
        mouth: "M319 331 Q357 360 399 331",
        line: { cx: 359, cornerY: 331, hw: 40, curve: 14.5 },
      },
      worry: {
        leftBrow: "M257 207 Q286 224 317 210",
        rightBrow: "M402 210 Q432 224 462 207",
        eye: [13, 17],
        mouth: "M319 350 Q357 319 399 350",
        line: { cx: 359, cornerY: 350, hw: 40, curve: -15.5 },
      },
      angry: {
        leftBrow: "M257 222 Q286 194 317 204",
        rightBrow: "M402 204 Q432 194 462 222",
        eye: [16, 12],
        mouth: "M319 345 Q357 333 399 345",
        line: { cx: 359, cornerY: 345, hw: 40, curve: -6 },
      },
      thinking: {
        leftBrow: "M257 207 Q286 188 317 205",
        rightBrow: "M402 216 Q432 216 462 213",
        eye: [12, 17],
        mouth: "M339 340 Q357 328 380 338",
        line: { cx: 359.5, cornerY: 339, hw: 20.5, curve: -5.5 },
      },
      listening: {
        leftBrow: "M257 205 Q286 188 317 205",
        rightBrow: "M402 205 Q432 188 462 205",
        eye: [16, 23],
        mouth: "M339 340 Q357 348 375 340",
        line: { cx: 357, cornerY: 340, hw: 18, curve: 4 },
      },
    };

    /** Fall back to "smile" for anything that is not a known expression. */
    function normaliseExpression(name) {
      return EXPRESSIONS.includes(name) ? name : "smile";
    }

    /**
     * Mouth centre line used while speaking. Small resting mouths
     * (thinking / listening) are widened so spoken shapes stay readable,
     * but the emotion's corner height and curve are kept.
     */
    function speakingFace(name) {
      const line = FACES[normaliseExpression(name)].line;
      return {
        cx: 358,
        cornerY: line.cornerY,
        hw: Math.max(line.hw, 34),
        curve: line.curve,
      };
    }

    /** Move the avatar's brows, eyes and resting mouth to an expression. */
    function applyExpression(svg, name) {
      const selected = normaliseExpression(name);
      const face = FACES[selected];
      const find = (selector) => svg.querySelector(selector);

      const leftBrow = find(".brow.left") || find('path[d^="M257 213"]');
      const rightBrow = find(".brow.right") || find('path[d^="M402 210"]');
      const leftEye = find('ellipse[cx="293"]');
      const rightEye = find('ellipse[cx="423"]');
      const mouth = find("#mouth-smile");
      const skin = find('path.skin[d^="M230 170"]');

      leftBrow && leftBrow.classList.add("brow", "left");
      rightBrow && rightBrow.classList.add("brow", "right");
      leftEye && leftEye.classList.add("eye", "left");
      rightEye && rightEye.classList.add("eye", "right");
      mouth && mouth.classList.add("mouth-shape");

      svg.dataset.expression = selected;
      skin && skin.classList.toggle("face-angry", selected === "angry");

      leftBrow && leftBrow.setAttribute("d", face.leftBrow);
      rightBrow && rightBrow.setAttribute("d", face.rightBrow);

      for (const eye of [leftEye, rightEye]) {
        if (!eye) continue;
        eye.setAttribute("rx", face.eye[0]);
        eye.setAttribute("ry", face.eye[1]);
      }

      mouth && mouth.setAttribute("d", face.mouth);
      return selected;
    }

    return { EXPRESSIONS, FACES, normaliseExpression, speakingFace, applyExpression };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
