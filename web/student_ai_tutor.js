(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let avatars = [];
  let activeSession = null;
  let sending = false;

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

  function renderAvatar() {
    const avatar = avatars.find(
      item => item.id === $("studentTutorAvatar").value
    );

    if (!avatar) {
      $("studentTutorPreview").textContent = "No tutor selected.";
      return;
    }

    const image = avatar.image_url && isSafeUrl(avatar.image_url)
      ? `<img src="${safe(avatar.image_url)}"
           alt="${safe(avatar.name)}"
           class="student-tutor-image">`
      : "";

    const gestures = Object.keys(avatar.gestures || {})
      .map(safe)
      .join(", ");

    $("studentTutorPreview").innerHTML = `
      <div class="student-tutor-profile">
        ${image}
        <div>
          <h4>${safe(avatar.name)}</h4>
          <p>${safe(avatar.persona)}</p>
          <p class="note">Configured gestures: ${gestures || "None"}</p>
        </div>
      </div>
    `;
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
      if (!avatarId) throw new Error("Select an available tutor first.");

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
    showChatStatus("Your tutor is preparing a response...");

    try {
      const response = await api(
        `/ai-tutor/sessions/${encodeURIComponent(activeSession.id)}/chat`,
        method("POST", { message })
      );

      appendMessage("assistant", response.answer);
      showChatStatus("Response received.");
    } catch (error) {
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

      activeSession = null;

      $("startTutorSession").disabled = avatars.length === 0;
      $("endTutorSession").disabled = true;
      $("studentTutorAvatar").disabled = false;
      $("studentTutorLanguage").disabled = false;
      $("studentChatInput").disabled = true;
      $("studentChatSend").disabled = true;
      $("studentChat").classList.add("hidden");

      showStatus(
        `Learning session ended at ${new Date(session.ended_at).toLocaleTimeString()}.`
      );
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  window.loadStudentTutors = loadStudentTutors;
})();
