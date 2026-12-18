/**
 * Playback source backed by an <audio> element (server-side speech).
 * `currentMs()` reads the element's own clock, which is the clock the sound
 * card is following, so mouth and audio cannot drift apart.
 */
(function (root) {
  "use strict";
  if (!root.__tutorModule) require("./module-loader.js"); // Node only

  const api = root.__tutorModule("audio-source", [], function () {
    function base64ToBytes(base64) {
      const binary = root.atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }

    /**
     * @param speech  API response: {audio_base64, audio_mime}
     * @param env     injectable {Audio, URL, Blob} for tests
     */
    function createAudioSource(speech, env) {
      const AudioCtor = (env && env.Audio) || root.Audio;
      const UrlApi = (env && env.URL) || root.URL;
      const BlobCtor = (env && env.Blob) || root.Blob;

      const blob = new BlobCtor([base64ToBytes(speech.audio_base64)], {
        type: speech.audio_mime || "audio/wav",
      });
      const url = UrlApi.createObjectURL(blob);
      const audio = new AudioCtor(url);
      audio.preload = "auto";

      let handlers = {};
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        UrlApi.revokeObjectURL(url);
      };

      audio.addEventListener("play", () => handlers.played && handlers.played());
      audio.addEventListener("pause", () => {
        // "pause" also fires right before "ended"; that is not a user pause.
        if (!audio.ended && handlers.paused) handlers.paused();
      });
      audio.addEventListener("ended", () => handlers.ended && handlers.ended());
      audio.addEventListener("error", () => handlers.error && handlers.error());

      return {
        audio,
        bind(next) {
          handlers = next;
        },
        start: () => audio.play(),
        resume: () => audio.play(),
        pause: () => audio.pause(),
        stop() {
          handlers = {};
          audio.pause();
          try {
            audio.currentTime = 0;
          } catch (error) {
            /* not seekable yet */
          }
          release();
        },
        currentMs: () => audio.currentTime * 1000,
      };
    }

    return { base64ToBytes, createAudioSource };
  });
  if (typeof module === "object" && module.exports) module.exports = api;
})(typeof self !== "undefined" ? self : globalThis);
