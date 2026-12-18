/**
 * Conversation view of the student tutor: chat bubbles, the "thinking"
 * indicator, suggested questions, the shared-page chip, the composer and
 * voice input.
 */
(function () {
  "use strict";

  const T = window.StudentTutor;
  const $el = (id) => document.getElementById(id);
  const ARABIC = /[\u0600-\u06FF]/;

  const SUGGESTIONS = {
    English: [
      "Explain this page in simple words",
      "Give me an example",
      "Ask me 3 quick questions",
      "I don't understand this part",
    ],
    Urdu: [
      "اس صفحے کو آسان الفاظ میں سمجھائیں",
      "ایک مثال دیں",
      "مجھ سے تین مختصر سوال پوچھیں",
      "مجھے یہ حصہ سمجھ نہیں آیا",
    ],
  };

  const chat = {};
  T.chat = chat;

  chat.status = (text) => {
    $el("studentChatStatus").textContent = text || "";
  };

  chat.clear = function clear() {
    $el("studentChatMessages").innerHTML =
      '<p class="empty">Your conversation will appear here. Ask a question to begin.</p>';
    $el("studentChatInput").value = "";
    resize();
  };

  function scrollDown() {
    const box = $el("studentChatMessages");
    box.scrollTop = box.scrollHeight;
  }

  function dropEmpty() {
    const empty = $el("studentChatMessages").querySelector(".empty");
    if (empty) empty.remove();
  }

  function miniAvatar() {
    const wrap = document.createElement("div");
    wrap.className = "bubble-avatar";
    const avatar = T.stage.avatar;
    const image = avatar && (avatar.image_url || Object.values(avatar.gesture_images || {})[0]);
    if (image) {
      const img = document.createElement("img");
      img.src = image;
      img.alt = "";
      wrap.appendChild(img);
    } else if (T.svgMarkup) {
      wrap.innerHTML = T.svgMarkup;
      const svg = wrap.querySelector("svg");
      svg.setAttribute("viewBox", "205 120 320 290"); // crop to the face
      svg.removeAttribute("width");
      svg.removeAttribute("height");
      svg.setAttribute("aria-hidden", "true");
    }
    return wrap;
  }

  /** Add a message bubble. Returns the element. */
  chat.append = function append(message) {
    dropEmpty();
    const bubble = document.createElement("article");
    bubble.className = `bubble ${message.role}`;
    bubble.dataset.id = message.id || "";
    if (ARABIC.test(message.content)) {
      bubble.classList.add("rtl");
      bubble.dir = "rtl";
      bubble.lang = "ur";
    }

    const body = document.createElement("div");
    body.className = "bubble-body";
    const text = document.createElement("p");
    text.className = "bubble-text";
    text.textContent = message.content;
    body.appendChild(text);

    if (message.role === "assistant") {
      bubble.appendChild(miniAvatar());
      const foot = document.createElement("div");
      foot.className = "bubble-foot";
      const mood = document.createElement("span");
      const emotion = message.emotion || "smile";
      mood.className = `mood mood-${emotion}`;
      mood.textContent = T.moodLabel(emotion);
      const listen = document.createElement("button");
      listen.type = "button";
      listen.className = "chip-btn";
      listen.dataset.action = "listen";
      listen.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10v4a1 1 0 0 0 1 1h3l4.3 3.6a1 1 0 0 0 1.7-.8V6.2a1 1 0 0 0-1.7-.8L7 9H4a1 1 0 0 0-1 1zm13.5 2a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4z"/></svg><span>Listen</span>';
      listen.addEventListener("click", () => {
        const current = T.voice.current === message.id && T.voice.state !== "idle";
        if (current) T.voice.togglePlay();
        else T.voice.speak(message);
      });
      foot.append(mood, listen);
      body.appendChild(foot);
    }

    bubble.appendChild(body);
    $el("studentChatMessages").appendChild(bubble);
    scrollDown();
    return bubble;
  };

  /** Reflect speaking state on a bubble: "loading" | "speaking" | "idle". */
  chat.markBubble = function markBubble(id, state) {
    const bubbles = $el("studentChatMessages").querySelectorAll(".bubble.assistant");
    bubbles.forEach((bubble) => {
      const mine = bubble.dataset.id === id;
      bubble.classList.toggle("speaking", mine && state === "speaking");
      const label = bubble.querySelector('[data-action="listen"] span');
      if (label) label.textContent = mine && state === "loading" ? "Preparing..." : mine && state === "speaking" ? "Pause" : "Listen";
    });
  };

  chat.typing = function typing(on) {
    const box = $el("studentChatMessages");
    const existing = box.querySelector(".bubble.typing-row");
    if (!on) {
      if (existing) existing.remove();
      return;
    }
    if (existing) return;
    dropEmpty();
    const row = document.createElement("article");
    row.className = "bubble assistant typing-row";
    row.appendChild(miniAvatar());
    const body = document.createElement("div");
    body.className = "bubble-body";
    body.innerHTML = '<span class="typing" role="status" aria-label="Your tutor is thinking"><i></i><i></i><i></i></span>';
    row.appendChild(body);
    box.appendChild(row);
    scrollDown();
  };

  /** Show a stored message (used when restoring or opening a conversation). */
  chat.render = function render(messages, session) {
    chat.clear();
    T.lastAssistant = null;
    for (const item of messages) {
      const message = {
        id: item.id,
        sessionId: session.id,
        role: item.role,
        content: item.content,
        emotion: item.emotion,
        language: session.language,
      };
      T.messages.set(message.id, message);
      chat.append(message);
      if (message.role === "assistant") T.lastAssistant = message;
    }
    T.voice.syncControls();
  };

  // ---------- composer ----------

  function resize() {
    const input = $el("studentChatInput");
    input.style.height = "auto";
    input.style.height = Math.min(input.scrollHeight, 120) + "px";
  }

  chat.canSend = () =>
    Boolean(T.active) && !T.sending && !T.readOnly && T.viewingId === T.active.id;

  chat.refreshComposer = function refreshComposer() {
    const enabled = chat.canSend();
    $el("studentChatInput").disabled = !enabled;
    $el("studentChatSend").disabled = !enabled;
    $el("tutorMic").disabled = !enabled;
    $el("tutorSuggestions").classList.toggle("hidden", !enabled);
    document.querySelectorAll("#tutorSuggestions .chip-btn").forEach((chip) => {
      chip.disabled = !enabled;
    });
  };

  chat.renderSuggestions = function renderSuggestions() {
    const language = T.active ? T.active.language : T.language;
    const box = $el("tutorSuggestions");
    box.innerHTML = "";
    for (const text of SUGGESTIONS[language]) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip-btn";
      chip.textContent = text;
      if (language === "Urdu") chip.lang = "ur";
      chip.addEventListener("click", () => chat.send(text));
      box.appendChild(chip);
    }
    chat.refreshComposer();
  };

  chat.setPageContext = function setPageContext(context) {
    T.pageContext = context;
    const box = $el("tutorContext");
    box.classList.toggle("hidden", !context);
    $el("tutorContextLabel").textContent = context
      ? `Reading: ${context.bookTitle || "your book"} - page ${context.pageNo}`
      : "";
  };

  /** Send a question and animate the tutor's reaction. */
  chat.send = async function send(rawText) {
    const text = (rawText || "").trim();
    if (!text || !chat.canSend()) return;

    T.sending = true;
    T.voice.stop();
    chat.refreshComposer();
    chat.status("");
    chat.append({ id: "", role: "user", content: text });
    $el("studentChatInput").value = "";
    resize();
    chat.typing(true);
    T.stage.setExpression("thinking");
    T.stage.setPhase("thinking");

    const body = { message: text };
    if (T.pageContext && T.pageContext.text) {
      body.page_context = {
        book_title: T.pageContext.bookTitle || "",
        chapter_title: T.pageContext.chapterTitle || "",
        page_no: T.pageContext.pageNo,
        text: String(T.pageContext.text).slice(0, 4000),
      };
    }

    try {
      const reply = await api(
        `/ai-tutor/sessions/${encodeURIComponent(T.active.id)}/chat`,
        { method: "POST", body: JSON.stringify(body) }
      );
      chat.typing(false);

      const message = {
        id: reply.message_id,
        sessionId: T.active.id,
        role: "assistant",
        content: reply.answer,
        emotion: reply.emotion,
        language: reply.language,
      };
      T.messages.set(message.id, message);
      T.lastAssistant = message;
      chat.append(message);
      T.stage.setExpression(reply.emotion); // react as soon as the answer arrives

      if (T.autoSpeak) T.voice.speak(message); // runs in the background
      else T.stage.setPhase("idle");
    } catch (error) {
      chat.typing(false);
      T.stage.setPhase("idle");
      T.stage.setExpression("worry");
      chat.status(`Your question could not be answered: ${error.message}`);
      $el("studentChatInput").value = text; // let the student try again
      resize();
    } finally {
      T.sending = false;
      chat.refreshComposer();
      T.voice.syncControls();
    }
  };

  // ---------- voice input ----------

  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognizer = null;

  function stopListening() {
    if (recognizer) recognizer.stop();
  }

  function startListening() {
    if (!Recognition || !chat.canSend()) return;
    T.voice.stop();
    recognizer = new Recognition();
    recognizer.lang = T.active.language === "Urdu" ? "ur-PK" : "en-US";
    recognizer.interimResults = true;
    recognizer.continuous = false;

    const mic = $el("tutorMic");
    const input = $el("studentChatInput");
    recognizer.onstart = () => {
      mic.setAttribute("aria-pressed", "true");
      T.stage.setExpression("listening");
      T.stage.setPhase("listening");
    };
    recognizer.onresult = (event) => {
      input.value = Array.from(event.results).map((r) => r[0].transcript).join(" ");
      resize();
    };
    recognizer.onerror = (event) => {
      if (event.error !== "no-speech" && event.error !== "aborted") {
        chat.status("The microphone could not be used. You can type your question instead.");
      }
    };
    recognizer.onend = () => {
      mic.setAttribute("aria-pressed", "false");
      recognizer = null;
      if (T.stage.phase === "listening") T.stage.setPhase("idle");
      input.focus();
    };
    recognizer.start();
  }

  if (Recognition) $el("tutorMic").classList.remove("hidden");
  $el("tutorMic").addEventListener("click", () => (recognizer ? stopListening() : startListening()));

  $el("studentChatForm").addEventListener("submit", (event) => {
    event.preventDefault();
    chat.send($el("studentChatInput").value);
  });

  $el("studentChatInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      chat.send($el("studentChatInput").value);
    }
  });

  // The tutor looks attentive while the student is typing.
  $el("studentChatInput").addEventListener("input", () => {
    resize();
    const typing = $el("studentChatInput").value.length > 0;
    const calm = ["idle", "listening"].includes(T.stage.phase);
    if (typing && calm && T.active) {
      T.stage.setExpression("listening");
      T.stage.setPhase("listening");
    } else if (!typing && T.stage.phase === "listening" && !recognizer) {
      T.stage.setPhase("idle");
    }
  });
  $el("studentChatInput").addEventListener("blur", () => {
    if (T.stage.phase === "listening" && !recognizer) T.stage.setPhase("idle");
  });

  $el("tutorContextClear").addEventListener("click", () => chat.setPageContext(null));
})();
