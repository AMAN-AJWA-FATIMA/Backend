/**
 * Draws viseme mouth shapes on top of the tutor SVG.
 *
 * The existing avatar asset is left untouched: this adds one extra <g> next to
 * the resting mouth line (#mouth-smile). While the tutor speaks the line fades
 * out and the viseme mouth fades in; at REST both look the same, so the
 * hand-over is invisible. The emotion's corner height and curve are kept, so a
 * worried tutor still looks worried while talking.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("mouth-renderer", ["visemes", "expressions"], function (V, E) {
    const SVG_NS = "http://www.w3.org/2000/svg";
    const COLORS = { cavity: "#6b2531", tongue: "#e0707a", teeth: "#fffaf0", lip: "#d98a76", ink: "#252525" };
    let counter = 0;

    function make(doc, name, attrs, parent) {
      const el = doc.createElementNS(SVG_NS, name);
      for (const [key, value] of Object.entries(attrs || {})) el.setAttribute(key, value);
      if (parent) parent.appendChild(el);
      return el;
    }

    /**
     * Attach a viseme mouth to a tutor SVG. `faceName` may be changed later
     * with `setExpression`; `faceOverride` supplies the mouth position for
     * custom images whose mouth is placed by an administrator.
     */
    function createMouthRenderer(svg, options) {
      const doc = svg.ownerDocument;
      const restLine = Array.from(svg.querySelectorAll("[id]"))
        .find((element) => element.id === "mouth-smile");
      if (!restLine) throw new Error("The tutor SVG has no #mouth-smile element.");

      counter += 1;
      const clipId = `vm-clip-${counter}`;
      const group = make(doc, "g", { class: "viseme-mouth", "pointer-events": "none" });
      const defs = make(doc, "defs", {}, group);
      const clipPath = make(doc, "clipPath", { id: clipId }, defs);
      const clipShape = make(doc, "path", {}, clipPath);
      const cavity = make(doc, "path", { fill: COLORS.cavity }, group);
      const inner = make(doc, "g", { "clip-path": `url(#${clipId})` }, group);
      const tongue = make(doc, "ellipse", { fill: COLORS.tongue }, inner);
      const upper = make(doc, "rect", { fill: COLORS.teeth }, inner);
      const lower = make(doc, "rect", { fill: COLORS.teeth }, inner);
      const cover = make(doc, "rect", { fill: COLORS.lip }, inner);
      const outline = make(doc, "path", {
        fill: "none",
        stroke: COLORS.ink,
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }, group);
      restLine.parentNode.insertBefore(group, restLine.nextSibling);

      let expression = (options && options.expression) || "smile";
      let faceOverride = (options && options.face) || null;

      const face = () => faceOverride || E.speakingFace(expression);

      function setRect(el, r) {
        el.setAttribute("x", r.x);
        el.setAttribute("y", r.y);
        el.setAttribute("width", Math.max(0, r.width));
        el.setAttribute("height", Math.max(0, r.height));
      }

      const renderer = {
        group,
        setExpression(name) {
          expression = E.normaliseExpression(name);
        },
        setFace(next) {
          faceOverride = next;
        },
        /** Show (true) or hide (false) the speaking mouth. */
        setActive(active) {
          svg.classList.toggle("is-lipsync", Boolean(active));
        },
        render(params, energy) {
          const g = V.geometry(params, face(), energy);
          cavity.setAttribute("d", g.cavity);
          clipShape.setAttribute("d", g.cavity);
          outline.setAttribute("d", g.outline);
          outline.setAttribute("stroke-width", g.strokeWidth);
          setRect(upper, g.upperTeeth);
          setRect(lower, g.lowerTeeth);
          setRect(cover, g.lipCover);
          cover.setAttribute("opacity", g.lipCover.opacity);
          tongue.setAttribute("cx", g.tongue.cx);
          tongue.setAttribute("cy", g.tongue.cy);
          tongue.setAttribute("rx", g.tongue.rx);
          tongue.setAttribute("ry", g.tongue.ry);
          group.dataset.open = g.open;
          return g;
        },
        destroy() {
          svg.classList.remove("is-lipsync");
          group.remove();
        },
      };

      renderer.render(V.shapeFor("REST"), 0);
      return renderer;
    }

    return { COLORS, createMouthRenderer };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
