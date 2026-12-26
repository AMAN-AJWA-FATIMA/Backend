/**
 * Student tutor sessions: avatar picker, language, start / end / restore,
 * and the history of past conversations (viewed read-only).
 *
 * State model (unchanged from the original script):
 *   T.active     - the live session (persisted in sessionStorage across reloads)
 *   T.viewingId  - the session whose conversation is on screen
 *   T.readOnly   - true while viewing a finished (or non-live) conversation
 */
(function () {
  "use strict";

  const T = window.StudentTutor;
  const $el = (id) => document.getElementById(id);
  const S = {};
  T.sessions = S;
  let pendingLanguage = null;
  let historySessions = [];
  let historyOffset = 0;
  let historyHasMore = false;
  let historyLoading = false;

  function note(text) {
    $el("studentTutorStatus").textContent = text || "";
  }

  function persist() {
    if (T.active) sessionStorage.setItem(T.SESSION_KEY, JSON.stringify(T.active));
  }

  function forget() {
    sessionStorage.removeItem(T.SESSION_KEY);
    T.active = null;
    T.viewingId = null;
    T.readOnly = false;
    T.chat.setPageContext(null);
  }

  S.avatar = () => T.avatars.find((item) => item.id === T.avatarId) || null;

  // ---------- picker and language ----------

  function thumb(avatar) {
    const holder = document.createElement("span");
    holder.className = "thumb";
    const image = avatar.image_url || Object.values(avatar.gesture_images || {})[0];
    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = "";
      holder.appendChild(img);
    } else if (T.svgMarkup) {
      holder.innerHTML = T.svgMarkup;
      const svg = holder.querySelector("svg");
      svg.setAttribute("viewBox", "205 120 320 290");
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.setAttribute("aria-hidden", "true");
    }
    return holder;
  }

  S.renderPicker = function renderPicker() {
    const box = $el("tutorPicker");
    box.innerHTML = "";
    if (!T.avatars.length) {
      box.innerHTML = '<p class="note">No tutors are available yet. Please check back soon.</p>';
      return;
    }
    for (const avatar of T.avatars) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tutor-pick";
      button.setAttribute("role", "radio");
      button.setAttribute("aria-checked", String(avatar.id === T.avatarId));
      button.disabled = Boolean(T.active);
      button.title = avatar.persona;
      const name = document.createElement("span");
      name.className = "nm";
      name.textContent = avatar.name;
      button.append(thumb(avatar), name);
      button.addEventListener("click", () => S.selectAvatar(avatar.id));
      box.appendChild(button);
    }
  };

  S.selectAvatar = async function selectAvatar(id) {
    if (T.active && !T.readOnly && id !== T.avatarId) return;
    T.avatarId = id;
    S.renderPicker();
    await T.stage.mount(S.avatar());
    T.chat.renderSuggestions();
  };

  S.setLanguage = function setLanguage(language) {
    T.language = language;
    document.querySelectorAll("#tutorLangSeg button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    });
    T.chat.renderSuggestions();
  };

  /** Re-sync every control with the current state. */
  S.render = function render() {
    const live = Boolean(T.active);
    $el("startTutorSession").disabled = live || !T.avatars.length;
    $el("endTutorSession").classList.toggle("hidden", !live);
    $el("endTutorSession").disabled = !live || T.readOnly;
    $el("studentChat").classList.toggle("hidden", !T.viewingId);
    $el("returnActiveTutorSession").classList.toggle("hidden", !(T.readOnly && live));
    S.renderPicker();

    const language = live && T.viewingId === T.active.id ? T.active.language : T.language;
    document.querySelectorAll("#tutorLangSeg button").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.lang === language));
    });

    if (!T.avatars.length) T.stage.setPhase("none");
    else if (T.stage.phase === "none") T.stage.setPhase("idle");
    T.chat.renderSuggestions();
    T.voice.syncControls();
  };

  // ---------- starting, ending, restoring ----------

  S.start = async function start() {
    if (T.active) return;
    if (!T.avatarId) throw new Error("Select an available tutor first.");

    const session = await api("/ai-tutor/sessions", method("POST", {
      avatar_id: T.avatarId,
      language: T.language,
    }));

    T.active = session;
    persist();
    T.viewingId = session.id;
    T.readOnly = false;
    T.messages.clear();
    T.lastAssistant = null;
    $el("studentChatLanguage").textContent = session.language;
    T.chat.clear();
    T.stage.setExpression("listening");
    T.stage.setPhase("idle");
    T.chat.status("Ask your tutor a question, or pick a suggestion below.");
    note(`Learning session started in ${session.language}.`);
    S.render();
    await S.loadHistory();
    $el("studentChatInput").focus();
  };

  S.end = async function end() {
    if (!T.active) return;
    const id = T.active.id;
    T.voice.stop();
    await api(`/ai-tutor/sessions/${encodeURIComponent(id)}/end`, method("POST", {}));
    forget();
    T.chat.clear();
    T.lastAssistant = null;
    T.stage.setExpression("smile");
    T.stage.setPhase("idle");
    note("Learning session ended. Your conversation is saved in Past sessions.");
    S.render();
    await S.loadHistory();
  };

  S.restore = async function restore() {
    const stored = sessionStorage.getItem(T.SESSION_KEY);
    if (!stored) return;

    try {
      const session = JSON.parse(stored);
      if (!session || !session.id || session.ended_at || !T.avatars.some((a) => a.id === session.avatar_id)) {
        sessionStorage.removeItem(T.SESSION_KEY);
        return;
      }
      const messages = await api(`/ai-tutor/sessions/${encodeURIComponent(session.id)}/messages`);
      T.active = session;
      T.viewingId = session.id;
      T.readOnly = false;
      T.language = session.language;
      await S.selectAvatar(session.avatar_id);
      $el("studentChatLanguage").textContent = session.language;
      T.chat.render(messages, session);
      showLastReaction(messages);
      T.stage.setPhase("idle");
      T.chat.status("Previous conversation restored. Ask another question.");
      note("Your previous learning session has been restored.");
      S.render();
    } catch (error) {
      sessionStorage.removeItem(T.SESSION_KEY);
      note(error.message);
    }
  };

  function showLastReaction(messages) {
    const last = [...messages].reverse().find((item) => item.role === "assistant");
    T.stage.setExpression(last && last.emotion ? last.emotion : "listening");
  }

  // ---------- history ----------

  function renderHistory() {
    const box = $el("studentTutorHistory");

    if (!historySessions.length && !historyLoading) {
      box.innerHTML = '<p class="empty">No previous conversations yet. Start a learning session to see it here.</p>';
    } else {
      box.innerHTML = historySessions.map((session) => {
        const date = new Date(session.started_at).toLocaleString();
        const status = session.ended_at ? "Ended" : "Active";

        return `
          <div class="student-history-item">
            <div class="student-history-details">
              <strong>${safe(session.avatar_name)}</strong>
              <p>${safe(session.language)} &middot; ${safe(date)} &middot; ${status}</p>
            </div>
            <div class="actions">
              <button class="btn small view-tutor-history" type="button" data-session-id="${safe(session.id)}">View conversation</button>
            </div>
          </div>`;
      }).join("");
    }

    box.querySelectorAll(".view-tutor-history").forEach((button) => {
      button.addEventListener("click", () => {
        const session = historySessions.find(
          (item) => item.id === button.dataset.sessionId
        );
        if (session) S.openHistory(session);
      });
    });

    const loadMore = $el("loadMoreTutorHistory");
    if (loadMore) {
      loadMore.classList.toggle("hidden", !historyHasMore);
      loadMore.disabled = historyLoading;
      loadMore.textContent = historyLoading
        ? "Loading..."
        : "Load more conversations";
    }
  }

  S.loadHistory = async function loadHistory(reset = true) {
    if (historyLoading) return;

    historyLoading = true;
    renderHistory();

    try {
      const offset = reset ? 0 : historyOffset;
      const page = await api(
        `/ai-tutor/sessions?limit=3&offset=${offset}`
      );
      const records = Array.isArray(page) ? page : [];
      const combined = reset
        ? records
        : [...historySessions, ...records];

      historySessions = [
        ...new Map(combined.map((item) => [item.id, item])).values()
      ];

      historyOffset = offset + records.length;
      historyHasMore = records.length === 3;
    } catch (error) {
      note(error.message);
    } finally {
      historyLoading = false;
      renderHistory();
    }
  };

  S.openHistory = async function openHistory(session) {
    try {
      const messages = await api(`/ai-tutor/sessions/${encodeURIComponent(session.id)}/messages`);
      T.voice.stop();

      const isLive = T.active && T.active.id === session.id;
      T.viewingId = session.id;
      T.readOnly = Boolean(session.ended_at) || Boolean(T.active && !isLive);
      if (!T.readOnly) {
        T.active = session;
        persist();
      }

      if (T.avatars.some((item) => item.id === session.avatar_id)) {
        T.avatarId = session.avatar_id;
        await T.stage.mount(S.avatar());
      }
      $el("studentChatLanguage").textContent = session.language;
      T.chat.render(messages, session);
      showLastReaction(messages);
      T.stage.setPhase("idle");
      T.chat.status(T.readOnly ? "Previous conversation (read-only)." : "Active conversation. You can continue chatting.");
      S.render();
      $el("studentChat").scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (error) {
      note(error.message);
    }
  };

  S.returnToActive = async function returnToActive() {
    if (!T.active) return;
    await S.openHistory(T.active);
  };

  // ---------- loading the tutors (called when the Curriculum tab opens) ----------

  S.load = async function load() {
    if (!currentUser || currentUser.role !== "student") return;
    await T.loadSvg();
    const avatars = await api("/ai-tutor/avatars");
    T.avatars = avatars;

    if (!avatars.some((item) => item.id === T.avatarId)) T.avatarId = avatars.length ? avatars[0].id : "";
    if (!T.active && !T.languageChosen) T.language = $el("studentLanguage").value || "English";

    S.renderPicker();
    await T.stage.mount(S.avatar());
    if (avatars.length && !T.active) await S.restore();
    await S.loadHistory();
    S.render();
    note(avatars.length ? "" : "No active tutors are currently available.");
  };

  // ---------- language switching during a session ----------

  S.requestLanguage = function requestLanguage(language) {
    if (T.active && language !== T.active.language && !T.readOnly) {
      pendingLanguage = language;
      $el("tutorSwitchText").textContent =
        language === "Urdu"
          ? "Start a new session in Urdu? This conversation is saved in Past sessions."
          : "Start a new session in English? This conversation is saved in Past sessions.";
      $el("tutorSwitchBar").classList.remove("hidden");
      return;
    }
    T.languageChosen = true;
    S.setLanguage(language);
  };

  S.confirmLanguage = async function confirmLanguage() {
    const language = pendingLanguage;
    $el("tutorSwitchBar").classList.add("hidden");
    pendingLanguage = null;
    if (!language) return;
    T.languageChosen = true;
    await S.end();
    S.setLanguage(language);
    await S.start();
  };

  S.cancelLanguage = function cancelLanguage() {
    pendingLanguage = null;
    $el("tutorSwitchBar").classList.add("hidden");
  };

  // ---------- logout / session clearing ----------

  S.clear = function clear() {
    if (T.voice) T.voice.stop();
    historySessions = [];
    historyOffset = 0;
    historyHasMore = false;
    forget();
    T.avatars = [];
    T.avatarId = "";
    T.languageChosen = false;
    T.serverSpeech = null;
    T.messages.clear();
    T.lastAssistant = null;
    T.stage.teardown();
    T.stage.setPhase("none");
    $el("studentChat").classList.add("hidden");
    $el("tutorSwitchBar").classList.add("hidden");
  };
})();
