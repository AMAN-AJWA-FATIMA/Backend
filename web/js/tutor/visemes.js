/**
 * Viseme mouth shapes and the geometry that draws them.
 *
 * Each of the 13 visemes sent by the server (see app/services/visemes.py) is a
 * small set of numbers. Neighbouring shapes are blended number by number, so
 * the mouth glides between sounds instead of snapping. `geometry()` turns the
 * blended numbers into SVG path data: lip outline, mouth cavity, teeth, tongue.
 *
 * Reference mouth: 80 px wide (half width 40), matching the tutor SVG.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("visemes", [], function () {
    const VISEMES = [
      "REST", "MBP", "FV", "TH", "AA", "EH", "IH",
      "OH", "UW", "SH", "SZ", "TDN", "KG", "NEUT",
    ];

    // open: mouth opening in px | width: relative width | round: lip rounding
    // up/low: visible upper/lower teeth | tongue: tongue size, tongueUp: raised
    // tuck: lower lip tucked under upper teeth | press: lips pressed together
    const SHAPES = {
      REST: { open: 0,  width: 1.0,  round: 0,    up: 0,   low: 0,   tongue: 0,    tongueUp: 0,   tuck: 0, press: 0 },
      MBP:  { open: 0,  width: 0.96, round: 0,    up: 0,   low: 0,   tongue: 0,    tongueUp: 0,   tuck: 0, press: 1 },
      FV:   { open: 8,  width: 1.0,  round: 0,    up: 1,   low: 0,   tongue: 0,    tongueUp: 0,   tuck: 1, press: 0 },
      TH:   { open: 9,  width: 0.98, round: 0,    up: 1,   low: 0.5, tongue: 1,    tongueUp: 1,   tuck: 0, press: 0 },
      AA:   { open: 30, width: 1.0,  round: 0.05, up: 0.45, low: 0.2, tongue: 0.55, tongueUp: 0,   tuck: 0, press: 0 },
      EH:   { open: 20, width: 1.08, round: 0,    up: 0.8, low: 0.4, tongue: 0.5,  tongueUp: 0,   tuck: 0, press: 0 },
      IH:   { open: 11, width: 1.16, round: 0,    up: 1,   low: 0.7, tongue: 0.3,  tongueUp: 0,   tuck: 0, press: 0 },
      OH:   { open: 22, width: 0.74, round: 0.85, up: 0.2, low: 0,   tongue: 0.4,  tongueUp: 0,   tuck: 0, press: 0 },
      UW:   { open: 11, width: 0.56, round: 1,    up: 0,   low: 0,   tongue: 0.3,  tongueUp: 0,   tuck: 0, press: 0 },
      SH:   { open: 11, width: 0.72, round: 0.7,  up: 0.8, low: 0.6, tongue: 0.2,  tongueUp: 0,   tuck: 0, press: 0 },
      SZ:   { open: 7,  width: 1.1,  round: 0,    up: 1,   low: 0.9, tongue: 0.1,  tongueUp: 0,   tuck: 0, press: 0 },
      TDN:  { open: 12, width: 1.0,  round: 0,    up: 0.9, low: 0.2, tongue: 1,    tongueUp: 0.8, tuck: 0, press: 0 },
      KG:   { open: 14, width: 0.96, round: 0,    up: 0.3, low: 0,   tongue: 0.7,  tongueUp: 0,   tuck: 0, press: 0 },
      NEUT: { open: 15, width: 0.96, round: 0.1,  up: 0.4, low: 0.1, tongue: 0.45, tongueUp: 0,   tuck: 0, press: 0 },
    };

    const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
    const smoothstep = (t) => {
      const x = clamp(t, 0, 1);
      return x * x * (3 - 2 * x);
    };
    const round2 = (n) => Math.round(n * 100) / 100;

    /** Shape parameters for a viseme name (unknown names become REST). */
    function shapeFor(name) {
      return SHAPES[name] || SHAPES.REST;
    }

    /** Linear blend of two parameter sets; `t` is 0 (a) .. 1 (b). */
    function blend(a, b, t) {
      const out = {};
      for (const key of Object.keys(SHAPES.REST)) {
        out[key] = a[key] + (b[key] - a[key]) * t;
      }
      return out;
    }

    /**
     * SVG drawing data for one frame.
     *
     * @param params  blended shape parameters
     * @param face    {cx, cornerY, hw, curve[, strokeScale]} - the emotion's mouth line
     * @param energy  0..1 loudness of the audio at this instant
     */
    function geometry(params, face, energy) {
      const scale = face.hw / 40;
      const loudness = 0.55 + 0.45 * clamp(energy === undefined ? 1 : energy, 0, 1);
      const open = params.open * scale * loudness;

      const halfWidth = face.hw * params.width * (1 - 0.4 * params.round);
      const left = face.cx - halfWidth;
      const right = face.cx + halfWidth;
      const cornerY = face.cornerY;

      // The smile / frown flattens as the mouth opens.
      const curve = face.curve * (1 - 0.55 * Math.min(1, open / (24 * scale)));
      const centre = cornerY + curve;
      const upper = centre - open * 0.28;
      const lower = centre + open * 0.72;
      const gap = lower - upper;

      // Cubic control points that make the curve pass through `upper`/`lower`.
      const reach = halfWidth * (0.62 + 0.38 * params.round);
      const upperControl = (4 * upper - cornerY) / 3;
      const lowerControl = (4 * lower - cornerY) / 3;
      const f = round2;

      const cavity =
        `M${f(left)} ${f(cornerY)} ` +
        `C${f(face.cx - reach)} ${f(upperControl)} ${f(face.cx + reach)} ${f(upperControl)} ${f(right)} ${f(cornerY)} ` +
        `C${f(face.cx + reach)} ${f(lowerControl)} ${f(face.cx - reach)} ${f(lowerControl)} ${f(left)} ${f(cornerY)} Z`;

      const upperTeethHeight = Math.min(gap, params.up * Math.min(gap * 0.5 + 1.5, 12 * scale));
      const lowerTeethHeight = Math.min(
        Math.max(0, gap - upperTeethHeight),
        params.low * Math.min(gap * 0.4 + 1, 9 * scale)
      );

      const tongueHeight = Math.max(0, Math.min(gap * 0.5, 9 * scale)) * params.tongue;
      const tongueRest = lower - tongueHeight * 0.5;
      const tongueRaised = upper + gap * 0.45;

      const coverTop = upper + upperTeethHeight * 0.95;

      return {
        cavity,
        outline: cavity,
        strokeWidth: round2((7 + 1.8 * params.press) * (face.strokeScale || 1)),
        upperTeeth: { x: f(left), y: f(upper - 1), width: f(right - left), height: f(upperTeethHeight + 1) },
        lowerTeeth: { x: f(left), y: f(lower - lowerTeethHeight), width: f(right - left), height: f(lowerTeethHeight + 1) },
        tongue: {
          cx: f(face.cx),
          cy: f(tongueRest + (tongueRaised - tongueRest) * params.tongueUp),
          rx: f(halfWidth * 0.55 * params.tongue),
          ry: f(tongueHeight),
        },
        lipCover: {
          x: f(left),
          y: f(coverTop),
          width: f(right - left),
          height: f(Math.max(0, lower - coverTop + 1)),
          opacity: f(params.tuck),
        },
        open: f(open),
      };
    }

    return { VISEMES, SHAPES, clamp, smoothstep, shapeFor, blend, geometry };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
