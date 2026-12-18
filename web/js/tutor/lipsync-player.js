/**
 * Drives the avatar's mouth from a viseme timeline while audio plays.
 *
 * Every animation frame the player asks its *source* where playback is
 * (`audio.currentTime` for server speech) and samples the timeline at exactly
 * that moment. Nothing is scheduled ahead of time, so pausing, resuming,
 * seeking, stalls and tab throttling can never push the mouth out of sync.
 *
 * Source interface (see audio-source.js / speech-fallback.js):
 *   start() -> Promise   begin playback (rejects with NotAllowedError if blocked)
 *   pause() / resume() / stop()
 *   currentMs() -> number
 *   bind({played, paused, ended, error})
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("lipsync-player", ["visemes"], function (V) {
    // The mouth forms a shape slightly before the sound it makes. Chosen
    // by measuring correlation with real audio (see web/tests/lipsync.test.js).
    const LEAD_MS = 20;
    // Width of the overlap between neighbouring sounds. Each phoneme keeps
    // full influence while it is being spoken and fades out smoothly around
    // it (a Gaussian window), so the mouth glides between shapes and very
    // short sounds undershoot naturally instead of snapping.
    const SIGMA_MS = 26;
    // Approximate time to glide from one viseme into the next.
    const TRANSITION_MS = SIGMA_MS * 2;
    // Lip-closing and lip-tucking sounds must stay visible even when brief.
    const DOMINANCE = { MBP: 2.6, FV: 1.8, TH: 1.3 };
    // How many neighbouring segments can still influence the current moment.
    const REACH = 3;
    // Time to close the mouth smoothly after speech stops or pauses.
    const SETTLE_MS = 180;

    /** Index of the segment containing `ms` (binary search). */
    function findSegment(segments, ms) {
      let low = 0;
      let high = segments.length - 1;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (ms < segments[mid].start_ms) high = mid - 1;
        else if (ms >= segments[mid].end_ms) low = mid + 1;
        else return mid;
      }
      return -1;
    }

    /** Loudness 0..1 at `ms`, lightly smoothed over neighbouring 20 ms windows. */
    function energyAt(clip, ms) {
      const values = clip.energy || [];
      if (!values.length) return 1;
      const hop = clip.energy_hop_ms || 20;
      const index = Math.min(values.length - 1, Math.max(0, Math.floor(ms / hop)));
      const before = values[Math.max(0, index - 1)];
      const after = values[Math.min(values.length - 1, index + 1)];
      return (before * 0.25 + values[index] * 0.5 + after * 0.25) / 100;
    }

    /**
     * Mouth state at `ms` into the clip: the dominant viseme, the blended
     * shape parameters and the loudness.
     *
     * The shape is a weighted mix of the segment being spoken and its
     * neighbours. Weights fall off smoothly with distance from each segment,
     * so there is never a jump, whatever the segment lengths. `energyMs`
     * (default `ms`) is the true audio position: shapes may lead the sound,
     * loudness must not.
     */
    function sampleClip(clip, ms, energyMs) {
      const segments = clip.visemes || [];
      const index = findSegment(segments, ms);

      if (index < 0) {
        return { viseme: "REST", params: V.shapeFor("REST"), energy: 0 };
      }

      const keys = Object.keys(V.SHAPES.REST);
      const mixed = Object.fromEntries(keys.map((key) => [key, 0]));
      let total = 0;

      const first = Math.max(0, index - REACH);
      const last = Math.min(segments.length - 1, index + REACH);

      for (let i = first; i <= last; i += 1) {
        const segment = segments[i];
        const distance =
          ms < segment.start_ms ? segment.start_ms - ms :
          ms >= segment.end_ms ? ms - segment.end_ms : 0;
        const weight =
          (DOMINANCE[segment.viseme] || 1) *
          Math.exp(-(distance * distance) / (2 * SIGMA_MS * SIGMA_MS));
        const shape = V.shapeFor(segment.viseme);

        for (const key of keys) mixed[key] += shape[key] * weight;
        total += weight;
      }

      for (const key of keys) mixed[key] /= total;

      return {
        viseme: segments[index].viseme,
        params: mixed,
        energy: energyAt(clip, energyMs === undefined ? ms : energyMs),
      };
    }

    class LipSyncPlayer {
      /**
       * @param options.render   (params, energy, viseme, audioMs) => void - draw one frame
       * @param options.setActive (bool) => void - show/hide the speaking mouth
       * @param options.onState  (state, detail) => void
       * @param options.raf / caf  animation-frame functions (injectable for tests)
       */
      constructor(options) {
        this.render = options.render;
        this.setActive = options.setActive || (() => {});
        this.onState = options.onState || (() => {});
        this.raf = options.raf || ((fn) => root.requestAnimationFrame(fn));
        this.caf = options.caf || ((id) => root.cancelAnimationFrame(id));
        this.now = options.now || (() => root.performance.now());
        this.state = "idle";
        this.clip = null;
        this.source = null;
        this.frameId = null;
        this.settleId = null;
        this.finish = null;
        this.lastParams = V.shapeFor("REST");
        this.lastEnergy = 0;
      }

      _setState(state, detail) {
        if (this.state === state) return;
        this.state = state;
        this.onState(state, detail);
      }

      /**
       * Play a clip. Resolves with how playback ended:
       * "ended" | "interrupted" | "blocked" | "error".
       */
      play(clip, source) {
        if (this.source) this.stop();
        this._cancelSettle();

        this.clip = clip;
        this.source = source;

        return new Promise((resolve) => {
          this.finish = (reason) => {
            this.finish = null;
            resolve(reason);
          };

          source.bind({
            played: () => {
              this._setState("playing");
              this._startLoop();
            },
            paused: () => {
              this._stopLoop();
              this._settle();
              this._setState("paused");
            },
            ended: () => this._complete("ended"),
            error: (error) => this._complete(
              error && error.name === "NotAllowedError" ? "blocked" : "error"
            ),
                      });

          this.setActive(true);
          Promise.resolve(source.start()).catch((error) => {
            this._complete(error && error.name === "NotAllowedError" ? "blocked" : "error");
          });
        });
      }

      pause() {
        if (this.state === "playing" && this.source) this.source.pause();
      }

      resume() {
        if (this.state === "paused" && this.source) {
          this._cancelSettle();
          this.setActive(true);
          Promise.resolve(this.source.resume()).catch(() => this._complete("error"));
        }
      }

      /** Interrupt playback immediately (new question, session end, ...). */
      stop() {
        if (!this.source) return;
        this._complete("interrupted");
      }

      _complete(reason) {
        const source = this.source;
        this.source = null;
        this._stopLoop();

        if (source) {
          try {
            source.stop();
          } catch (error) {
            /* the audio may already be gone */
          }
        }

        this._settle();
        this._setState(reason, reason);
        if (this.finish) this.finish(reason);
      }

      _startLoop() {
        this._stopLoop();
        const tick = () => {
          if (this.state !== "playing" || !this.source) return;
          const audioMs = this.source.currentMs();
          const frame = sampleClip(this.clip, audioMs + LEAD_MS, audioMs);
          this.lastParams = frame.params;
          this.lastEnergy = frame.energy;
          this.render(frame.params, frame.energy, frame.viseme, audioMs);
          this.frameId = this.raf(tick);
        };
        this.frameId = this.raf(tick);
      }

      _stopLoop() {
        if (this.frameId !== null) this.caf(this.frameId);
        this.frameId = null;
      }

      _cancelSettle() {
        if (this.settleId !== null) this.caf(this.settleId);
        this.settleId = null;
      }

      /** Glide the mouth back to rest, then hand the face back to the emotion. */
      _settle() {
        this._cancelSettle();
        const from = this.lastParams;
        const energy = this.lastEnergy;
        const started = this.now();

        const step = () => {
          const t = Math.min(1, (this.now() - started) / SETTLE_MS);
          const params = V.blend(from, V.shapeFor("REST"), V.smoothstep(t));
          this.render(params, energy * (1 - t), "REST");

          if (t < 1) {
            this.settleId = this.raf(step);
          } else {
            this.settleId = null;
            this.lastParams = V.shapeFor("REST");
            if (!this.source) this.setActive(false);
          }
        };
        this.settleId = this.raf(step);
      }
    }

    return { LEAD_MS, SIGMA_MS, TRANSITION_MS, SETTLE_MS, findSegment, energyAt, sampleClip, LipSyncPlayer };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
