/**
 * The tutor's "stage": avatar rendering, facial expression, the viseme mouth,
 * the phase indicator (listening / thinking / speaking ...) and the level meter.
 *
 * Built-in avatars use the SVG face (brows, eyes, resting mouth line unchanged).
 * Avatars with an uploaded image show that image per gesture; if the admin
 * placed a mouth on it, the same viseme mouth is drawn over the image.
 */
(function () {
  "use strict";

  const T = window.StudentTutor;
  const L = window.TutorLipSync;
  const E = L.expressions;
  const AV = L["avatar-view"];
  const BARS = 7;

  const PHASE_TEXT = {
    none: "Pick a tutor to begin",
    idle: "Your turn",
    listening: "Listening...",
    thinking: "Thinking...",
    processing: "Preparing my voice...",
    speaking: "Speaking",
    paused: "Paused",
    blocked: "Tap to hear me",
    error: "Something went wrong",
  };
  const MOOD = {
    smile: "Encouraging",
    worry: "Concerned",
    angry: "Firm",
    thinking: "Thinking it through",
    listening: "Listening",
  };
  T.moodLabel = (name) => MOOD[E.normaliseExpression(name)];

  const stage = {
    avatar: null,
    view: null, // AvatarView (built-in SVG face or uploaded image)
    expression: "smile",
    phase: "none",
    levels: new Array(BARS).fill(0),
    ticks: 0,
  };
  T.stage = stage;

  const dock = () => document.getElementById("studentTutorPanel");
  const host = () => document.getElementById("studentTutorPreview");

  stage.teardown = function teardown() {
    if (stage.view) stage.view.destroy();
    stage.view = null;
    stage.avatar = null;
  };

  /** Draw `avatar` (or an empty stage when null). */
  stage.mount = async function mount(avatar) {
    stage.teardown();
    const root = host();
    if (!avatar) {
      root.innerHTML = '<div class="empty">No tutor is available right now.</div>';
      return;
    }
    stage.avatar = avatar;
    root.innerHTML = `
      <div class="tutor-stage">
        <div class="tutor-halo"></div>
        <div class="tutor-figure"></div>
        <div class="tutor-eq" aria-hidden="true">${"<i></i>".repeat(BARS)}</div>
      </div>
      <div class="tutor-nameplate">
        <h4>${safe(avatar.name)}</h4>
        <p>${safe(avatar.persona)}</p>
        <span class="tutor-expression-label"></span>
      </div>`;
    const figure = root.querySelector(".tutor-figure");
    if (!AV.hasCustomImage(avatar)) await T.loadSvg();
    stage.view = AV.createAvatarView(figure, avatar, {
      svgMarkup: T.svgMarkup,
      expression: stage.expression,
    });
    stage.setExpression(stage.expression);
  };

  stage.setExpression = function setExpression(name) {
    const selected = E.normaliseExpression(name);
    stage.expression = selected;
    if (stage.view) stage.view.setExpression(selected);

    const label = host().querySelector(".tutor-expression-label");
    if (label) label.textContent = MOOD[selected];
    const panel = dock();
    if (panel) panel.dataset.expression = selected;
  };

  stage.setPhase = function setPhase(phase) {
    stage.phase = phase;
    const panel = dock();
    if (panel) panel.dataset.phase = phase === "none" ? "idle" : phase;
    const chip = document.getElementById("tutorStateChip");
    if (chip) chip.textContent = PHASE_TEXT[phase] || PHASE_TEXT.idle;
  };

  stage.setApprox = function setApprox(approximate) {
    const note = document.getElementById("tutorApprox");
    if (!note) return;
    note.classList.toggle("hidden", !approximate);
    note.textContent = approximate
      ? "Using this device's voice, so lip movement is approximate."
      : "";
  };

  /** Show or hide the speaking mouth (and the simple pulse for images). */
  stage.setLipSync = function setLipSync(active) {
    if (stage.view) stage.view.setLipSync(active);
    if (!active) setLevel(0, true);
  };

  /** Called every animation frame with the blended mouth shape and loudness. */
  stage.frame = function frame(params, energy) {
    if (stage.view) stage.view.render(params, energy);
    setLevel(energy, false);
  };

  function setLevel(energy, reset) {
    const panel = dock();
    if (panel) panel.style.setProperty("--talk", energy.toFixed(2));

    stage.ticks += 1;
    if (!reset && stage.ticks % 3 !== 0) return;
    stage.levels.unshift(energy);
    stage.levels.length = BARS;
    const bars = panel ? panel.querySelectorAll(".tutor-eq i") : [];
    bars.forEach((bar, index) => {
      bar.style.transform = `scaleY(${Math.max(0.12, stage.levels[index] || 0).toFixed(2)})`;
    });
  }
})();
