
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let avatars = [];
  let activeSession = null;
  let sending = false;
  let tutorSvgMarkup = "";


  const EXPRESSIONS = [
    "smile", "worry", "angry", "thinking", "listening"
  ];

  function showStatus(message, error = false) {
    $("studentTutorStatus").textContent = message;
    $("studentTutorStatus").style.color = error
      ? "var(--accent-ink)"
      : "var(--muted)";
  }

  function showChatStatus(message, error = false) {
    $("studentChatStatus").textContent = message;
    $("studentChatStatus").style.color = error
      ? "var(--accent-ink)"
      : "var(--muted)";
  }

  function setAvatarExpression(expression) {
  const avatarElement = document.querySelector(
    ".tutor-avatar-stage svg"
  );

  if (!avatarElement) return;

  avatarElement.classList.add("tutor-svg");

  const selected = EXPRESSIONS.includes(expression)
    ? expression
    : "smile";

  const selectedAvatar = avatars.find(
    item => item.id === $("studentTutorAvatar").value
  );

  const gestureIdentifier =
    selectedAvatar?.gestures?.[selected] || "";

  avatarElement.dataset.expression = selected;
  avatarElement.dataset.gestureIdentifier = gestureIdentifier;

  const leftBrow =
    avatarElement.querySelector(".brow.left") ||
    avatarElement.querySelector('path[d^="M257 213"]');

  const rightBrow =
    avatarElement.querySelector(".brow.right") ||
    avatarElement.querySelector('path[d^="M402 210"]');

  const leftEye = avatarElement.querySelector(
    'ellipse[cx="293"]'
  );

  const rightEye = avatarElement.querySelector(
    'ellipse[cx="423"]'
  );

  const mouth = avatarElement.querySelector("#mouth-smile");

  leftBrow?.classList.add("brow", "left");
  rightBrow?.classList.add("brow", "right");
  leftEye?.classList.add("eye", "left");
  rightEye?.classList.add("eye", "right");
  mouth?.classList.add("mouth-shape");


  const expressions = {
    smile: {
      leftBrow: "M257 213 Q286 194 317 210",
      rightBrow: "M402 210 Q432 194 462 213",
      eye: [16, 21],
      mouth: "M319 331 Q357 360 399 331"
    },
    worry: {
      leftBrow: "M257 207 Q286 224 317 210",
      rightBrow: "M402 210 Q432 224 462 207",
      eye: [13, 17],
      mouth: "M319 350 Q357 319 399 350"
    },
    angry: {
      leftBrow: "M257 222 Q286 194 317 204",
      rightBrow: "M402 204 Q432 194 462 222",
      eye: [16, 12],
      mouth: "M319 345 Q357 333 399 345"
    },
    thinking: {
      leftBrow: "M257 207 Q286 188 317 205",
      rightBrow: "M402 216 Q432 216 462 213",
      eye: [12, 17],
      mouth: "M339 340 Q357 328 380 338"
    },
    listening: {
      leftBrow: "M257 205 Q286 188 317 205",
      rightBrow: "M402 205 Q432 188 462 205",
      eye: [16, 23],
      mouth: "M339 340 Q357 348 375 340"
    }
  };

  const shape = expressions[selected];
  const face = avatarElement.querySelector(
  'path.skin[d^="M230 170"]'
);

face?.classList.toggle("face-angry", selected === "angry");

  leftBrow?.setAttribute("d", shape.leftBrow);
  rightBrow?.setAttribute("d", shape.rightBrow);

  leftEye?.setAttribute("rx", shape.eye[0]);
  leftEye?.setAttribute("ry", shape.eye[1]);
  rightEye?.setAttribute("rx", shape.eye[0]);
  rightEye?.setAttribute("ry", shape.eye[1]);

  if (mouth) {
    mouth.setAttribute("d", shape.mouth);
  }


  if (mouth) {
    mouth.setAttribute("d", mouthExpressions[selected]);
  }

  const label = document.querySelector(
    ".tutor-expression-label"
  );

  if (label) {
    label.textContent =
      selected.charAt(0).toUpperCase() + selected.slice(1);
  }
}

  function createTutorSvg() {
  return tutorSvgMarkup;
}

async function loadTutorSvgAsset() {
  const response = await fetch(
    "/web/assets/student_tutor_avatar.svg",
    { credentials: "same-origin" }
  );

  if (!response.ok) {
    throw new Error("Could not load the student tutor avatar.");
  }

  tutorSvgMarkup = await response.text();

  if (!tutorSvgMarkup.includes('id="mouth-smile"')) {
    throw new Error("The tutor SVG asset is invalid.");
  }
}

  function renderAvatar() {
    const avatar = avatars.find(
      item => item.id === $("studentTutorAvatar").value
    );

    if (!avatar) {
      $("studentTutorPreview").textContent = "No tutor selected.";
      return;
    }

    $("studentTutorPreview").innerHTML = `
      <div class="student-tutor-profile">
        <div class="tutor-avatar-stage">
          ${createTutorSvg()}
          <span class="tutor-expression-label">Smile</span>
        </div>

        <div class="tutor-avatar-details">
          <h4>${safe(avatar.name)}</h4>
          <p>${safe(avatar.persona)}</p>
          <p class="note">Interactive AI tutor avatar</p>
        </div>
      </div>
    `;

    setAvatarExpression(activeSession ? "listening" : "smile");
  }


function cleanSpeechText(message) {
  return String(message || "")
    // Preserve code content but remove code fences.
    .replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
    .replace(/`([^`]+)`/g, "$1")

    // Read link labels, not URLs.
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, "")

    // Remove Markdown formatting.
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/([*_~])([^*_~]+)\1/g, "$2")

    // Remove emojis and emoji-related characters.
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u20E3]/gu, "")
    .replace(/[\uFE0E\uFE0F\u200D]/g, "")

    // Remove remaining formatting symbols and normalize spacing.
    .replace(/[*_~`|]/g, " ")
    .replace(/\n+/g, ". ")
    .replace(/[ \t]+/g, " ")
    .trim();
}

  function speakTutorResponse(message) {
    if (!("speechSynthesis" in window) ||
        !("SpeechSynthesisUtterance" in window)) {
      setAvatarExpression("smile");
      showChatStatus("Response received. Voice playback is unavailable in this browser.");
      return;
    }

    window.speechSynthesis.cancel();

    const cleanMessage = cleanSpeechText(message);
    const utterance = new SpeechSynthesisUtterance(cleanMessage);
    const language = $("studentTutorLanguage").value;

    utterance.lang = language === "Urdu" ? "ur-PK" : "en-US";
    utterance.rate = 0.95;
    utterance.pitch = 1;

    utterance.onstart = () => {
      const avatar = document.querySelector(".tutor-avatar-stage svg");
      if (avatar) avatar.classList.add("is-speaking");
      setAvatarExpression("smile");
      showChatStatus("Your tutor is speaking...");
    };

    utterance.onend = () => {
      const avatar = document.querySelector(".tutor-avatar-stage svg");
      if (avatar) avatar.classList.remove("is-speaking");

      if (activeSession) {
        setAvatarExpression("listening");
        showChatStatus("Ask another question.");
      }
    };

    utterance.onerror = () => {
      const avatar = document.querySelector(".tutor-avatar-stage svg");
      if (avatar) avatar.classList.remove("is-speaking");

      if (activeSession) {
        setAvatarExpression("listening");
      }

      showChatStatus("Response received, but voice playback failed.");
    };

    window.speechSynthesis.speak(utterance);
  }

  function stopTutorSpeech() {
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }

    const avatar = document.querySelector(".tutor-avatar-stage svg");
    if (avatar) avatar.classList.remove("is-speaking");
  }

  function appendMessage(role, message) {
    const container = $("studentChatMessages");

    const empty = container.querySelector(".empty");
    if (empty) empty.remove();

    const article = document.createElement("article");
    article.className = `student-chat-message ${role}`;

    const label = document.createElement("strong");
    label.textContent = role === "user" ? "You" : "AI Tutor";

    const content = document.createElement("p");
    content.textContent = message;

    article.append(label, content);
    container.appendChild(article);
    container.scrollTop = container.scrollHeight;
  }

  function clearChat() {
    $("studentChatMessages").innerHTML =
      '<p class="empty">Your conversation will appear here.</p>';

    $("studentChatInput").value = "";
  }

  async function loadStudentTutors() {
    if (!currentUser || currentUser.role !== "student") return;
    if (!tutorSvgMarkup) {
  await loadTutorSvgAsset();
}
    const previous = $("studentTutorAvatar").value;
    const result = await api("/ai-tutor/avatars");

    avatars = result;

    $("studentTutorAvatar").innerHTML = avatars.length
      ? avatars.map(item =>
          `<option value="${safe(item.id)}">${safe(item.name)}</option>`
        ).join("")
      : '<option value="">No active tutors available</option>';

    if (avatars.some(item => item.id === previous)) {
      $("studentTutorAvatar").value = previous;
    }

    $("studentTutorLanguage").value =
      $("studentLanguage").value || "English";

    $("startTutorSession").disabled =
      avatars.length === 0 || Boolean(activeSession);

    renderAvatar();

    if (!avatars.length) {
      showStatus("No active tutors are currently available.");
    } else {
      showStatus("Available tutors loaded.");
    }
  }

  $("studentTutorAvatar").addEventListener("change", renderAvatar);

  $("refreshStudentTutors").addEventListener("click", async () => {
    try {
      await loadStudentTutors();
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  $("startTutorSession").addEventListener("click", async () => {
    try {
      if (activeSession) return;

      const avatarId = $("studentTutorAvatar").value;
      if (!avatarId) {
        throw new Error("Select an available tutor first.");
      }

      const session = await api(
        "/ai-tutor/sessions",
        method("POST", {
          avatar_id: avatarId,
          language: $("studentTutorLanguage").value
        })
      );

      activeSession = session;

      $("startTutorSession").disabled = true;
      $("endTutorSession").disabled = false;
      $("studentTutorAvatar").disabled = true;
      $("studentTutorLanguage").disabled = true;

      $("studentChat").classList.remove("hidden");
      $("studentChatLanguage").textContent = session.language;
      $("studentChatInput").disabled = false;
      $("studentChatSend").disabled = false;

      clearChat();
      setAvatarExpression("listening");

      showChatStatus("Ask your tutor a question.");
      showStatus(
        `Learning session started. Language: ${session.language}.`
      );
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  $("studentChatForm").addEventListener("submit", async event => {
    event.preventDefault();

    if (!activeSession || sending) return;

    const message = $("studentChatInput").value.trim();
    if (!message) return;

    sending = true;

    $("studentChatInput").disabled = true;
    $("studentChatSend").disabled = true;

    appendMessage("user", message);
    $("studentChatInput").value = "";

    setAvatarExpression("thinking");
    showChatStatus("Your tutor is preparing a response...");

    try {
      const response = await api(
        `/ai-tutor/sessions/${encodeURIComponent(activeSession.id)}/chat`,
        method("POST", { message })
      );

      appendMessage("assistant", response.answer);
      speakTutorResponse(response.answer);
    } catch (error) {
      setAvatarExpression("listening");
      showChatStatus(error.message, true);
    } finally {
      sending = false;

      if (activeSession) {
        $("studentChatInput").disabled = false;
        $("studentChatSend").disabled = false;
        $("studentChatInput").focus();
      }
    }
  });

  $("endTutorSession").addEventListener("click", async () => {
    try {
      if (!activeSession) return;

      if (sending) {
        showStatus("Wait for the current tutor response before ending.", true);
        return;
      }

      const session = await api(
        `/ai-tutor/sessions/${encodeURIComponent(activeSession.id)}/end`,
        method("POST", {})
      );

      stopTutorSpeech();
      activeSession = null;

      $("startTutorSession").disabled = avatars.length === 0;
      $("endTutorSession").disabled = true;
      $("studentTutorAvatar").disabled = false;
      $("studentTutorLanguage").disabled = false;
      $("studentChatInput").disabled = true;
      $("studentChatSend").disabled = true;
      $("studentChat").classList.add("hidden");

      setAvatarExpression("smile");

      showStatus(
        `Learning session ended at ${new Date(session.ended_at).toLocaleTimeString()}.`
      );
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  window.loadStudentTutors = loadStudentTutors;
})();
