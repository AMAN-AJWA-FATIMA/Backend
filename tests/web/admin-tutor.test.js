/**
 * End-to-end test of the admin AI Tutor panel in jsdom: gesture lab, speech
 * lip-sync preview, gesture images, mouth placement and local-model downloads.
 *
 *   node --test tests/web/admin-tutor.test.js
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, tick } = require("./load-app.js");
const { hasFixtures, speechPayload, installAudio } = require("./helpers.js");

const opts = { skip: hasFixtures ? false : "run make_speech_fixtures.py first" };
const BASE = "/ai-tutor/admin";
const $ = (app, id) => app.document.getElementById(id);

const AVATAR = {
  id: "a1", name: "Ustani Noor", persona: "A warm, patient teacher.", is_active: true,
  gestures: { smile: "gestures/smile.png" }, asset_storage_key: null, gesture_asset_keys: null, mouth_anchor: null,
};
const IMAGE_AVATAR = {
  ...AVATAR, id: "a2", name: "Photo Tutor", asset_storage_key: "avatars/a2/base.png",
  gesture_asset_keys: { worry: "avatars/a2/gestures/worry-x.png" }, mouth_anchor: { x: 0.5, y: 0.72, width: 0.2 },
};
const LOCAL = {
  id: "m1", provider: "Local", model_name: "tiny-tutor", model_type: "local", endpoint_url: null, api_key_env: null,
  local_model_path: "tiny.gguf", download_url: "https://huggingface.co/org/tiny/resolve/main/tiny.gguf", expected_sha256: null,
  download_status: "pending", downloaded_bytes: 0, total_bytes: null, download_progress: null, download_error: null, is_active: false,
};
const EXTERNAL = {
  id: "m2", provider: "OpenAI", model_name: "gpt-4.1-mini", model_type: "external", endpoint_url: "https://api.openai.com/v1",
  api_key_env: "OPENAI_API_KEY", local_model_path: null, download_url: null, expected_sha256: null,
  download_status: "not_required", downloaded_bytes: 0, total_bytes: null, download_progress: null, download_error: null, is_active: true,
};

function routes(state, overrides = {}) {
  const calls = [];
  const record = (name, extra) => calls.push({ name, ...extra });
  const gestureTest = ({ body }) => {
    record("gesture", { body });
    const avatar = state.avatars.find((a) => a.id === state.testAvatar) || state.avatars[0];
    const image = avatar.asset_storage_key || (avatar.gesture_asset_keys || {})[body.gesture];
    return {
      gesture: { name: body.gesture, identifier: avatar.gestures[body.gesture] || "", image_url: image ? `http://localhost/storage/files/${body.gesture}.png` : null },
      speaking: body.speaking,
    };
  };
  const table = {
    "POST /auth/login": () => ({ access_token: "t", refresh_token: "r", expires_in: 900, refresh_expires_in: 3600 }),
    "GET /auth/me": () => ({ id: "u1", full_name: "Admin User", email: "admin@example.com", role: "admin" }),
    [`GET ${BASE}/avatars`]: () => state.avatars,
    [`GET ${BASE}/models`]: () => (state.models = typeof state.nextModels === "function" ? state.nextModels(state.models) : state.models),
    [`POST ${BASE}/speech/preview`]: ({ body }) => { record("speech", { body }); return speechPayload(body.language === "Urdu" ? "urdu" : "english"); },
    [`PATCH ${BASE}/avatars/a2`]: ({ body }) => { record("patch-avatar", { body }); return { ...IMAGE_AVATAR, ...body }; },
    [`POST ${BASE}/models/m1/download`]: () => { record("download"); return { ...LOCAL, download_status: "downloading" }; },
    [`POST ${BASE}/models/m1/download/cancel`]: () => { record("cancel"); return LOCAL; },
    [`DELETE ${BASE}/models/m1/files`]: () => { record("files"); return LOCAL; },
    [`PATCH ${BASE}/models/m1`]: ({ body }) => { record("patch-model", { body }); return { ...LOCAL, ...body }; },
    [`POST ${BASE}/models/m1/test`]: () => { record("model-test"); return { ok: true, answer: "Hello, learner!", emotion: "smile" }; },
    [`POST ${BASE}/models`]: ({ body }) => { record("create-model", { body }); return { status: 201, body: { ...LOCAL, ...body } }; },
  };
  for (const id of ["a1", "a2"]) {
    table[`POST ${BASE}/avatars/${id}/gestures/test`] = (req) => { state.testAvatar = id; return gestureTest(req); };
    table[`POST ${BASE}/avatars/${id}/gestures/smile/asset`] = ({ body }) => { record("upload", { id, body }); return { message: "ok" }; };
    table[`DELETE ${BASE}/avatars/${id}/gestures/worry/asset`] = () => { record("remove-image", { id }); return { message: "ok" }; };
  }
  return { table: { ...table, ...overrides }, calls };
}

async function setup(state, overrides, behaviour = {}) {
  const { table, calls } = routes(state, overrides);
  let audio = [];
  const app = await loadApp(table, { beforeParse: (w) => { audio = installAudio(w, behaviour); } });
  app.calls = calls;
  app.audio = audio;
  const close = app.window.close.bind(app.window);
  app.window.close = () => { audio.forEach((a) => clearInterval(a.timer)); close(); };

  app.document.getElementById("loginEmail").value = "admin@example.com";
  app.document.getElementById("loginPassword").value = "x";
  app.document.getElementById("loginForm").dispatchEvent(new app.window.Event("submit", { cancelable: true }));
  await tick(80);
  await app.window.loadAiTutor();
  await tick(120);
  return app;
}

const openLab = (app) => app.document.querySelector('[data-ai-tutor-view="lab"]').click();

// ---------------------------------------------------------------------------

test("the lab lists avatars, shows the built-in face and all 14 mouth shapes", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] });
  openLab(app);

  assert.deepEqual([...$(app, "labAvatar").options].map((o) => o.textContent), ["Ustani Noor"]);
  assert.ok($(app, "labStage").querySelector("svg.tutor-svg .viseme-mouth"), "built-in avatar with viseme layer");

  const cards = [...app.document.querySelectorAll("#labVisemes .lab-viseme")];
  assert.equal(cards.length, 14);
  const outlines = new Set(cards.map((c) => c.querySelector(".viseme-mouth path[stroke]").getAttribute("d")));
  assert.ok(outlines.size >= 12, `distinct mouth shapes drawn (${outlines.size})`);
  assert.deepEqual(cards.map((c) => c.querySelector("strong").textContent).slice(0, 4), ["REST", "MBP", "FV", "TH"]);
  assert.deepEqual(app.errors, []);
  app.window.close();
});

test("triggering a gesture calls the test endpoint, shows the payload and changes the face", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] });
  openLab(app);
  app.document.querySelector('#labGestures [data-gesture="worry"]').click();
  await tick(60);

  assert.deepEqual(app.calls.filter((c) => c.name === "gesture").at(-1).body, { gesture: "worry", speaking: false });
  assert.match($(app, "labPayload").textContent, /"name": "worry"/);
  assert.equal($(app, "labStage").querySelector("svg").dataset.expression, "worry");
  assert.equal(app.document.querySelector('#labGestures [data-gesture="worry"]').getAttribute("aria-pressed"), "true");
  assert.equal($(app, "labExpressionName").textContent, "worry");
  app.window.close();
});

test("speaking English: real timeline drawn, mouth moves through many shapes, then completes", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] }, {}, { durationSec: 8.2 });
  openLab(app);
  $(app, "labExpression").value = "smile";
  $(app, "labSpeak").click();
  await tick(60);

  assert.equal(app.calls.find((c) => c.name === "speech").body.language, "English");
  const clip = speechPayload("english");
  assert.equal(app.document.querySelectorAll("#labTimeline .lab-seg").length, clip.visemes.length);
  assert.match($(app, "labSpeechInfo").textContent, /English - 8\.\d s, \d+ mouth shapes/);

  const seen = new Set();
  const svg = $(app, "labStage").querySelector("svg");
  let lipsync = false;
  for (let i = 0; i < 60 && $(app, "labState").textContent !== "ended"; i += 1) {
    seen.add($(app, "labViseme").textContent);
    lipsync = lipsync || svg.classList.contains("is-lipsync");
    await tick(20);
  }
  assert.ok(lipsync);
  assert.ok(seen.size >= 8, `many different visemes shown: ${[...seen].join(",")}`);
  await tick(300);
  assert.equal($(app, "labState").textContent, "ended");
  assert.equal($(app, "labSpeak").disabled, false);
  assert.ok(!svg.classList.contains("is-lipsync"));
  assert.deepEqual(app.errors, []);
  app.window.close();
});

test("Urdu sample text is right-to-left and is spoken as Urdu", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] }, {}, { durationSec: 10.5 });
  openLab(app);
  $(app, "labLanguage").value = "Urdu";
  $(app, "labLanguage").dispatchEvent(new app.window.Event("change"));
  assert.equal($(app, "labText").dir, "rtl");
  assert.match($(app, "labText").value, /السلام علیکم/);

  $(app, "labSpeak").click();
  await tick(60);
  const call = app.calls.find((c) => c.name === "speech");
  assert.equal(call.body.language, "Urdu");
  assert.match($(app, "labSpeechInfo").textContent, /Urdu/);
  app.window.close();
});

test("pause and resume in the lab; leaving the tab stops playback", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] }, {}, { durationSec: 40 });
  openLab(app);
  $(app, "labSpeak").click();
  await tick(120);
  assert.equal($(app, "labState").textContent, "playing");

  $(app, "labPause").click();
  await tick(30);
  assert.equal($(app, "labState").textContent, "paused");
  assert.equal($(app, "labPause").textContent, "Resume");
  $(app, "labPause").click();
  await tick(60);
  assert.equal($(app, "labState").textContent, "playing");

  app.document.querySelector('[data-ai-tutor-view="avatars"]').click();
  await tick(250);
  assert.equal(app.audio[0].paused, true);
  app.window.close();
});

test("missing server speech engine gives the administrator exact instructions", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] }, {
    [`POST ${BASE}/speech/preview`]: () => ({ status: 503, body: { detail: "Speech synthesis is not installed." } }),
  });
  openLab(app);
  $(app, "labSpeak").click();
  await tick(60);
  assert.match($(app, "labSpeechInfo").textContent, /apt install espeak-ng/);
  assert.equal($(app, "labSpeak").disabled, false);
  app.window.close();
});

test("per-gesture images: shows which are custom, uploads and removes", opts, async () => {
  const app = await setup({ avatars: [IMAGE_AVATAR], models: [] });
  openLab(app);
  const cards = [...app.document.querySelectorAll("#labGestureImages .lab-gimg")];
  assert.equal(cards.length, 5);
  assert.match(cards[1].textContent, /Worry/);
  assert.match(cards[1].textContent, /Custom image/);
  assert.match(cards[0].textContent, /Uses main image/);

  // Remove the custom worry image.
  app.window.confirm = () => true;
  cards[1].querySelector('[data-gimg="remove"]').click();
  await tick(60);
  assert.ok(app.calls.some((c) => c.name === "remove-image"));

  // Upload a smile image (the cards were redrawn after the refresh).
  await tick(150);
  app.document.querySelector('#labGestureImages [data-gimg="upload"][data-gesture="smile"]').click();
  const file = new app.window.File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "smile.png", { type: "image/png" });
  Object.defineProperty($(app, "labGestureFile"), "files", { value: [file], configurable: true });
  $(app, "labGestureFile").dispatchEvent(new app.window.Event("change"));
  await tick(80);
  const upload = app.calls.find((c) => c.name === "upload");
  assert.ok(upload.body instanceof app.window.FormData);
  assert.equal(upload.body.get("file").name, "smile.png");
  app.window.close();
});

test("invalid gesture images are rejected in the browser before upload", opts, async () => {
  const app = await setup({ avatars: [AVATAR], models: [] });
  openLab(app);
  app.document.querySelector('#labGestureImages [data-gimg="upload"]').click();
  const file = new app.window.File(["hello"], "notes.txt", { type: "text/plain" });
  Object.defineProperty($(app, "labGestureFile"), "files", { value: [file], configurable: true });
  $(app, "labGestureFile").dispatchEvent(new app.window.Event("change"));
  await tick(60);
  assert.ok(!app.calls.some((c) => c.name === "upload"));
  assert.match($(app, "status").textContent, /JPEG, PNG or WebP/);
  app.window.close();
});

test("mouth placement is enabled only for image avatars and saves or clears the anchor", opts, async () => {
  const builtIn = await setup({ avatars: [AVATAR], models: [] });
  openLab(builtIn);
  assert.equal($(builtIn, "labAnchorX").disabled, true, "built-in face needs no placement");
  assert.equal($(builtIn, "labAnchorSave").disabled, true);
  builtIn.window.close();

  const app = await setup({ avatars: [IMAGE_AVATAR], models: [] });
  openLab(app);
  assert.equal($(app, "labAnchorX").disabled, false);
  assert.equal($(app, "labAnchorX").value, "0.5");
  assert.equal($(app, "labAnchorY").value, "0.72");

  $(app, "labAnchorW").value = "0.3";
  $(app, "labAnchorW").dispatchEvent(new app.window.Event("input"));
  assert.equal($(app, "labAnchorWOut").textContent, "0.30");

  $(app, "labAnchorSave").click();
  await tick(60);
  assert.deepEqual(app.calls.find((c) => c.name === "patch-avatar").body, { mouth_anchor: { x: 0.5, y: 0.72, width: 0.3 } });

  $(app, "labAnchorClear").click();
  await tick(60);
  assert.deepEqual(app.calls.filter((c) => c.name === "patch-avatar").at(-1).body, { mouth_anchor: null });
  app.window.close();
});

test("the avatar list offers 'Test in lab' which opens the lab for that avatar", opts, async () => {
  const app = await setup({ avatars: [AVATAR, IMAGE_AVATAR], models: [] });
  app.document.querySelectorAll('#aiAvatarList [data-avatar-action="lab"]')[1].click();
  await tick(120);
  assert.equal($(app, "labAvatar").value, "a2");
  assert.ok(app.document.getElementById("ai-tutor-section-lab").classList.contains("active"));
  app.window.close();
});

// ---------------------------------------------------------------------------
// local models
// ---------------------------------------------------------------------------

test("local model: download, progress, cancel, remove file and test reply", opts, async () => {
  const state = { avatars: [AVATAR], models: [LOCAL, EXTERNAL] };
  const app = await setup(state);

  const item = () => app.document.querySelector("#aiModelList .ai-tutor-item");
  assert.match(item().textContent, /Source: https:\/\/huggingface\.co/);
  assert.equal(item().querySelector('[data-model-action="download"]').textContent, "Download");
  assert.equal(item().querySelector("progress"), null);

  item().querySelector('[data-model-action="download"]').click();
  await tick(60);
  assert.ok(app.calls.some((c) => c.name === "download"));

  // The server now reports progress; the list shows it and offers Cancel.
  state.models = [{ ...LOCAL, download_status: "downloading", downloaded_bytes: 350 * 1024 * 1024, total_bytes: 1024 * 1024 * 1024, download_progress: 350 / 1024 }, EXTERNAL];
  await app.document.getElementById("aiModelRefresh").click();
  await tick(60);
  assert.ok(item().querySelector("progress"));
  assert.match(item().textContent, /350\.0 MB of 1\.0 GB \(34%\)/);
  assert.ok(item().querySelector('[data-model-action="cancel"]'));
  assert.equal(item().querySelector('[data-model-action="download"]'), null, "cannot start twice");

  // While downloading the list polls by itself and picks up completion.
  state.models = [{ ...LOCAL, download_status: "ready", downloaded_bytes: 1024 * 1024 * 1024, total_bytes: 1024 * 1024 * 1024, download_progress: 1 }, EXTERNAL];
  await tick(2300);
  assert.match(item().textContent, /Status: ready/);
  assert.ok(item().querySelector('[data-model-action="files"]'));

  app.window.confirm = () => true;
  item().querySelector('[data-model-action="files"]').click();
  await tick(60);
  assert.ok(app.calls.some((c) => c.name === "files"));

  item().querySelector('[data-model-action="test"]').click();
  await tick(60);
  assert.ok(app.calls.some((c) => c.name === "model-test"));
  assert.match($(app, "aiModelResult").textContent, /Hello, learner!/);
  assert.deepEqual(app.errors, []);
  app.window.close();
});

test("a failed download shows the reason", opts, async () => {
  const app = await setup({ avatars: [], models: [{ ...LOCAL, download_status: "failed", download_error: "The downloaded file failed checksum verification." }] });
  assert.match(app.document.querySelector("#aiModelList").textContent, /failed checksum verification/);
  assert.ok(app.document.querySelector('#aiModelList [data-model-action="download"]'), "retry offered");
  app.window.close();
});

test("external models get a test button but no download controls", opts, async () => {
  const app = await setup({ avatars: [], models: [EXTERNAL] });
  const item = app.document.querySelector("#aiModelList .ai-tutor-item");
  assert.ok(item.querySelector('[data-model-action="test"]'));
  assert.equal(item.querySelector('[data-model-action="download"]'), null);
  assert.equal(item.querySelector("progress"), null);
  app.window.close();
});

test("creating a local model sends the download URL and checksum", opts, async () => {
  const app = await setup({ avatars: [], models: [] });
  $(app, "aiModelType").value = "local";
  $(app, "aiModelType").dispatchEvent(new app.window.Event("change"));
  $(app, "aiModelProvider").value = "Local";
  $(app, "aiModelName").value = "tiny-tutor";
  $(app, "aiModelPath").value = "tiny.gguf";
  $(app, "aiModelDownloadUrl").value = "https://huggingface.co/org/tiny/resolve/main/tiny.gguf";
  $(app, "aiModelSha256").value = "a".repeat(64);
  $(app, "aiModelForm").dispatchEvent(new app.window.Event("submit", { cancelable: true }));
  await tick(80);

  const body = app.calls.find((c) => c.name === "create-model").body;
  assert.equal(body.model_type, "local");
  assert.equal(body.local_model_path, "tiny.gguf");
  assert.equal(body.download_url, "https://huggingface.co/org/tiny/resolve/main/tiny.gguf");
  assert.equal(body.expected_sha256, "a".repeat(64));
  app.window.close();
});

test("editing a model with no URL sends null, not an empty string", opts, async () => {
  const app = await setup({ avatars: [], models: [{ ...LOCAL, download_url: null }] });
  app.document.querySelector('#aiModelList [data-model-action="edit"]').click();
  assert.equal($(app, "aiModelDownloadUrl").value, "");
  assert.equal($(app, "aiModelPath").value, "tiny.gguf");

  $(app, "aiModelForm").dispatchEvent(new app.window.Event("submit", { cancelable: true }));
  await tick(80);
  const body = app.calls.find((c) => c.name === "patch-model").body;
  assert.equal(body.download_url, null);
  assert.equal(body.expected_sha256, null);
  assert.equal(body.model_type, undefined, "the type cannot be changed by an edit");
  app.window.close();
});
