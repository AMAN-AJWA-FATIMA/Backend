/**
 * Lip-sync tests. Run with:  node --test tests/web/
 *
 * Needs the speech fixtures (python tests/web/make_speech_fixtures.py).
 * No dependencies: uses Node's built-in test runner.
 */
"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const V = require("../../web/js/tutor/visemes.js");
const E = require("../../web/js/tutor/expressions.js");
const P = require("../../web/js/tutor/lipsync-player.js");
const A = require("../../web/js/tutor/audio-source.js");
const F = require("../../web/js/tutor/speech-fallback.js");

const FIXTURES = path.join(__dirname, "fixtures");
const hasFixtures = fs.existsSync(path.join(FIXTURES, "english.json"));
const needsFixtures = { skip: hasFixtures ? false : "run make_speech_fixtures.py first" };

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function loadFixture(slug) {
  const clip = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8"));
  const wav = fs.readFileSync(path.join(FIXTURES, `${slug}.wav`));

  // Minimal RIFF parser: find the "data" chunk of 16-bit mono PCM.
  let offset = 12;
  let rate = 22050;
  let data = null;
  while (offset + 8 <= wav.length) {
    const id = wav.toString("ascii", offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    if (id === "fmt ") rate = wav.readUInt32LE(offset + 12);
    if (id === "data") {
      data = wav.subarray(offset + 8, offset + 8 + size);
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const samples = new Int16Array(data.buffer, data.byteOffset, data.length / 2);
  return { clip, samples, rate };
}

/** Loudness per `hopMs`, computed from the raw samples only (independent of the server). */
function audioLoudness(samples, rate, hopMs) {
  const window = Math.floor((rate * hopMs) / 1000);
  const out = [];
  for (let start = 0; start < samples.length; start += window) {
    let sum = 0;
    const end = Math.min(samples.length, start + window);
    for (let i = start; i < end; i += 1) sum += samples[i] * samples[i];
    out.push(Math.sqrt(sum / (end - start)));
  }
  const peak = Math.max(...out) || 1;
  return out.map((v) => v / peak);
}

function pearson(a, b) {
  const n = Math.min(a.length, b.length);
  const meanA = a.slice(0, n).reduce((s, v) => s + v, 0) / n;
  const meanB = b.slice(0, n).reduce((s, v) => s + v, 0) / n;
  let cov = 0;
  let varA = 0;
  let varB = 0;
  for (let i = 0; i < n; i += 1) {
    cov += (a[i] - meanA) * (b[i] - meanB);
    varA += (a[i] - meanA) ** 2;
    varB += (b[i] - meanB) ** 2;
  }
  return cov / Math.sqrt(varA * varB);
}

/** Fake animation-frame scheduler driven by the test. */
function createClock() {
  const state = { time: 0, queue: [], nextId: 1, cancelled: new Set() };
  return {
    state,
    raf(fn) {
      const id = state.nextId++;
      state.queue.push({ id, fn });
      return id;
    },
    caf(id) {
      state.cancelled.add(id);
    },
    now: () => state.time,
    /** Advance time by `ms` and run the callbacks scheduled so far. */
    step(ms) {
      state.time += ms;
      const due = state.queue;
      state.queue = [];
      for (const item of due) if (!state.cancelled.has(item.id)) item.fn(state.time);
    },
  };
}

/** Scriptable playback source. */
function createFakeSource() {
  let handlers = {};
  const source = {
    positionMs: 0,
    log: [],
    startError: null,
    bind(next) {
      handlers = next;
    },
    start() {
      source.log.push("start");
      if (source.startError) return Promise.reject(source.startError);
      handlers.played();
      return Promise.resolve();
    },
    pause() {
      source.log.push("pause");
      handlers.paused();
    },
    resume() {
      source.log.push("resume");
      handlers.played();
      return Promise.resolve();
    },
    stop() {
      source.log.push("stop");
    },
    currentMs: () => source.positionMs,
    fireEnded: () => handlers.ended(),
    fireError: () => handlers.error(),
  };
  return source;
}

function newPlayer(clock) {
  const frames = [];
  const states = [];
  const active = [];
  const player = new P.LipSyncPlayer({
    render: (params, energy, viseme) => frames.push({ params, energy, viseme }),
    setActive: (value) => active.push(value),
    onState: (state) => states.push(state),
    raf: clock.raf,
    caf: clock.caf,
    now: clock.now,
  });
  return { player, frames, states, active };
}

const flush = () => new Promise((resolve) => setImmediate(resolve));

// ---------------------------------------------------------------------------
// shapes and geometry
// ---------------------------------------------------------------------------

test("every viseme has a shape and draws finite SVG geometry for every emotion", () => {
  for (const emotion of E.EXPRESSIONS) {
    const face = E.speakingFace(emotion);
    for (const name of V.VISEMES) {
      for (const energy of [0, 0.5, 1]) {
        const g = V.geometry(V.shapeFor(name), face, energy);
        assert.match(g.cavity, /^M[-\d. ]+C/);
        assert.ok(!g.cavity.includes("NaN"), `${name}/${emotion}`);
        for (const rect of [g.upperTeeth, g.lowerTeeth, g.lipCover]) {
          assert.ok(rect.width >= 0 && rect.height >= 0);
        }
      }
    }
  }
});

test("vowels open the mouth in the expected order and closed sounds stay shut", () => {
  const open = (name) => V.geometry(V.shapeFor(name), E.speakingFace("smile"), 1).open;
  assert.ok(open("AA") > open("EH"));
  assert.ok(open("EH") > open("IH"));
  assert.ok(open("OH") > open("UW"));
  assert.equal(open("REST"), 0);
  assert.equal(open("MBP"), 0);
  assert.ok(open("FV") < open("AA") / 2);
});

test("rounded vowels are narrower than spread vowels", () => {
  const width = (name) => {
    const g = V.geometry(V.shapeFor(name), E.speakingFace("smile"), 1);
    return g.upperTeeth.width;
  };
  assert.ok(width("UW") < width("AA"));
  assert.ok(width("OH") < width("IH"));
});

test("emotion keeps its corners while speaking", () => {
  const cornerY = (emotion) =>
    Number(V.geometry(V.shapeFor("AA"), E.speakingFace(emotion), 1).cavity.split(" ")[1]);
  assert.ok(cornerY("worry") > cornerY("smile"), "worried corners sit lower than smiling ones");
});

test("blend interpolates and is exact at both ends", () => {
  const a = V.shapeFor("REST");
  const b = V.shapeFor("AA");
  assert.equal(V.blend(a, b, 0).open, 0);
  assert.equal(V.blend(a, b, 1).open, 30);
  assert.equal(V.blend(a, b, 0.5).open, 15);
});

test("expression table covers the five gestures with the original mouth lines", () => {
  assert.deepEqual(E.EXPRESSIONS, ["smile", "worry", "angry", "thinking", "listening"]);
  assert.equal(E.FACES.smile.mouth, "M319 331 Q357 360 399 331");
  assert.equal(E.normaliseExpression("laughing"), "smile");
});

// ---------------------------------------------------------------------------
// sampling a timeline
// ---------------------------------------------------------------------------

const TINY = {
  visemes: [
    { start_ms: 0, end_ms: 100, viseme: "REST", phoneme: "_" },
    { start_ms: 100, end_ms: 300, viseme: "AA", phoneme: "a" },
    { start_ms: 300, end_ms: 400, viseme: "MBP", phoneme: "m" },
  ],
  energy: [0, 0, 0, 0, 0, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100],
  energy_hop_ms: 20,
};

test("sampling picks the viseme being spoken at that instant", () => {
  assert.equal(P.sampleClip(TINY, 50).viseme, "REST");
  assert.equal(P.sampleClip(TINY, 200).viseme, "AA");
  assert.equal(P.sampleClip(TINY, 350).viseme, "MBP");
  assert.equal(P.sampleClip(TINY, 9999).viseme, "REST", "after the clip the mouth is shut");
  assert.equal(P.sampleClip(TINY, -20).viseme, "REST");
});

test("the mouth glides into a new shape instead of snapping", () => {
  const before = P.sampleClip(TINY, 99).params.open;
  const start = P.sampleClip(TINY, 101).params.open;
  const mid = P.sampleClip(TINY, 100 + P.TRANSITION_MS / 2).params.open;
  const settled = P.sampleClip(TINY, 100 + P.TRANSITION_MS + 10).params.open;

  assert.ok(start - before < 3, "no jump at the boundary");
  assert.ok(mid > start && mid < settled, "opens progressively");
  assert.ok(settled > 27, `fully open once the sound is established (${settled})`);
});

test("frame-to-frame change stays small across a whole real utterance", needsFixtures, () => {
  for (const slug of ["english", "urdu"]) {
    const { clip } = loadFixture(slug);
    let previous = 0;
    let worst = 0;
    for (let ms = 0; ms < clip.duration_ms; ms += 1000 / 60) {
      const open = P.sampleClip(clip, ms).params.open;
      worst = Math.max(worst, Math.abs(open - previous));
      previous = open;
    }
    // Opening from shut to a wide vowel (30 px) takes several frames: never a pop.
    console.log(`  ${slug}: largest single-frame change ${worst.toFixed(1)} px`);
    assert.ok(worst < 8, `${slug}: largest per-frame jump was ${worst.toFixed(1)} px`);
  }
});

test("findSegment handles boundaries and gaps", () => {
  const segments = TINY.visemes;
  assert.equal(P.findSegment(segments, 0), 0);
  assert.equal(P.findSegment(segments, 99), 0);
  assert.equal(P.findSegment(segments, 100), 1);
  assert.equal(P.findSegment(segments, 399), 2);
  assert.equal(P.findSegment(segments, 400), -1);
  assert.equal(P.findSegment([], 10), -1);
});

// ---------------------------------------------------------------------------
// playback states: start, pause, resume, interrupt, completion
// ---------------------------------------------------------------------------

test("playing: frames follow the source clock", async () => {
  const clock = createClock();
  const { player, frames, states, active } = newPlayer(clock);
  const source = createFakeSource();

  player.play(TINY, source);
  await flush();
  assert.equal(player.state, "playing");
  assert.deepEqual(active, [true]);

  source.positionMs = 200 - P.LEAD_MS; // the player looks LEAD_MS ahead
  clock.step(16);
  assert.equal(frames.at(-1).viseme, "AA");

  source.positionMs = 350 - P.LEAD_MS;
  clock.step(16);
  assert.equal(frames.at(-1).viseme, "MBP");
  assert.deepEqual(states, ["playing"]);
});

test("pause freezes the audio clock and the mouth glides shut", async () => {
  const clock = createClock();
  const { player, frames, states } = newPlayer(clock);
  const source = createFakeSource();

  player.play(TINY, source);
  await flush();
  source.positionMs = 200 - P.LEAD_MS;
  clock.step(16);
  assert.ok(player.lastParams.open > 29, "mouth is wide open before pausing");

  player.pause();
  assert.equal(player.state, "paused");

  const count = frames.length;
  for (let i = 0; i < 20; i += 1) clock.step(16);
  assert.ok(frames.length > count, "settle frames were drawn");
  assert.ok(frames.at(-1).params.open < 0.5, "mouth is closed while paused");

  // Opening decreases monotonically (no wobble) while settling.
  const opens = frames.slice(count).map((f) => f.params.open);
  for (let i = 1; i < opens.length; i += 1) assert.ok(opens[i] <= opens[i - 1] + 1e-9);

  assert.deepEqual(states, ["playing", "paused"]);
});

test("resume continues from the audio position, not from the start", async () => {
  const clock = createClock();
  const { player, frames, states } = newPlayer(clock);
  const source = createFakeSource();

  player.play(TINY, source);
  await flush();
  source.positionMs = 150;
  clock.step(16);
  player.pause();
  for (let i = 0; i < 15; i += 1) clock.step(16);

  player.resume();
  await flush();
  assert.equal(player.state, "playing");
  source.positionMs = 180 - P.LEAD_MS;
  clock.step(16);

  assert.equal(frames.at(-1).viseme, "AA");
  assert.deepEqual(states, ["playing", "paused", "playing"]);
  assert.deepEqual(source.log, ["start", "pause", "resume"]);
});

test("interrupting stops the source, resolves 'interrupted' and closes the mouth", async () => {
  const clock = createClock();
  const { player, states, active } = newPlayer(clock);
  const source = createFakeSource();

  const result = player.play(TINY, source);
  await flush();
  source.positionMs = 200;
  clock.step(16);

  player.stop();
  assert.equal(await result, "interrupted");
  assert.ok(source.log.includes("stop"));
  for (let i = 0; i < 20; i += 1) clock.step(16);
  assert.equal(active.at(-1), false, "speaking mouth hidden after settling");
  assert.deepEqual(states, ["playing", "interrupted"]);
});

test("starting a new clip interrupts the one that is playing", async () => {
  const clock = createClock();
  const { player } = newPlayer(clock);
  const first = createFakeSource();
  const second = createFakeSource();

  const firstResult = player.play(TINY, first);
  await flush();
  const secondResult = player.play(TINY, second);
  await flush();

  assert.equal(await firstResult, "interrupted");
  assert.ok(first.log.includes("stop"));
  assert.equal(player.state, "playing");

  second.fireEnded();
  assert.equal(await secondResult, "ended");
});

test("completion resolves 'ended', settles the mouth and releases the source", async () => {
  const clock = createClock();
  const { player, states, active } = newPlayer(clock);
  const source = createFakeSource();

  const result = player.play(TINY, source);
  await flush();
  source.positionMs = 390;
  clock.step(16);
  source.fireEnded();

  assert.equal(await result, "ended");
  assert.equal(player.state, "ended");
  assert.ok(source.log.includes("stop"));
  for (let i = 0; i < 20; i += 1) clock.step(16);
  assert.equal(active.at(-1), false);
  assert.deepEqual(states, ["playing", "ended"]);
});

test("autoplay blocked by the browser is reported, not swallowed", async () => {
  const clock = createClock();
  const { player, states } = newPlayer(clock);
  const source = createFakeSource();
  const blocked = new Error("play() failed");
  blocked.name = "NotAllowedError";
  source.startError = blocked;

  assert.equal(await player.play(TINY, source), "blocked");
  assert.deepEqual(states, ["blocked"]);
});

test("a playback error is reported", async () => {
  const clock = createClock();
  const { player } = newPlayer(clock);
  const source = createFakeSource();

  const result = player.play(TINY, source);
  await flush();
  source.fireError();
  assert.equal(await result, "error");
});

test("pause is ignored when nothing is playing", () => {
  const clock = createClock();
  const { player } = newPlayer(clock);
  player.pause();
  player.resume();
  player.stop();
  assert.equal(player.state, "idle");
});

// ---------------------------------------------------------------------------
// <audio> source
// ---------------------------------------------------------------------------

function fakeAudioEnvironment() {
  const revoked = [];
  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.currentTime = 0;
      this.ended = false;
      this.listeners = {};
      this.calls = [];
    }
    addEventListener(name, fn) {
      this.listeners[name] = fn;
    }
    play() {
      this.calls.push("play");
      this.listeners.play();
      return Promise.resolve();
    }
    pause() {
      this.calls.push("pause");
      this.listeners.pause();
    }
  }
  return {
    revoked,
    env: {
      Audio: FakeAudio,
      Blob: class {
        constructor(parts, options) {
          this.parts = parts;
          this.type = options.type;
        }
      },
      URL: { createObjectURL: () => "blob:fake", revokeObjectURL: (u) => revoked.push(u) },
    },
  };
}

test("audio source decodes base64, reports the element clock and cleans up", () => {
  const { env, revoked } = fakeAudioEnvironment();
  global.atob = (s) => Buffer.from(s, "base64").toString("binary");
  const source = A.createAudioSource(
    { audio_base64: Buffer.from("RIFFdata").toString("base64"), audio_mime: "audio/wav" },
    env
  );
  const seen = [];
  source.bind({ played: () => seen.push("played"), paused: () => seen.push("paused"), ended: () => seen.push("ended") });

  source.start();
  source.audio.currentTime = 1.5;
  assert.equal(source.currentMs(), 1500);

  source.pause();
  source.audio.ended = true; // the browser fires "pause" just before "ended"
  source.audio.listeners.pause();
  source.audio.listeners.ended();
  assert.deepEqual(seen, ["played", "paused", "ended"], "pause at the very end is not reported twice");

  source.stop();
  assert.deepEqual(revoked, ["blob:fake"]);
  source.stop();
  assert.equal(revoked.length, 1, "the object URL is revoked once");
});

// ---------------------------------------------------------------------------
// real speech: English and Urdu
// ---------------------------------------------------------------------------

/**
 * Replay a real utterance at 60 fps through the real player and record how
 * wide the mouth is at each 20 ms of the audio.
 */
function replay(clip, options) {
  const clock = createClock();
  const opens = [];
  const stats = {};
  const player = new P.LipSyncPlayer({
    render: (params, energy) => {
      const g = V.geometry(params, E.speakingFace("smile"), energy);
      stats.last = g.open;
    },
    setActive: () => {},
    raf: clock.raf,
    caf: clock.caf,
    now: clock.now,
  });
  const source = createFakeSource();
  player.play(clip, source);

  const hop = 20;
  const frame = 1000 / 60;
  const grid = Math.ceil(clip.duration_ms / hop);
  const byGrid = new Array(grid).fill(0);

  return Promise.resolve().then(async () => {
    await flush();
    for (let t = 0; t < clip.duration_ms; t += frame) {
      source.positionMs = t + (options.shiftMs || 0);
      clock.step(frame);
      byGrid[Math.min(grid - 1, Math.floor(t / hop))] = stats.last;
    }
    return byGrid;
  });
}

function withoutEnergy(clip) {
  return { ...clip, energy: [] };
}

for (const [slug, label] of [["english", "English"], ["urdu", "Urdu"]]) {
  test(`${label}: mouth opening tracks the real audio loudness`, needsFixtures, async () => {
    const { clip, samples, rate } = loadFixture(slug);
    const loudness = audioLoudness(samples, rate, 20);

    // Grade the viseme timeline alone (energy removed) and the full player.
    const aligned = pearson(await replay(withoutEnergy(clip), {}), loudness);
    const full = pearson(await replay(clip, {}), loudness);
    const late = pearson(await replay(withoutEnergy(clip), { shiftMs: -400 }), loudness);
    const early = pearson(await replay(withoutEnergy(clip), { shiftMs: 400 }), loudness);

    // Random baseline: same amount of movement, no relation to the audio.
    let seed = 7;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
    const random = pearson(loudness.map(() => rand() * 30), loudness);

    console.log(
      `  ${label}: visemes only r=${aligned.toFixed(3)} | with energy r=${full.toFixed(3)} | ` +
        `400 ms late r=${late.toFixed(3)} | 400 ms early r=${early.toFixed(3)} | random r=${random.toFixed(3)}`
    );

    assert.ok(aligned > 0.5, `visemes alone should follow the audio (r=${aligned})`);
    assert.ok(full > aligned, "adding the loudness envelope improves the match");
    assert.ok(aligned > late + 0.2, "a 400 ms late mouth is clearly worse");
    assert.ok(aligned > early + 0.2, "a 400 ms early mouth is clearly worse");
    assert.ok(Math.abs(random) < 0.2, "random movement does not correlate");
  });

  test(`${label}: the mouth is shut in pauses and open on vowels`, needsFixtures, async () => {
    const { clip, samples, rate } = loadFixture(slug);
    const loudness = audioLoudness(samples, rate, 20);
    const mouth = await replay(withoutEnergy(clip), {});

    const quiet = [];
    const loud = [];
    loudness.forEach((level, i) => (level < 0.04 ? quiet : level > 0.5 ? loud : []).push(mouth[i]));
    const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;

    console.log(`  ${label}: mean opening in silence ${mean(quiet).toFixed(1)} px, in loud speech ${mean(loud).toFixed(1)} px`);
    assert.ok(quiet.length > 10 && loud.length > 50);
    // The mouth needs ~100 ms to close after a sound, so silence frames that
    // directly follow speech are not perfectly shut: compare, don't demand zero.
    assert.ok(mean(quiet) < 8);
    assert.ok(mean(loud) > 2.5 * mean(quiet) + 3);
  });

  test(`${label}: pause, resume and interrupt on real speech`, needsFixtures, async () => {
    const { clip } = loadFixture(slug);
    const clock = createClock();
    const { player, states } = newPlayer(clock);
    const source = createFakeSource();

    const result = player.play(clip, source);
    await flush();
    source.positionMs = clip.duration_ms / 3;
    clock.step(16);
    player.pause();
    for (let i = 0; i < 15; i += 1) clock.step(16);
    assert.ok(player.lastParams.open < 0.5);

    player.resume();
    await flush();
    source.positionMs = clip.duration_ms / 2;
    clock.step(16);
    player.stop();

    assert.equal(await result, "interrupted");
    assert.deepEqual(states, ["playing", "paused", "playing", "interrupted"]);
  });
}

// ---------------------------------------------------------------------------
// browser-speech fallback
// ---------------------------------------------------------------------------

test("estimated timelines are contiguous and mark pauses", () => {
  for (const [text, language] of [["Hello, how are you?", "English"], ["السلام علیکم، آپ کیسے ہیں؟", "Urdu"]]) {
    const clip = F.estimateClip(text, language, 1);
    assert.equal(clip.visemes[0].start_ms, 0);
    for (let i = 1; i < clip.visemes.length; i += 1) {
      assert.ok(clip.visemes[i].start_ms >= clip.visemes[i - 1].end_ms - 1);
    }
    assert.ok(clip.visemes.some((v) => v.viseme === "REST" && v.end_ms - v.start_ms >= 190), "comma pause");
    assert.equal(clip.approximate, true);
    for (let i = 1; i < clip.charTimes.length; i += 1) assert.ok(clip.charTimes[i] >= clip.charTimes[i - 1]);
  }
});

test("estimated shapes follow the letters", () => {
  const names = (text, language) => F.estimateClip(text, language, 1).visemes.map((v) => v.viseme);
  assert.deepEqual(names("map", "English"), ["MBP", "AA", "MBP"]);
  assert.ok(names("think", "English").includes("TH"));
  assert.ok(names("ship", "English").includes("SH"));
  assert.ok(names("باب", "Urdu").includes("MBP"));
  assert.ok(names("آپ", "Urdu").includes("AA"));
});

test("a slower speaking rate stretches the estimated timeline", () => {
  const fast = F.estimateClip("hello there", "English", 1).duration_ms;
  const slow = F.estimateClip("hello there", "English", 0.5).duration_ms;
  assert.ok(slow > fast * 1.8);
});

test("word boundaries pull the estimated clock toward the browser's progress", () => {
  let wall = 0;
  const clip = F.estimateClip("hello wonderful world", "English", 1);
  const spoken = [];
  const synth = {
    cancel() {},
    speak(u) {
      spoken.push(u);
    },
    pause() {},
    resume() {},
  };
  class Utterance {}
  const source = F.createBrowserSpeechSource({
    text: "hello wonderful world",
    clip,
    language: "English",
    synth,
    Utterance,
    now: () => wall,
  });
  const played = [];
  source.bind({ played: () => played.push(1) });
  source.start();
  const utterance = spoken[0];

  wall = 100;
  utterance.onstart();
  wall = 300; // 200 ms of speech so far
  assert.equal(Math.round(source.currentMs()), 200);

  // The browser says "wonderful" (char 6) begins now: the estimate for that
  // word is later than 200 ms, so the clock should be nudged forward.
  utterance.onboundary({ name: "word", charIndex: 6 });
  assert.ok(source.currentMs() > 200);

  // Pausing freezes the clock.
  wall = 400;
  utterance.onpause();
  const frozen = source.currentMs();
  wall = 900;
  assert.equal(source.currentMs(), frozen);
  utterance.onresume();
  wall = 1000;
  assert.ok(source.currentMs() > frozen);
});

test("voices are chosen per language", () => {
  const voices = [{ lang: "en-GB" }, { lang: "ur-PK" }, { lang: "fr-FR" }];
  assert.equal(F.pickVoice("English", voices).lang, "en-GB");
  assert.equal(F.pickVoice("Urdu", voices).lang, "ur-PK");
  assert.equal(F.pickVoice("Urdu", [{ lang: "en-US" }]), null);
});

test("speech text is cleaned of markup before reading aloud", () => {
  assert.equal(F.cleanSpeechText("**Great** work 🎉! See [this](https://x.io) `code`"), "Great work ! See this code");
});
