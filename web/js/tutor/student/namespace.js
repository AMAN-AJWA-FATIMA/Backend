/* Shared state for the student AI tutor. Loaded before the other student tutor files. */
(function () {
  "use strict";

  const AUTO_SPEAK_KEY = "tutorAutoSpeak";
  let autoSpeak = true;
  try {
    autoSpeak = localStorage.getItem(AUTO_SPEAK_KEY) !== "off";
  } catch (error) {
    /* storage can be blocked; default on */
  }

  window.StudentTutor = {
    avatars: [],
    avatarId: "",
    language: "English",
    /** Session the student can chat in right now (or null). */
    active: null,
    /** Session whose conversation is on screen (may be a past, read-only one). */
    viewingId: null,
    readOnly: false,
    sending: false,
    /** Curriculum page shared with the tutor, set by "Ask tutor" in the reader. */
    pageContext: null,
    /** null = unknown, true = server speech works, false = fall back to browser voices. */
    serverSpeech: null,
    autoSpeak,
    /** message id -> {id, sessionId, role, content, emotion, language} */
    messages: new Map(),
    lastAssistant: null,
    svgMarkup: "",
    SESSION_KEY: "studentTutorActiveSession",
    AUTO_SPEAK_KEY,
  };

  /** Fetch (once) the built-in tutor face. */
  window.StudentTutor.loadSvg = async function loadSvg() {
    const T = window.StudentTutor;
    if (T.svgMarkup) return T.svgMarkup;
    const response = await fetch("/web/assets/student_tutor_avatar.svg");
    if (!response.ok) throw new Error("The tutor avatar could not be loaded.");
    const markup = await response.text();
    if (!markup.includes('id="mouth-smile"')) throw new Error("The tutor avatar file is invalid.");
    T.svgMarkup = markup;
    return markup;
  };
})();
