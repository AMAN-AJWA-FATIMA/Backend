
/** Shared test helpers for browser speech and legacy audio fixtures. */
"use strict";

const fs = require("node:fs");
const path = require("node:path");

const FIXTURES = path.join(__dirname, "fixtures");
const hasFixtures = fs.existsSync(path.join(FIXTURES, "english.json"));

const SPEED = 20;

function speechPayload(slug) {
  const clip = JSON.parse(fs.readFileSync(path.join(FIXTURES, `${slug}.json`), "utf8"));
  const wav = fs.readFileSync(path.join(FIXTURES, `${slug}.wav`));
  return {
    language: clip.language,
    engine: "espeak-ng",
    sample_rate: 22050,
    duration_ms: clip.duration_ms,
    audio_mime: "audio/wav",
    audio_base64: wav.toString("base64"),
    visemes: clip.visemes,
    energy_hop_ms: clip.energy_hop_ms,
    energy: clip.energy,
  };
}

/** Controllable browser SpeechSynthesis implementation for jsdom. */
function installSpeechSynthesis(window, behaviour = {}) {
  const utterances = [];
  let active = null;
  let timer = null;
  let startedAt = 0;
  let elapsed = 0;
  let paused = false;

  const duration = () => (behaviour.durationSec || 1.1) * 1000;

  function stopTimer() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function finish() {
    stopTimer();
    if (!active) return;
    const utterance = active;
    active = null;
    paused = false;
    utterance.onend?.();
  }

  function startTimer() {
    if (!active || paused) return;
    startedAt = Date.now();
    timer = setInterval(() => {
      if (!active) return;
      const current = elapsed + Date.now() - startedAt;
      const textLength = active.text.length;
      const index = Math.min(textLength - 1, Math.floor(current / duration() * textLength));

      active.onboundary?.({ name: "word", charIndex: Math.max(0, index) });

      if (current >= duration()) {
        elapsed = 0;
        finish();
      }
    }, 20);
  }

  const synth = {
    getVoices() {
      return behaviour.voices || [
        { lang: "en-US", name: "Test English" },
        { lang: "ur-PK", name: "Test Urdu" },
      ];
    },
    addEventListener() {},
    removeEventListener() {},
    cancel() {
      stopTimer();
      if (active) active.cancelled = true;
      active = null;
      elapsed = 0;
      paused = false;
    },

    speak(utterance) {
      utterances.push(utterance);
      utterance.cancelled = false;

      if (behaviour.blockNext) {
        behaviour.blockNext = false;
        setTimeout(() => {
          utterance.onerror?.({ error: "not-allowed" });
        }, 0);
        return;
      }

      active = utterance;
      elapsed = 0;
      paused = false;

      setTimeout(() => {
        if (active !== utterance) return;
        utterance.onstart?.();
        startTimer();
      }, 5);
    },
    
    pause() {
      if (!active || paused) return;
      elapsed += Date.now() - startedAt;
      stopTimer();
      paused = true;
      active.onpause?.();
    },
    resume() {
      if (!active || !paused) return;
      paused = false;
      active.onresume?.();
      startTimer();
    },
  };

  class FakeUtterance {
    constructor(text) {
      this.text = text;
    }
  }

  window.speechSynthesis = synth;
  window.SpeechSynthesisUtterance = FakeUtterance;

  return {
    synth,
    utterances,
    get active() {
      return active;
    },
    get paused() {
      return paused;
    },
    get speaking() {
      return Boolean(active) && !paused;
    },
    cleanup() {
      stopTimer();
      synth.cancel();
    },
  };
}

/** Legacy controllable stand-in for window.Audio. */
function installAudio(window, behaviour = {}) {
  const instances = [];

  class FakeAudio {
    constructor(url) {
      this.url = url;
      this.currentTime = 0;
      this.ended = false;
      this.paused = true;
      this.listeners = {};
      this.duration = behaviour.durationSec || 8;
      instances.push(this);
    }
    addEventListener(name, fn) {
      this.listeners[name] = fn;
    }
    play() {
      if (behaviour.blockNext) {
        behaviour.blockNext = false;
        const error = new Error("blocked");
        error.name = "NotAllowedError";
        return Promise.reject(error);
      }
      this.paused = false;
      this.listeners.play?.();
      this.timer = setInterval(() => {
        this.currentTime += 0.016 * SPEED;
        if (this.currentTime >= this.duration) {
          clearInterval(this.timer);
          this.ended = true;
          this.paused = true;
          this.listeners.ended?.();
        }
      }, 16);
      return Promise.resolve();
    }
    pause() {
      clearInterval(this.timer);
      if (this.paused) return;
      this.paused = true;
      this.listeners.pause?.();
    }
  }

  window.Audio = FakeAudio;
  window.URL.createObjectURL = () => "blob:fake";
  window.URL.revokeObjectURL = () => {};
  return instances;
}

module.exports = {
  FIXTURES,
  hasFixtures,
  SPEED,
  speechPayload,
  installAudio,
  installSpeechSynthesis,
};
