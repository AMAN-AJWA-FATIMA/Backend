/**
 * DOM tests for the SVG mouth renderer, using the real tutor avatar asset.
 * Needs jsdom (npm install in web/tests).
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { JSDOM } = require("jsdom");

const V = require("../../web/js/tutor/visemes.js");
const E = require("../../web/js/tutor/expressions.js");
const M = require("../../web/js/tutor/mouth-renderer.js");

const svgMarkup = fs.readFileSync(path.join(__dirname, "../../web/assets/student_tutor_avatar.svg"), "utf8");

function loadAvatar() {
  const dom = new JSDOM(`<div class="tutor-avatar-stage">${svgMarkup}</div>`);
  return dom.window.document.querySelector("svg");
}

test("the original avatar asset is still a valid base for lip-sync", () => {
  const svg = loadAvatar();
  assert.ok(svg.querySelector("#mouth-smile"), "resting mouth line is present");
  assert.ok(svg.querySelector('ellipse[cx="293"]') && svg.querySelector('ellipse[cx="423"]'), "eyes");
});

test("attaching adds one mouth group right after the resting line, closed at first", () => {
  const svg = loadAvatar();
  const line = svg.querySelector("#mouth-smile");
  const renderer = M.createMouthRenderer(svg, { expression: "smile" });

  assert.equal(line.nextSibling, renderer.group);
  assert.equal(svg.querySelectorAll(".viseme-mouth").length, 1);
  assert.equal(renderer.group.dataset.open, "0");
  assert.ok(!svg.classList.contains("is-lipsync"));
});

test("rendering a viseme updates the cavity, teeth, tongue and clip together", () => {
  const svg = loadAvatar();
  const renderer = M.createMouthRenderer(svg, { expression: "smile" });
  const open = renderer.render(V.shapeFor("AA"), 1);

  assert.ok(open.open > 25);
  const group = renderer.group;
  assert.equal(group.querySelector("path[fill='#6b2531']").getAttribute("d"), open.cavity);
  assert.equal(group.querySelector("clipPath path").getAttribute("d"), open.cavity);
  assert.ok(Number(group.querySelector("ellipse").getAttribute("ry")) > 0);
  assert.equal(group.querySelector("path[stroke]").getAttribute("stroke-width"), String(open.strokeWidth));

  const closed = renderer.render(V.shapeFor("MBP"), 1);
  assert.equal(closed.open, 0);
  assert.ok(closed.strokeWidth > 7, "pressed lips are drawn heavier");
});

test("the clip path id is unique per avatar so two avatars never share a mask", () => {
  const first = M.createMouthRenderer(loadAvatar(), {});
  const second = M.createMouthRenderer(loadAvatar(), {});
  const id = (r) => r.group.querySelector("clipPath").id;
  assert.notEqual(id(first), id(second));
});

test("setActive toggles the speaking class and destroy removes everything", () => {
  const svg = loadAvatar();
  const renderer = M.createMouthRenderer(svg, {});
  renderer.setActive(true);
  assert.ok(svg.classList.contains("is-lipsync"));
  renderer.setActive(false);
  assert.ok(!svg.classList.contains("is-lipsync"));

  renderer.setActive(true);
  renderer.destroy();
  assert.equal(svg.querySelectorAll(".viseme-mouth").length, 0);
  assert.ok(!svg.classList.contains("is-lipsync"));
});

test("changing the expression changes the speaking mouth corners", () => {
  const svg = loadAvatar();
  const renderer = M.createMouthRenderer(svg, { expression: "smile" });
  const smiling = renderer.render(V.shapeFor("AA"), 1).cavity;
  renderer.setExpression("worry");
  const worried = renderer.render(V.shapeFor("AA"), 1).cavity;
  assert.notEqual(smiling, worried);
});

test("a custom face position (admin-placed mouth on an uploaded image) is used", () => {
  const svg = loadAvatar();
  const renderer = M.createMouthRenderer(svg, { face: { cx: 200, cornerY: 150, hw: 20, curve: 3 } });
  const g = renderer.render(V.shapeFor("AA"), 1);
  assert.ok(g.cavity.startsWith("M180"), "left corner is at cx - halfwidth");
  assert.ok(g.open < 20, "opening scales with the smaller mouth");
});

test("attaching to an SVG without the resting mouth line fails loudly", () => {
  const dom = new JSDOM("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
  assert.throws(() => M.createMouthRenderer(dom.window.document.querySelector("svg"), {}), /mouth-smile/);
});

test("applyExpression moves brows, eyes and the resting mouth for every gesture", () => {
  const svg = loadAvatar();
  for (const name of E.EXPRESSIONS) {
    E.applyExpression(svg, name);
    assert.equal(svg.dataset.expression, name);
    assert.equal(svg.querySelector("#mouth-smile").getAttribute("d"), E.FACES[name].mouth);
    assert.equal(svg.querySelector(".brow.left").getAttribute("d"), E.FACES[name].leftBrow);
    assert.equal(svg.querySelector(".eye.left").getAttribute("ry"), String(E.FACES[name].eye[1]));
  }
  E.applyExpression(svg, "angry");
  assert.ok(svg.querySelector(`path.skin[d^="M230 170"]`).classList.contains("face-angry"));
  E.applyExpression(svg, "smile");
  assert.ok(!svg.querySelector(`path.skin[d^="M230 170"]`).classList.contains("face-angry"));
  assert.equal(E.applyExpression(svg, "nonsense"), "smile");
});
