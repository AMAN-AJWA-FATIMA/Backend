/**
 * One tutor avatar on screen, used by the student stage and the admin lab.
 *
 * - Built-in avatar: the original SVG face (brows, eyes, resting mouth) plus
 *   the viseme mouth layer.
 * - Uploaded avatar: the image (swapped per gesture when the admin uploaded
 *   gesture-specific images). If the admin placed a mouth on it, the viseme
 *   mouth is drawn over the image in the image's own pixel space.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("avatar-view", ["expressions", "mouth-renderer"], function (E, M) {
    const SVG_NS = "http://www.w3.org/2000/svg";

    /** Image to show for a gesture: its own upload, else the base image. */
    function imageFor(avatar, name) {
      const images = avatar.gesture_images || {};
      return images[name] || avatar.image_url || images.smile || Object.values(images)[0] || "";
    }

    function hasCustomImage(avatar) {
      return Boolean(avatar.image_url || Object.keys(avatar.gesture_images || {}).length);
    }

    /**
     * Draw `avatar` inside `figure`.
     * @param options.svgMarkup  markup of the built-in face (required for built-in avatars)
     * @param options.expression initial gesture
     */
    function createAvatarView(figure, avatar, options) {
      const doc = figure.ownerDocument;
      const view = {
        kind: null,
        svg: null, // element that receives the "is-lipsync" class
        renderer: null,
        wrap: null,
        expression: (options && options.expression) || "smile",
      };

      if (hasCustomImage(avatar)) mountImage(figure, avatar, view, doc);
      else mountSvg(figure, avatar, view, options.svgMarkup);

      view.setExpression = function setExpression(name) {
        const selected = E.normaliseExpression(name);
        view.expression = selected;

        if (view.kind === "svg") {
          E.applyExpression(view.svg, selected);
        } else if (view.wrap) {
          const swap = view.wrap.querySelector("img.swap");
          const next = imageFor(avatar, selected);
          if (swap && next && swap.getAttribute("src") !== next) {
            swap.src = next;
            swap.classList.add("on");
          }
        }
        if (view.renderer) view.renderer.setExpression(selected);
        return selected;
      };

      /** Show (true) or hide (false) the speaking mouth. */
      view.setLipSync = function setLipSync(active) {
        if (view.renderer) view.renderer.setActive(active);
        // Without a placed mouth an uploaded image only gets a gentle pulse.
        if (view.wrap) view.wrap.classList.toggle("is-speaking", Boolean(active) && !view.renderer);
      };

      view.render = function render(params, energy) {
        return view.renderer ? view.renderer.render(params, energy) : null;
      };

      view.destroy = function destroy() {
        if (view.renderer) view.renderer.destroy();
        view.renderer = null;
        figure.innerHTML = "";
      };

      view.setExpression(view.expression);
      return view;
    }

    function mountSvg(figure, avatar, view, svgMarkup) {
      figure.innerHTML = svgMarkup;
      const svg = figure.querySelector("svg");
      svg.classList.add("tutor-svg");
      svg.setAttribute("role", "img");
      svg.setAttribute("aria-label", `${avatar.name}, your tutor`);
      view.kind = "svg";
      view.svg = svg;
      view.renderer = M.createMouthRenderer(svg, { expression: view.expression });
    }

    function mountImage(figure, avatar, view, doc) {
      const wrap = doc.createElement("div");
      wrap.className = "tutor-photo-wrap";
      const base = doc.createElement("img");
      base.className = "tutor-photo";
      base.alt = `${avatar.name}, your tutor`;
      base.src = imageFor(avatar, view.expression);
      const swap = doc.createElement("img");
      swap.className = "tutor-photo swap";
      swap.alt = "";
      swap.setAttribute("aria-hidden", "true");
      wrap.append(base, swap);
      figure.appendChild(wrap);
      view.kind = "image";
      view.wrap = wrap;

      const anchor = avatar.mouth_anchor;
      if (!anchor) return;

      const place = () => {
        const width = base.naturalWidth || 1000;
        const height = base.naturalHeight || 1000;
        wrap.style.aspectRatio = `${width} / ${height}`;

        const overlay = doc.createElementNS(SVG_NS, "svg");
        overlay.setAttribute("class", "tutor-mouth-overlay");
        overlay.setAttribute("viewBox", `0 0 ${width} ${height}`);
        overlay.setAttribute("aria-hidden", "true");
        const line = doc.createElementNS(SVG_NS, "path");
        line.setAttribute("id", "mouth-smile");
        line.setAttribute("d", "M0 0");
        overlay.appendChild(line);
        wrap.appendChild(overlay);

        const half = (anchor.width * width) / 2;
        view.svg = overlay;
        view.renderer = M.createMouthRenderer(overlay, {
          expression: view.expression,
          face: {
            cx: anchor.x * width,
            cornerY: anchor.y * height,
            hw: half,
            curve: half * 0.12,
            strokeScale: (half / 40) * 0.35,
          },
        });
      };

      if (base.complete && base.naturalWidth) place();
      else base.addEventListener("load", place, { once: true });
    }

    return { imageFor, hasCustomImage, createAvatarView };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
