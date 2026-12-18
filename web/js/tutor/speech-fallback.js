/**
 * Browser-native speech and approximate viseme timing for the student tutor.
 *
 * The Web Speech API does not reliably expose phoneme timestamps. We estimate
 * English/Urdu mouth shapes from text, then realign the playback clock at
 * browser-reported word boundaries. LipSyncPlayer interpolates the shapes.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("speech-fallback", [], function () {
    const VOWEL_MS = 95;
    const CONSONANT_MS = 62;
    const SPACE_MS = 45;
    const SOFT_PAUSE_MS = 200; // , ; ، :
    const HARD_PAUSE_MS = 360; // . ! ? ۔ ؟

    const EN_DIGRAPHS = {
      th: "TH", sh: "SH", ch: "SH", ph: "FV", ng: "KG", ck: "KG",
      oo: "UW", ee: "IH", ea: "IH", ou: "OH", oa: "OH", ai: "EH", ay: "EH",
    };
    const EN_LETTERS = {
      a: "AA", e: "EH", i: "IH", o: "OH", u: "UW", y: "IH", w: "UW",
      b: "MBP", p: "MBP", m: "MBP", f: "FV", v: "FV",
      s: "SZ", z: "SZ", c: "SZ", j: "SH",
      t: "TDN", d: "TDN", n: "TDN", l: "TDN", r: "TDN",
      k: "KG", g: "KG", q: "KG", x: "KG", h: "KG",
    };
    const UR_LETTERS = {
      "ا": "AA", "آ": "AA", "ع": "AA", "ی": "IH", "ے": "EH", "و": "UW", "ؤ": "OH",
      "ب": "MBP", "پ": "MBP", "م": "MBP",
      "ف": "FV",
      "ث": "SZ", "س": "SZ", "ص": "SZ", "ز": "SZ", "ذ": "SZ", "ض": "SZ", "ظ": "SZ",
      "ش": "SH", "چ": "SH", "ج": "SH", "ژ": "SH",
      "ت": "TDN", "ٹ": "TDN", "د": "TDN", "ڈ": "TDN", "ن": "TDN", "ں": "TDN",
      "ل": "TDN", "ر": "TDN", "ڑ": "TDN", "ط": "TDN",
      "ک": "KG", "گ": "KG", "ق": "KG", "خ": "KG", "غ": "KG", "ح": "KG", "ہ": "KG", "ھ": "KG", "ۃ": "KG",
    };
    const VOWEL_SHAPES = new Set(["AA", "EH", "IH", "OH", "UW", "NEUT"]);
    const SOFT = new Set([",", ";", ":", "،", "؛"]);
    const HARD = new Set([".", "!", "?", "۔", "؟", "…"]);

    /** Remove markup and emoji that a speech engine would read aloud. */
    function cleanSpeechText(message) {
      return String(message || "")
        .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
        .replace(/`([^`]+)`/g, "$1")
        .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
        .replace(/https?:\/\/\S+/g, "")
        .replace(/^\s{0,3}#{1,6}\s+/gm, "")
        .replace(/^\s*>\s?/gm, "")
        .replace(/^\s*[-*+]\s+/gm, "")
        .replace(/^\s*\d+[.)]\s+/gm, "")
        .replace(/(\*\*|__)(.*?)\1/g, "$2")
        .replace(/([*_~])([^*_~]+)\1/g, "$2")
        .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u20E3]/gu, "")
        .replace(/[\uFE0E\uFE0F\u200D]/g, "")
        .replace(/[*_~`|]/g, " ")
        .replace(/\n+/g, ". ")
        .replace(/[ \t]+/g, " ")
        .trim();
    }

    /**
     * Estimated viseme timeline for `text`.
     * `charTimes[i]` is the estimated start (ms) of character i, used to
     * re-align with the browser's word-boundary events.
     */
    function estimateClip(text, language, rate) {
      const speed = rate > 0 ? rate : 1;
      const lower = String(text).toLowerCase();
      const segments = [];
      const charTimes = new Array(lower.length + 1).fill(0);
      let clock = 0;

      const push = (viseme, ms, phoneme) => {
        const length = ms / speed;
        const last = segments[segments.length - 1];
        if (last && last.viseme === viseme) last.end_ms = clock + length;
        else segments.push({ start_ms: clock, end_ms: clock + length, viseme, phoneme });
        clock += length;
      };

      let i = 0;
      while (i < lower.length) {
        charTimes[i] = clock;
        const ch = lower[i];
        const pair = lower.slice(i, i + 2);

        if (SOFT.has(ch)) push("REST", SOFT_PAUSE_MS, ch);
        else if (HARD.has(ch)) push("REST", HARD_PAUSE_MS, ch);
        else if (/\s/.test(ch)) push("REST", SPACE_MS, " ");
        else if (language !== "Urdu" && EN_DIGRAPHS[pair]) {
          charTimes[i + 1] = clock;
          const shape = EN_DIGRAPHS[pair];
          push(shape, VOWEL_SHAPES.has(shape) ? VOWEL_MS : CONSONANT_MS, pair);
          i += 1;
        } else {
          const shape = language === "Urdu" ? UR_LETTERS[ch] || EN_LETTERS[ch] : EN_LETTERS[ch];
          if (shape) push(shape, VOWEL_SHAPES.has(shape) ? VOWEL_MS : CONSONANT_MS, ch);
          else if (/[\p{L}\p{N}]/u.test(ch)) push("NEUT", 70, ch);
          // Diacritics and other marks are silent and take no time.
        }
        i += 1;
      }
      charTimes[lower.length] = clock;

      if (segments.length && segments[0].start_ms > 0) segments[0].start_ms = 0;

      return {
        language,
        duration_ms: Math.round(clock),
        visemes: segments.map((s) => ({
          ...s,
          start_ms: Math.round(s.start_ms),
          end_ms: Math.round(s.end_ms),
        })),
        energy: [],
        energy_hop_ms: 20,
        charTimes,
        approximate: true,
      };
    }

    /** First installed voice for the tutor language, or null. */
    function pickVoice(language, voices) {
      const lang = (voice) => String(voice.lang || "").toLowerCase();
      if (language === "Urdu") {
        return (
          voices.find((v) => lang(v) === "ur-pk") ||
          voices.find((v) => lang(v) === "ur") ||
          voices.find((v) => lang(v).startsWith("ur-")) ||
          null
        );
      }
      return voices.find((v) => lang(v).startsWith("en")) || null;
    }

    /** Voices load asynchronously in some browsers; wait up to 1.5 s. */
    function loadVoices(synth) {
      return new Promise((resolve) => {
        const current = synth.getVoices();
        if (current.length) return resolve(current);

        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          synth.removeEventListener("voiceschanged", finish);
          resolve(synth.getVoices());
        };
        synth.addEventListener("voiceschanged", finish);
        root.setTimeout(finish, 1500);
      });
    }

    /**
     * Playback source over speechSynthesis. Its clock follows the wall clock
     * and is nudged to the estimated time of each word the browser announces.
     */
    function createBrowserSpeechSource(options) {
      const { text, clip, voice, language, rate } = options;
      const synth = options.synth || root.speechSynthesis;
      const Utterance = options.Utterance || root.SpeechSynthesisUtterance;
      const now = options.now || (() => root.performance.now());

      let handlers = {};
      let startedAt = 0;
      let pausedAt = null;
      let pausedTotal = 0;
      let offset = 0;
      let lastBoundaryIndex = -1;
      let stopping = false;

      const elapsed = () => (pausedAt === null ? now() : pausedAt) - startedAt - pausedTotal;
      const utterance = new Utterance(text);
      utterance.lang = voice ? voice.lang : language === "Urdu" ? "ur-PK" : "en-US";
      if (voice) utterance.voice = voice;
      utterance.rate = rate || 0.95;
      utterance.pitch = 1;

      utterance.onstart = () => {
        startedAt = now();
        handlers.played && handlers.played();
      };
      utterance.onboundary = (event) => {
        if (event.name && event.name !== "word") return;
        const rawIndex = Number.isFinite(event.charIndex) ? event.charIndex : 0;
        const index = Math.max(0, Math.min(rawIndex, clip.charTimes.length - 1));
        if (index <= lastBoundaryIndex) return;
        lastBoundaryIndex = index;

        // Browser word boundaries anchor the estimated character timeline.
        // Ease toward the anchor instead of jumping the avatar's mouth.
        const estimatedMs = clip.charTimes[index];
        const correction = estimatedMs - (elapsed() + offset);
        offset += correction * 0.7;
      };
      utterance.onpause = () => {
        pausedAt = now();
        handlers.paused && handlers.paused();
      };
      utterance.onresume = () => {
        if (pausedAt !== null) pausedTotal += now() - pausedAt;
        pausedAt = null;
        handlers.played && handlers.played();
      };
      utterance.onend = () => handlers.ended && handlers.ended();
      utterance.onerror = (event) => {
        if (stopping || (event && (event.error === "interrupted" || event.error === "canceled"))) return;

        if (event && event.error === "not-allowed") {
          const error = new Error("Browser blocked automatic speech playback.");
          error.name = "NotAllowedError";
          handlers.error && handlers.error(error);
          return;
        }

        handlers.error && handlers.error(new Error(
          event && event.error ? event.error : "Speech playback failed."
        ));
      };

      return {
        utterance,
        bind(next) {
          handlers = next;
        },
        start() {
          synth.cancel();
          synth.speak(utterance);
          return Promise.resolve();
        },
        pause: () => synth.pause(),
        resume() {
          synth.resume();
          return Promise.resolve();
        },
        stop() {
          stopping = true;
          handlers = {};
          synth.cancel();
        },
        currentMs: () => Math.max(0, elapsed() + offset),
      };
    }

    return {
      cleanSpeechText,
      estimateClip,
      pickVoice,
      loadVoices,
      createBrowserSpeechSource,
    };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
