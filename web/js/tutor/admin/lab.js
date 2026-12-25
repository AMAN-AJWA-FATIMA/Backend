/**
 * Admin "Gesture & Lip-sync Lab": try an avatar exactly as a student sees it.
 *
 *  - trigger each gesture through the real test endpoint (shows the payload)
 *  - speak sample English / Urdu text with real audio and the phoneme timeline
 *  - upload / remove per-gesture images
 *  - place the animated mouth on an uploaded image
 *  - view all 14 mouth shapes (visemes)
 */
(() => {
  "use strict";

  const BASE = "/ai-tutor/admin";
  const GESTURES = ["smile", "worry", "angry", "thinking", "listening"];
  const L = window.TutorLipSync;
  const E = L.expressions;
  const V = L.visemes;
  const el = (id) => document.getElementById(id);

  const SAMPLES = {
    English: "Hello! Today we will learn how plants make their own food using sunlight, water and air. Are you ready?",
    Urdu: "السلام علیکم! آج ہم سیکھیں گے کہ پودے روشنی، پانی اور ہوا سے اپنی خوراک کیسے بناتے ہیں۔ کیا آپ تیار ہیں؟",
  };
  const VISEME_EXAMPLES = {
    REST: "silence", MBP: "m, b, p", FV: "f, v", TH: "th", AA: "father", EH: "bed", IH: "see, sit",
    OH: "go, law", UW: "boot, w", SH: "sh, ch, j", SZ: "s, z", TDN: "t, d, n, l, r", KG: "k, g, h", NEUT: "uh",
  };

  const lab = {
    avatars: [],
    id: "",
    payloads: {}, // gesture -> payload from the test endpoint
    view: null,
    expression: "smile",
    player: null,
    clip: null,
    svgMarkup: "",
    uploadGesture: null,
    anchorTimer: null,
  };

  const report = (error) => setStatus(error.message || String(error), true);
  const avatar = () => lab.avatars.find((item) => item.id === lab.id) || null;

  async function loadSvg() {
    if (lab.svgMarkup) return lab.svgMarkup;
    const response = await fetch("/web/assets/student_tutor_avatar.svg", { credentials: "same-origin" });
    if (!response.ok) throw new Error("Could not load the built-in avatar.");
    lab.svgMarkup = await response.text();
    return lab.svgMarkup;
  }

  // ---------- avatar list ----------

  function setAvatars(list) {
    lab.avatars = list;
    const select = el("labAvatar");
    const previous = lab.id;
    select.innerHTML = list.length
      ? list.map((item) => `<option value="${safe(item.id)}">${safe(item.name)}${item.is_active ? "" : " (inactive)"}</option>`).join("")
      : '<option value="">No avatars yet</option>';
    lab.id = list.some((item) => item.id === previous) ? previous : list.length ? list[0].id : "";
    select.value = lab.id;
    refresh().catch(report);
  }

  /** Fetch every gesture payload (what students receive) and redraw the lab. */
  async function refresh() {
    stopSpeech();
    const current = avatar();
    if (!current) {
      el("labStage").innerHTML = '<div class="empty">Create an avatar first.</div>';
      el("labGestureImages").innerHTML = "";
      el("labVisemes").innerHTML = "";
      return;
    }
    const entries = await Promise.all(GESTURES.map(async (gesture) => {
      const result = await api(`${BASE}/avatars/${encodeURIComponent(current.id)}/gestures/test`,
        method("POST", { gesture, speaking: false }));
      return [gesture, result.gesture];
    }));
    lab.payloads = Object.fromEntries(entries);
    await mountStage();
    renderGestureImages();
    renderAnchorControls();
    renderVisemeSheet();
  }

  function viewAvatar() {
    const current = avatar();
    const images = Object.fromEntries(
      Object.entries(lab.payloads).filter(([, payload]) => payload.image_url).map(([name, payload]) => [name, payload.image_url])
    );
    return {
      name: current.name,
      persona: current.persona,
      image_url: lab.payloads.smile && lab.payloads.smile.image_url,
      gesture_images: images,
      mouth_anchor: readAnchor() || current.mouth_anchor || null,
    };
  }

  async function mountStage() {
    if (lab.view) lab.view.destroy();
    const view = viewAvatar();
    const custom = L["avatar-view"].hasCustomImage(view);
    if (!custom) await loadSvg();

    el("labStage").innerHTML = '<div class="tutor-figure"></div><span class="lab-expression" id="labExpressionName"></span>';
    lab.view = L["avatar-view"].createAvatarView(el("labStage").querySelector(".tutor-figure"), view, {
      svgMarkup: lab.svgMarkup,
      expression: lab.expression,
    });
    showExpression(lab.expression);
  }

  function showExpression(name) {
    lab.expression = E.normaliseExpression(name);
    if (lab.view) lab.view.setExpression(lab.expression);
    const label = el("labExpressionName");
    if (label) label.textContent = lab.expression;
    document.querySelectorAll("#labGestures button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.gesture === lab.expression));
    });
    renderVisemeSheet();
  }

  // ---------- gesture test ----------

  el("labGestures").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-gesture]");
    if (!button || !lab.id) return;
    try {
      const result = await api(`${BASE}/avatars/${encodeURIComponent(lab.id)}/gestures/test`,
        method("POST", { gesture: button.dataset.gesture, speaking: false }));
      lab.payloads[result.gesture.name] = result.gesture;
      showJSON(el("labPayload"), result);
      showExpression(result.gesture.name);
    } catch (error) {
      report(error);
    }
  });

  el("labAvatar").addEventListener("change", () => {
    lab.id = el("labAvatar").value;
    refresh().catch(report);
  });

  // ---------- speech with lip-sync ----------

  function player() {
    if (!lab.player) {
      lab.player = new L["lipsync-player"].LipSyncPlayer({
        render: (params, energy, viseme, audioMs) => {
          if (lab.view) lab.view.render(params, energy);
          el("labViseme").textContent = viseme;
          if (lab.clip) el("labPlayhead").style.left = `${Math.min(100, (audioMs / lab.clip.duration_ms) * 100)}%`;
        },
        setActive: (active) => lab.view && lab.view.setLipSync(active),
        onState: (state) => {
          el("labState").textContent = state;
          el("labPause").textContent = state === "paused" ? "Resume" : "Pause";
          el("labPause").disabled = !["playing", "paused"].includes(state);
          el("labStop").disabled = !["playing", "paused"].includes(state);
          el("labSpeak").disabled = state === "playing" || state === "paused";
        },
      });
    }
    return lab.player;
  }

  function drawTimeline(clip) {
    const timeline = el("labTimeline");
    timeline.querySelectorAll(".lab-seg").forEach((node) => node.remove());
    for (const segment of clip.visemes) {
      const node = document.createElement("i");
      node.className = `lab-seg v-${segment.viseme}`;
      node.style.left = `${(segment.start_ms / clip.duration_ms) * 100}%`;
      node.style.width = `${((segment.end_ms - segment.start_ms) / clip.duration_ms) * 100}%`;
      node.title = `${segment.viseme} (${segment.phoneme})`;
      timeline.insertBefore(node, el("labPlayhead"));
    }
  }

  async function speak() {
    if (!lab.id) return;
    const info = el("labSpeechInfo");
    info.textContent = "Preparing audio...";
    el("labSpeak").disabled = true;
    try {
      const clip = await api(`${BASE}/speech/preview`, method("POST", {
        text: el("labText").value.trim(),
        language: el("labLanguage").value,
      }));
      lab.clip = clip;
      drawTimeline(clip);
      info.textContent = `${clip.language} - ${(clip.duration_ms / 1000).toFixed(1)} s, ${clip.visemes.length} mouth shapes, engine: ${clip.engine}.`;
      showExpression(el("labExpression").value);
      const source = L["audio-source"].createAudioSource(clip);
      const result = await player().play(clip, source);
      if (result === "blocked") info.textContent = "The browser blocked sound. Press Speak again.";
      if (result === "error") info.textContent = "Audio playback failed.";
    } catch (error) {
      el("labSpeak").disabled = false;
      info.textContent = error.status === 503
        ? "Server speech is not available: install eSpeak NG on the server (apt install espeak-ng) and restart."
        : error.message;
    }
  }

  function stopSpeech() {
    if (lab.player) lab.player.stop();
  }

  el("labSpeak").addEventListener("click", speak);
  el("labPause").addEventListener("click", () => {
    if (!lab.player) return;
    if (lab.player.state === "paused") lab.player.resume();
    else lab.player.pause();
  });
  el("labStop").addEventListener("click", stopSpeech);
  el("labLanguage").addEventListener("change", () => {
    el("labText").value = SAMPLES[el("labLanguage").value];
    el("labText").dir = el("labLanguage").value === "Urdu" ? "rtl" : "ltr";
  });
  el("labText").value = SAMPLES.English;

  // ---------- gesture images ----------

  function renderGestureImages() {
    const current = avatar();
    const specific = (current && current.gesture_asset_keys) || {};
    el("labGestureImages").innerHTML = GESTURES.map((gesture) => {
      const payload = lab.payloads[gesture] || {};
      const own = Boolean(specific[gesture]);
      const thumb = payload.image_url ? `<img src="${safe(payload.image_url)}" alt="${gesture} image">` : '<span class="lab-thumb-empty">Built-in face</span>';
      return `
        <div class="lab-gimg">
          <div class="lab-thumb">${thumb}</div>
          <strong>${gesture.charAt(0).toUpperCase() + gesture.slice(1)}</strong>
          <span class="ai-tutor-meta">${own ? "Custom image" : payload.image_url ? "Uses main image" : "No image"}</span>
          <div class="ai-tutor-item-actions">
            <button class="btn" type="button" data-gimg="upload" data-gesture="${gesture}">${own ? "Replace" : "Upload"}</button>
            ${own ? `<button class="btn danger" type="button" data-gimg="remove" data-gesture="${gesture}">Remove</button>` : ""}
          </div>
        </div>`;
    }).join("");
  }

  el("labGestureImages").addEventListener("click", async (event) => {
    const button = event.target.closest("[data-gimg]");
    if (!button || !lab.id) return;
    const gesture = button.dataset.gesture;
    try {
      if (button.dataset.gimg === "upload") {
        lab.uploadGesture = gesture;
        el("labGestureFile").click();
      } else {
        if (!confirm(`Remove the ${gesture} image?`)) return;
        await api(`${BASE}/avatars/${encodeURIComponent(lab.id)}/gestures/${gesture}/asset`, { method: "DELETE" });
        setStatus(`${gesture} image removed.`);
        await window.loadAiTutor();
      }
    } catch (error) {
      report(error);
    }
  });

  el("labGestureFile").addEventListener("change", async (event) => {
    const file = event.target.files[0];
    try {
      if (!file || !lab.uploadGesture) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP image.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Image exceeds the 10 MB limit.");
      const form = new FormData();
      form.append("file", file);
      await api(`${BASE}/avatars/${encodeURIComponent(lab.id)}/gestures/${lab.uploadGesture}/asset`, { method: "POST", body: form });
      setStatus(`${lab.uploadGesture} image uploaded.`);
      await window.loadAiTutor();
    } catch (error) {
      report(error);
    } finally {
      event.target.value = "";
      lab.uploadGesture = null;
    }
  });

  // ---------- mouth placement ----------

  const sliders = { x: "labAnchorX", y: "labAnchorY", width: "labAnchorW" };

  function readAnchor() {
    if (!el(sliders.x) || el(sliders.x).disabled) return null;
    return { x: Number(el(sliders.x).value), y: Number(el(sliders.y).value), width: Number(el(sliders.width).value) };
  }

  function renderAnchorControls() {
    const current = avatar();
    const hasImage = Boolean(lab.payloads.smile && lab.payloads.smile.image_url);
    const anchor = (current && current.mouth_anchor) || { x: 0.5, y: 0.7, width: 0.2 };
    for (const [key, id] of Object.entries(sliders)) {
      el(id).value = anchor[key];
      el(id).disabled = !hasImage;
      el(`${id}Out`).textContent = Number(anchor[key]).toFixed(2);
    }
    el("labAnchorSave").disabled = !hasImage;
    el("labAnchorClear").disabled = !hasImage || !(current && current.mouth_anchor);
    el("labAnchorStatus").textContent = !hasImage
      ? "Built-in SVG avatars already have an animated mouth."
      : current && current.mouth_anchor
        ? "A saved mouth position is active. Student lip-sync will animate this uploaded image."
        : "This uploaded image has no mouth position yet. Set the sliders and save it to enable student lip-sync.";
  }

  for (const id of Object.values(sliders)) {
    el(id).addEventListener("input", () => {
      el(`${id}Out`).textContent = Number(el(id).value).toFixed(2);
      // Redraw the stage with the new position and show an open mouth to judge it.
      clearTimeout(lab.anchorTimer);
      lab.anchorTimer = setTimeout(async () => {
        await mountStage();
        if (lab.view && lab.view.renderer) {
          lab.view.setLipSync(true);
          lab.view.render(V.shapeFor("AA"), 1);
          lab.anchorTimer = setTimeout(() => lab.view && lab.view.setLipSync(false), 1800);
        }
      }, 120);
    });
  }

  async function saveAnchor(anchor) {
    try {
      await api(`${BASE}/avatars/${encodeURIComponent(lab.id)}`, method("PATCH", { mouth_anchor: anchor }));
      setStatus(anchor ? "Mouth position saved." : "Mouth removed.");
      await window.loadAiTutor();
    } catch (error) {
      report(error);
    }
  }
  el("labAnchorSave").addEventListener("click", () => saveAnchor(readAnchor()));
  el("labAnchorClear").addEventListener("click", () => saveAnchor(null));

  // ---------- viseme sheet ----------

  function renderVisemeSheet() {
    const host = el("labVisemes");
    host.innerHTML = "";
    for (const name of V.VISEMES) {
      const card = document.createElement("figure");
      card.className = "lab-viseme";
      card.innerHTML = '<svg class="tutor-svg" viewBox="300 305 118 78" aria-hidden="true"><circle cx="359" cy="344" r="52" class="lab-skin"/><path id="mouth-smile" d="M0 0"/></svg>' +
        `<figcaption><strong>${name}</strong><span>${safe(VISEME_EXAMPLES[name])}</span></figcaption>`;
      host.appendChild(card);
      const svg = card.querySelector("svg");
      const renderer = L["mouth-renderer"].createMouthRenderer(svg, { expression: lab.expression });
      renderer.setActive(true);
      renderer.render(V.shapeFor(name), 1);
    }
  }

  // ---------- wiring ----------

  window.addEventListener("tutor-admin-loaded", (event) => setAvatars(event.detail.avatars));
  window.addEventListener("tutor-lab-open", (event) => {
    lab.id = event.detail.id;
    el("labAvatar").value = lab.id;
    const tab = document.querySelector('[data-ai-tutor-view="lab"]');
    if (tab) tab.click();
    refresh().catch(report);
  });
  document.querySelectorAll("[data-ai-tutor-view]").forEach((tab) => {
    tab.addEventListener("click", () => {
      if (tab.dataset.aiTutorView !== "lab") stopSpeech();
    });
  });
  window.stopTutorLab = stopSpeech;
})();
