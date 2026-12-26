/* Wires the student tutor to the page and exposes the hooks the rest of the app calls. */
(function () {
  "use strict";

  const T = window.StudentTutor;
  const $el = (id) => document.getElementById(id);
  const report = (error) => {
    $el("studentTutorStatus").textContent = error.message;
    setStatus(error.message, true);
  };

  $el("startTutorSession").addEventListener("click", () => T.sessions.start().catch(report));
  $el("endTutorSession").addEventListener("click", () => T.sessions.end().catch(report));
  $el("refreshStudentTutors").addEventListener("click", () => T.sessions.load().catch(report));
  $el("refreshTutorHistory").addEventListener("click", () => T.sessions.loadHistory());
  $el("loadMoreTutorHistory").addEventListener("click", () => T.sessions.loadHistory(false));
  $el("returnActiveTutorSession").addEventListener("click", () => T.sessions.returnToActive());
  $el("tutorSwitchConfirm").addEventListener("click", () => T.sessions.confirmLanguage().catch(report));
  $el("tutorSwitchCancel").addEventListener("click", T.sessions.cancelLanguage);

  document.querySelectorAll("#tutorLangSeg button").forEach((button) => {
    button.addEventListener("click", () => T.sessions.requestLanguage(button.dataset.lang));
  });

  // "Ask tutor" on a curriculum page shares that page with the tutor.
  window.addEventListener("curriculum-page-selected", (event) => {
    T.chat.setPageContext(event.detail);
    if (T.active && T.chat.canSend()) {
      T.chat.status(`Page ${event.detail.pageNo} is shared. Ask your question.`);
      $el("studentChatInput").focus();
    } else {
      $el("studentTutorStatus").textContent = "Start a learning session, then ask about this page.";
    }
  });

  // Hooks used by navigation.js and session.js.
  window.loadStudentTutors = () => T.sessions.load();
  window.clearStudentTutorSession = () => T.sessions.clear();

  T.stage.setPhase("none");
  T.voice.syncControls();
  T.chat.renderSuggestions();
})();
