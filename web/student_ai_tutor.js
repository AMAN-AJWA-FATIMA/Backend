
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  let avatars = [];
  let activeSession = null;

  function showStatus(message, error = false) {
    $("studentTutorStatus").textContent = message;
    $("studentTutorStatus").style.color = error
      ? "var(--accent-ink)"
      : "var(--muted)";
  }

  function renderAvatar() {
    const avatar = avatars.find(
      item => item.id === $("studentTutorAvatar").value
    );

    if (!avatar) {
      $("studentTutorPreview").textContent =
        "No tutor selected.";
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

      showStatus(
        `Learning session started. Language: ${session.language}.`
      );
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  $("endTutorSession").addEventListener("click", async () => {
    try {
      if (!activeSession) return;

      const session = await api(
        `/ai-tutor/sessions/${encodeURIComponent(activeSession.id)}/end`,
        method("POST", {})
      );

      activeSession = null;

      $("startTutorSession").disabled = avatars.length === 0;
      $("endTutorSession").disabled = true;
      $("studentTutorAvatar").disabled = false;
      $("studentTutorLanguage").disabled = false;

      showStatus(
        `Learning session ended at ${new Date(session.ended_at).toLocaleTimeString()}.`
      );
    } catch (error) {
      showStatus(error.message, true);
    }
  });

  window.loadStudentTutors = loadStudentTutors;
})();
