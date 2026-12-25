/**
 * Student tutor speech prefers server-generated audio and its measured viseme
 * timeline. Browser-native speech remains the fallback when server TTS is unavailable.
 */
(function () {
  "use strict";

  const T = window.StudentTutor;
  const L = window.TutorLipSync;
  const $el = (id) => document.getElementById(id);

  const ICON_PLAY =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10-6.5a1 1 0 0 0 0-1.72l-10-6.5A1 1 0 0 0 8 5.5z"/></svg>';
  const ICON_PAUSE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
  const CACHE_LIMIT = 6;

  const voice = {
    player: null,
    token: 0, // bumped on every speak/stop so stale async work can tell it was replaced
    current: null, // message id being spoken
    state: "idle",
    clips: new Map(),
  };
  T.voice = voice;

  function player() {
    if (!voice.player) {
      voice.player = new L["lipsync-player"].LipSyncPlayer({
        render: (params, energy) => T.stage.frame(params, energy),
        setActive: (active) => T.stage.setLipSync(active),
        onState: (state) => {
          voice.state = state;
          if (state === "playing") T.stage.setPhase("speaking");
          if (state === "paused") T.stage.setPhase("paused");
          voice.syncControls();
        },
      });
    }
    return voice.player;
  }

  function note(text) {
    const target = $el("studentChatStatus");
    if (target) target.textContent = text || "";
  }

  /** Play/pause + stop buttons follow the current playback state. */
  voice.syncControls = function syncControls() {
    const toggle = $el("tutorPlayPause");
    const stop = $el("tutorStop");
    if (!toggle || !stop) return;
    const playing = voice.state === "playing";
    const paused = voice.state === "paused";
    const busy = playing || paused || T.stage.phase === "processing";

    toggle.innerHTML = playing ? ICON_PAUSE : ICON_PLAY;
    toggle.setAttribute(
      "aria-label",
      playing ? "Pause" : paused ? "Resume" : T.stage.phase === "blocked" ? "Tap to hear the reply" : "Listen to the last reply"
    );
    toggle.disabled = !playing && !paused && !T.lastAssistant;
    stop.disabled = !busy;
  };

  async function prepareBrowser(message) {
    const F = L["speech-fallback"];
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      note("This browser does not support speech playback. You can still read the reply.");
      return null;
    }

    const text = F.cleanSpeechText(message.content);
    if (!text) return null;

    const synth = window.speechSynthesis;
    const voices = await F.loadVoices(synth);
    const chosen = F.pickVoice(message.language, voices);
    if (!chosen) {
      note(message.language === "Urdu"
        ? "No Urdu voice is installed on this device. Add an Urdu voice in your browser or operating system settings."
        : "No English voice is available on this device.");
      return null;
    }

    // Match the previous tutor's natural browser voice settings.
    const rate = 0.95;
    const clip = F.estimateClip(text, message.language, rate);
    return {
      clip,
      source: F.createBrowserSpeechSource({
        text,
        clip,
        voice: chosen,
        language: message.language,
        rate,
        synth,
        Utterance: window.SpeechSynthesisUtterance,
      }),
      approximate: true,
    };
  }

  // The server returns the exact audio and its viseme/energy timeline. Its audio
  // element clock drives LipSyncPlayer, preventing estimated-time drift. If the
  // server TTS service is unavailable, retain browser-native speech as fallback.
  async function prepare(message) {
    try {
      const clip = await api(
        `/ai-tutor/sessions/${encodeURIComponent(message.sessionId)}/messages/${encodeURIComponent(message.id)}/speech`,
        { method: "POST" }
      );
      if (!clip || !clip.audio_base64 || !Array.isArray(clip.visemes)) {
        throw new Error("The server returned an incomplete speech clip.");
      }
      return {
        clip,
        source: L["audio-source"].createAudioSource(clip),
        approximate: false,
      };
    } catch (error) {
      note("Accurate server speech is unavailable; using this device's voice with approximate lip-sync.");
      const fallback = await prepareBrowser(message);
      if (!fallback) return null;
      return fallback;
    }
  }

  /** Speak a tutor message with lip-sync. Newer calls interrupt older ones. */
  voice.speak = async function speak(message) {
    const token = ++voice.token;
    if (voice.player) voice.player.stop();
    voice.current = message.id;
    note("");

    T.chat.markBubble(message.id, "loading");
    T.stage.setApprox(false);
    T.stage.setExpression(message.emotion || "smile");
    T.stage.setPhase("processing");
    voice.syncControls();

    let mode = null;
    try {
      mode = await prepare(message);
    } catch (error) {
      note(error.message);
    }
    if (token !== voice.token) return; // replaced while preparing

    if (!mode) {
      finish(token, message, "unavailable");
      return;
    }

    T.stage.setApprox(mode.approximate);
    T.chat.markBubble(message.id, "speaking");
    const result = await player().play(mode.clip, mode.source);
    if (token !== voice.token) return;
    finish(token, message, result);
  };

  function finish(token, message, result) {
    voice.current = null;
    voice.state = "idle";
    T.chat.markBubble(message.id, "idle");

    if (result === "blocked") {
      T.stage.setPhase("blocked");
      note("Your browser blocked automatic sound. Press the play button to hear the reply.");
    } else if (result === "error") {
      T.stage.setPhase("idle");
      note("The reply was received, but voice playback failed.");
    } else {
      T.stage.setPhase(T.active ? "idle" : "none");
    }
    voice.syncControls();

    if (result === "ended" && T.active) {
      // A short beat, then the tutor turns attentive again.
      window.setTimeout(() => {
        if (voice.token === token && T.stage.phase === "idle") T.stage.setExpression("listening");
      }, 900);
    }
  }

  voice.pause = () => player().pause();
  voice.resume = () => player().resume();

  /** Interrupt anything being spoken or prepared. */
  voice.stop = function stop() {
    voice.token += 1;
    const wasBusy = voice.state !== "idle" || T.stage.phase === "processing";
    if (voice.player) voice.player.stop();
    if (voice.current) T.chat.markBubble(voice.current, "idle");
    voice.current = null;
    voice.state = "idle";
    T.stage.setApprox(false);
    if (wasBusy) T.stage.setPhase(T.active ? "idle" : "none");
    voice.syncControls();
  };

  voice.togglePlay = function togglePlay() {
    if (voice.state === "playing") voice.pause();
    else if (voice.state === "paused") voice.resume();
    else if (T.lastAssistant) voice.speak(T.lastAssistant);
  };

  // Leaving the curriculum page (see navigation.js) or logging out stops speech.
  window.stopTutorSpeech = () => voice.stop();

  $el("tutorPlayPause").addEventListener("click", voice.togglePlay);
  $el("tutorStop").addEventListener("click", voice.stop);
  const auto = $el("tutorAutoSpeak");
  auto.checked = T.autoSpeak;
  auto.addEventListener("change", () => {
    T.autoSpeak = auto.checked;
    try {
      localStorage.setItem(T.AUTO_SPEAK_KEY, auto.checked ? "on" : "off");
    } catch (error) {
      /* preference just will not persist */
    }
    if (!auto.checked) voice.stop();
  });
})();
