
/**
 * End-to-end test of the student learning view in jsdom: the real page and
 * scripts, a scripted fake API, and a fake speech synthesis engine.
 *
 * Run:
 *   node --test tests/web/student-tutor.test.js
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { loadApp, tick } = require("./load-app.js");

const { hasFixtures, speechPayload, installAudio, installSpeechSynthesis } = require("./helpers.js");
const opts = { skip: hasFixtures ? false : "run make_speech_fixtures.py first" };

function buildRoutes(overrides = {}, role = "student") {
  const calls = { chat: [], speech: [], sessions: [], end: [] };
  const english = speechPayload("english");

  const base = {
    "POST /auth/login": () => ({
      access_token: "t",
      refresh_token: "r",
      expires_in: 900,
      refresh_expires_in: 3600,
    }),

    "GET /auth/me": () => ({
      id: "u1",
      full_name: "Sara Khan",
      email: "sara@example.com",
      role,
    }),

    "GET /curriculum/grades": () => ({
      items: [{ id: "g1", name: "Grade 5", grade_no: 5 }],
      pages: 1,
      page: 1,
    }),

    "GET /profiles/student/me": () => ({
      preferred_language: "Urdu",
      grade_id: "g1",
    }),

    "GET /ai-tutor/avatars": () => [
      {
        id: "a1",
        name: "Ustani Noor",
        persona: "A warm, patient teacher.",
        gestures: {},
        image_url: null,
        gesture_images: {},
        mouth_anchor: null,
      },
      {
        id: "a2",
        name: "Bhaiya Ali",
        persona: "A cheerful guide.",
        gestures: {},
        image_url: null,
        gesture_images: {},
        mouth_anchor: null,
      },
    ],

    "GET /ai-tutor/sessions": () => [],

    "POST /ai-tutor/sessions": ({ body }) => {
      calls.sessions.push(body);

      return {
        status: 201,
        body: {
          id: `s${calls.sessions.length}`,
          avatar_id: body.avatar_id,
          language: body.language,
          started_at: "2026-12-18T10:00:00Z",
          ended_at: null,
          model_config_id: "m",
        },
      };
    },

    "POST /ai-tutor/sessions/s1/end": () => (
      calls.end.push("s1"),
      { id: "s1", ended_at: "2026-12-18T10:30:00Z" }
    ),

    "POST /ai-tutor/sessions/s2/end": () => (
      calls.end.push("s2"),
      { id: "s2", ended_at: "2026-12-18T10:30:00Z" }
    ),

    "GET /ai-tutor/sessions/s1/messages": () => [],
    "GET /ai-tutor/sessions/s2/messages": () => [],

    "POST /ai-tutor/sessions/s1/chat": async ({ body }) => {
      calls.chat.push(body);
      await tick(60);

      const n = calls.chat.length;

      return {
        session_id: "s1",
        message_id: `m${n}`,
        language: calls.sessions[0].language,
        answer: n === 1
          ? "Do not worry, we will go step by step."
          : "Plants make food from light.",
        emotion: n === 1 ? "worry" : "smile",
        gesture: {
          name: n === 1 ? "worry" : "smile",
          identifier: "",
          image_url: null,
        },
      };
    },

    "POST /ai-tutor/sessions/s1/messages/m1/speech": () => (
      calls.speech.push("m1"),
      english
    ),

    "POST /ai-tutor/sessions/s1/messages/m2/speech": () => (
      calls.speech.push("m2"),
      english
    ),
  };

  return {
    routes: { ...base, ...overrides },
    calls,
  };
}

async function signIn(app, role = "student") {
  const { document } = app;

  document.getElementById("loginEmail").value = "sara@example.com";
  document.getElementById("loginPassword").value = "password123";

  document
    .getElementById("loginForm")
    ?.dispatchEvent(new app.window.Event("submit", { cancelable: true }));

  if (!document.getElementById("loginForm")) {
    document.getElementById("loginBtn").click();
  }

  await tick(60);
}

async function openCurriculum(app) {
  app.document
    .querySelector('.nav-btn[data-section="curriculum"]')
    .click();

  await tick(80);
}

async function openTutor(app) {
  app.document
    .querySelector('.nav-btn[data-section="ai-tutor"]')
    .click();

  await tick(120);
}

const $ = (first, second) => {
  const app = typeof first === "string" ? second : first;
  const id = typeof first === "string" ? first : second;

  return app.document.getElementById(id);
};
const phaseOf = (app) => $(app, "studentTutorPanel").dataset.phase;

function recordPhases(app) {
  const phases = [];
  const panel = $(app, "studentTutorPanel");

  new app.window.MutationObserver(() => {
    if (phases.at(-1) !== panel.dataset.phase) {
      phases.push(panel.dataset.phase);
    }
  }).observe(panel, {
    attributes: true,
    attributeFilter: ["data-phase"],
  });

  return phases;
}

async function startSession(app, language = "English") {
  [
    ...app.document.querySelectorAll("#tutorLangSeg button"),
  ].find((button) => button.dataset.lang === language).click();

  $("startTutorSession", app).click();
  await tick(80);
}

async function ask(app, text) {
  $("studentChatInput", app).value = text;

  $("studentChatForm", app).dispatchEvent(
    new app.window.Event("submit", { cancelable: true })
  );
}

async function setup(overrides = {}, behaviour = {}, role = "student") {
  const { routes, calls } = buildRoutes(overrides, role);
  let speech;
  let audio;

  const app = await loadApp(routes, {
    beforeParse: (window) => {
      speech = installSpeechSynthesis(window, behaviour);
      audio = installAudio(window, behaviour);
    },
  });

  app.calls = calls;
  app.speech = speech;
  app.audio = audio;

  const closeWindow = app.window.close.bind(app.window);

  app.window.close = () => {
    speech.cleanup();
    audio.forEach((item) => item.pause());
    closeWindow();
  };

  await signIn(app, role);

  return app;
}

// ---------------------------------------------------------------------------
// Page and student tutor visibility
// ---------------------------------------------------------------------------

test(
  "the page loads without script errors and the tutor panel is hidden before sign-in",
  async () => {
    const app = await loadApp({});

    assert.deepEqual(app.errors, []);
    assert.ok($(app, "studentTutorPanel").classList.contains("hidden"));

    app.window.close();
  }
);

test(
  "opening AI Tutor from the curriculum loads the tutor picker",
  opts,
  async () => {
    const app = await setup();

    await openCurriculum(app);

    assert.ok(
      !$("section-ai-tutor", app).classList.contains("active"),
      "curriculum navigation does not activate the tutor section"
    );

    await openTutor(app);

    assert.ok(
      $("section-ai-tutor", app).classList.contains("active"),
      "AI Tutor section becomes active"
    );

    assert.deepEqual(
      [...app.document.querySelectorAll("#tutorPicker .tutor-pick .nm")]
        .map((element) => element.textContent),
      ["Ustani Noor", "Bhaiya Ali"]
    );

    assert.equal(
      app.requests.filter((request) => request.path === "/ai-tutor/avatars").length,
      1,
      "tutor avatars are loaded when entering the tutor section"
    );

    assert.deepEqual(app.errors, []);

    app.window.close();
  }
);

test(
  "student sees the tutor picker with admin-named avatars and the built-in face",
  opts,
  async () => {
    const app = await setup();

    assert.ok(
      !$(app, "studentTutorPanel").classList.contains("hidden"),
      "tutor visible to students"
    );

    await openTutor(app);

    const cards = [
      ...app.document.querySelectorAll("#tutorPicker .tutor-pick"),
    ];

    assert.deepEqual(
      cards.map((card) => card.querySelector(".nm").textContent),
      ["Ustani Noor", "Bhaiya Ali"]
    );

    assert.equal(cards[0].getAttribute("aria-checked"), "true");

    const svg = app.document.querySelector(
      "#studentTutorPreview svg.tutor-svg"
    );

    assert.ok(svg, "built-in SVG avatar drawn");
    assert.ok(svg.querySelector(".viseme-mouth"), "viseme mouth attached");

    assert.equal(
      app.document.querySelector("#studentTutorPreview h4").textContent,
      "Ustani Noor"
    );

    const pressed = [
      ...app.document.querySelectorAll("#tutorLangSeg button"),
    ].find((button) => button.getAttribute("aria-pressed") === "true");

    assert.equal(pressed.dataset.lang, "Urdu");
    assert.deepEqual(app.errors, []);

    app.window.close();
  }
);

test("choosing another tutor changes the stage", opts, async () => {
  const app = await setup();

  await openTutor(app);

  app.document.querySelectorAll("#tutorPicker .tutor-pick")[1].click();
  await tick(40);

  assert.equal(
    app.document.querySelector("#studentTutorPreview h4").textContent,
    "Bhaiya Ali"
  );

  assert.equal(
    app.document.querySelectorAll("#tutorPicker .tutor-pick")[1]
      .getAttribute("aria-checked"),
    "true"
  );

  app.window.close();
});

// ---------------------------------------------------------------------------
// Full lesson
// ---------------------------------------------------------------------------

test(
  "full lesson: ask with page context, tutor reacts, speaks with lip-sync, then listens",
  opts,
  async () => {
    const app = await setup();

    await openTutor(app);

    const phases = recordPhases(app);

    await startSession(app, "English");

    assert.deepEqual(app.calls.sessions[0], {
      avatar_id: "a1",
      language: "English",
    });

    assert.ok(!$(app, "studentChat").classList.contains("hidden"));
    assert.equal(
      app.document.querySelectorAll("#tutorSuggestions .chip-btn").length,
      4
    );
    assert.equal($(app, "studentChatInput").disabled, false);

    // Reading a page and pressing "Ask tutor" shares it with the tutor.
    app.window.dispatchEvent(
      new app.window.CustomEvent("curriculum-page-selected", {
        detail: {
          pageNo: 12,
          text: "Photosynthesis uses light.",
          bookTitle: "Science 5",
          chapterTitle: "Plants",
        },
      })
    );

    assert.ok(!$(app, "tutorContext").classList.contains("hidden"));

    assert.match(
      $(app, "tutorContextLabel").textContent,
      /Science 5.*page 12/
    );

    await ask(app, "I don't understand this page");
    await tick(5);

    assert.ok(app.document.querySelector(".bubble.typing-row"));
    assert.equal(phaseOf(app), "thinking");

    assert.equal(
      $("studentTutorPanel", app).dataset.expression,
      "thinking"
    );

    await tick(120);

    assert.equal(
      app.calls.chat[0].message,
      "I don't understand this page"
    );

    assert.deepEqual(app.calls.chat[0].page_context, {
      book_title: "Science 5",
      chapter_title: "Plants",
      page_no: 12,
      text: "Photosynthesis uses light.",
    });

    assert.equal(
      $("studentTutorPanel", app).dataset.expression,
      "worry"
    );

    assert.equal(
      app.document.querySelector(
        "#studentTutorPreview .tutor-expression-label"
      ).textContent,
      "Concerned"
    );

    assert.equal(app.audio.length, 1);

    const bubble = app.document.querySelector(
      ".bubble.assistant:not(.typing-row)"
    );

    assert.equal(
      bubble.querySelector(".bubble-text").textContent,
      "Do not worry, we will go step by step."
    );

    assert.equal(
      bubble.querySelector(".mood").textContent,
      "Concerned"
    );

    // While speaking, the lip-sync mouth is visible and really moving.
    const svg = app.document.querySelector(
      "#studentTutorPreview svg.tutor-svg"
    );

    const opens = new Set();
    let sawLipSync = false;

    for (let i = 0; i < 40 && phaseOf(app) !== "idle"; i += 1) {
      if (svg.classList.contains("is-lipsync")) {
        sawLipSync = true;
      }

      opens.add(svg.querySelector(".viseme-mouth").dataset.open);

      await tick(25);
    }

    assert.ok(sawLipSync, "speaking mouth shown");
    assert.ok(
      opens.size > 8,
      `mouth took many different shapes (${opens.size})`
    );

    await tick(300);

    assert.equal(phaseOf(app), "idle");

    assert.ok(
      !svg.classList.contains("is-lipsync"),
      "resting mouth returns after speech"
    );

    for (const expected of [
      "thinking",
      "processing",
      "speaking",
      "idle",
    ]) {
      assert.ok(
        phases.includes(expected),
        `phase ${expected} seen in ${phases}`
      );
    }

    assert.ok(
      phases.indexOf("thinking") < phases.indexOf("processing") &&
      phases.indexOf("processing") < phases.indexOf("speaking")
    );

    await tick(1100);

    assert.equal(
      $("studentTutorPanel", app).dataset.expression,
      "listening",
      "attentive again after speaking"
    );

    assert.deepEqual(app.errors, []);

    app.window.close();
  }
);

// ---------------------------------------------------------------------------
// Pause, resume and stop
// ---------------------------------------------------------------------------

test(
  "pause, resume and stop control playback and the mouth",
  opts,
  async () => {
    const app = await setup({}, { durationSec: 40 });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(150);

    assert.equal(phaseOf(app), "speaking");

    const audio = app.audio[0];

    // Pause
    $("tutorPlayPause", app).click();
    await tick(20);

    assert.equal(phaseOf(app), "paused");

    assert.equal(audio.paused, true, "server audio is paused");
    const frozen = audio.currentTime;
    await tick(80);
    assert.equal(audio.currentTime, frozen, "audio clock is frozen while paused");

    await tick(250);

    const svg = app.document.querySelector(
      "#studentTutorPreview svg.tutor-svg"
    );

    assert.ok(
      Number(svg.querySelector(".viseme-mouth").dataset.open) < 1,
      "mouth closed while paused"
    );

    assert.equal(
      $("tutorPlayPause", app).getAttribute("aria-label"),
      "Resume"
    );

    // Resume
    $("tutorPlayPause", app).click();
    await tick(60);

    assert.equal(phaseOf(app), "speaking");

    assert.ok(
      audio.currentTime > frozen,
      "resumes from where it paused"
    );

    // Stop
    $("tutorStop", app).click();
    await tick(250);

    assert.equal(phaseOf(app), "idle");

    assert.equal(audio.paused, true, "server audio source stopped");

    assert.ok(!svg.classList.contains("is-lipsync"));
    assert.deepEqual(app.errors, []);

    app.window.close();
  }
);

// ---------------------------------------------------------------------------
// Speech interruption and browser-native speech
// ---------------------------------------------------------------------------

test(
  "asking a new question interrupts the tutor mid-sentence",
  opts,
  async () => {
    const app = await setup({}, { durationSec: 60 });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "First question");
    await tick(150);

    assert.equal(phaseOf(app), "speaking");

    const first = app.audio[0];

    await ask(app, "Second question");
    await tick(10);

    assert.equal(first.paused, true, "first server audio stopped at once");
    assert.equal(phaseOf(app), "thinking");

    await tick(200);

    assert.equal(app.calls.chat.length, 2);
    assert.equal(app.audio.length, 2);
    assert.equal(app.calls.speech.length, 2);
    assert.equal(phaseOf(app), "speaking");
    assert.deepEqual(app.errors, []);

    app.window.close();
  }
);

test(
  "student replies use server audio and its measured viseme timeline",
  opts,
  async () => {
    const app = await setup();

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(250);

    assert.equal(app.audio.length, 1);
    assert.equal(app.calls.speech.length, 1, "server speech endpoint is requested");
    assert.ok($("tutorApprox", app).classList.contains("hidden"), "server lip-sync is measured, not approximate");

    await tick(1200);

    assert.equal(phaseOf(app), "idle");

    await ask(app, "Another");
    await tick(250);

    assert.equal(app.audio.length, 2);
    assert.equal(app.calls.speech.length, 2);

    app.window.close();
  }
);

test(
  "Urdu without an installed voice explains what to do instead of failing silently",
  opts,
  async () => {
    const app = await setup({
      "POST /ai-tutor/sessions/s1/messages/m1/speech": () => ({
        status: 503,
        body: { detail: "not installed" },
      }),
    });

    app.window.speechSynthesis = {
      getVoices: () => [{ lang: "en-US" }],
      addEventListener() {},
      removeEventListener() {},
      cancel() {},
      speak() {},
      pause() {},
      resume() {},
    };

    app.window.SpeechSynthesisUtterance = class {};

    await openTutor(app);
    await startSession(app, "Urdu");
    await ask(app, "سمجھائیں");
    await tick(300);

    assert.match(
      $("studentChatStatus", app).textContent,
      /No Urdu voice/
    );

    assert.equal(phaseOf(app), "idle");
    assert.equal(app.audio.length, 0, "failed server TTS does not create audio");
    assert.equal(app.speech.utterances.length, 0, "no Urdu browser voice was available");

    app.window.close();
  }
);

test(
  "browser-native speech remains available when server TTS is unavailable",
  opts,
  async () => {
    const app = await setup({
      "POST /ai-tutor/sessions/s1/messages/m1/speech": () => ({
        status: 503,
        body: { detail: "server speech unavailable" },
      }),
    });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(250);

    assert.equal(app.requests.filter((request) => request.path.endsWith("/speech")).length, 1);
    assert.equal(app.audio.length, 0);
    assert.equal(app.speech.utterances.length, 1);
    assert.ok(!$("tutorApprox", app).classList.contains("hidden"));
    assert.match($("studentChatStatus", app).textContent, /Accurate server speech is unavailable/);

    app.window.close();
  }
);

test(
  "autoplay blocked by the browser: the tutor offers a play button instead of staying silent",
  opts,
  async () => {
    const app = await setup({}, {
      blockNext: true,
      durationSec: 20,
    });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(150);

    assert.equal(phaseOf(app), "blocked");

    assert.match(
      $("studentChatStatus", app).textContent,
      /blocked automatic sound/
    );

    assert.equal($("tutorPlayPause", app).disabled, false);

    $("tutorPlayPause", app).click();
    await tick(150);

    assert.equal(phaseOf(app), "speaking");

    app.window.close();
  }
);

// ---------------------------------------------------------------------------
// Error handling and language switching
// ---------------------------------------------------------------------------

test(
  "a failed question restores the text and shows a worried tutor",
  opts,
  async () => {
    const app = await setup({
      "POST /ai-tutor/sessions/s1/chat": () => ({
        status: 502,
        body: { detail: "The AI provider is unavailable." },
      }),
    });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Will this work?");
    await tick(120);

    assert.equal(
      $("studentChatInput", app).value,
      "Will this work?"
    );

    assert.match(
      $("studentChatStatus", app).textContent,
      /provider is unavailable/
    );

    assert.equal(
      $("studentTutorPanel", app).dataset.expression,
      "worry"
    );

    assert.equal($("studentChatInput", app).disabled, false);

    app.window.close();
  }
);

test(
  "switching language mid-session starts a new session after confirmation",
  opts,
  async () => {
    const app = await setup();

    await openTutor(app);
    await startSession(app, "English");

    [
      ...app.document.querySelectorAll("#tutorLangSeg button"),
    ].find((button) => button.dataset.lang === "Urdu").click();

    assert.ok(!$("tutorSwitchBar", app).classList.contains("hidden"));
    assert.equal(
      app.calls.sessions.length,
      1,
      "nothing changes until confirmed"
    );

    $("tutorSwitchConfirm", app).click();
    await tick(200);

    assert.deepEqual(app.calls.end, ["s1"]);

    assert.deepEqual(
      app.calls.sessions.map((session) => session.language),
      ["English", "Urdu"]
    );

    assert.ok($("tutorSwitchBar", app).classList.contains("hidden"));

    assert.equal(
      app.document.querySelector("#tutorSuggestions .chip-btn").textContent,
      "اس صفحے کو آسان الفاظ میں سمجھائیں"
    );

    app.window.close();
  }
);

// ---------------------------------------------------------------------------
// Session lifecycle and access control
// ---------------------------------------------------------------------------

test(
  "ending a session stops speech and closes the conversation",
  opts,
  async () => {
    const app = await setup({}, { durationSec: 60 });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(150);

    $("endTutorSession", app).click();
    await tick(150);

    assert.deepEqual(app.calls.end, ["s1"]);
    assert.equal(app.speech.speaking, false);

    assert.ok($("studentChat", app).classList.contains("hidden"));
    assert.ok($("endTutorSession", app).classList.contains("hidden"));

    assert.equal($("startTutorSession", app).disabled, false);

    app.window.close();
  }
);

test(
  "leaving the curriculum page stops the tutor",
  opts,
  async () => {
    const app = await setup({}, { durationSec: 60 });

    await openTutor(app);
    await startSession(app, "English");
    await ask(app, "Explain");
    await tick(150);

    assert.equal(phaseOf(app), "speaking");

    app.document
      .querySelector('.nav-btn[data-section="dashboard"]')
      .click();

    await tick(250);

    assert.equal(app.speech.speaking, false);
    assert.notEqual(phaseOf(app), "speaking");

    app.window.close();
  }
);

test(
  "parents never see the tutor panel",
  opts,
  async () => {
    const app = await setup({}, {}, "parent");

    assert.ok(
      $("studentTutorPanel", app).classList.contains("hidden")
    );

    assert.equal(
      app.requests.filter((request) =>
        request.path.startsWith("/ai-tutor")
      ).length,
      0,
      "no tutor API calls for a parent"
    );

    app.window.close();
  }
);
