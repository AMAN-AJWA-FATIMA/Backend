(() => {
  "use strict";

  const BASE = "/ai-tutor/admin";
  const GESTURES = ["smile", "worry", "angry", "thinking", "listening"];
  let avatars = [];
  let models = [];
  let selectedAvatarId = null;
  let selectedModelId = null;
  let gesturePreviewSvg = "";

  const el = id => document.getElementById(id);
  const escapeHtml = value => safe(value ?? "");
  const showResult = (id, value) => showJSON(el(id), value);
  const reportError = (id, error) => {
    showResult(id, {error: error.message || String(error)});
    setStatus(error.message || String(error), true);
  };

  function gesturePayload() {
    return Object.fromEntries(GESTURES.map(name => [
      name, el(`aiGesture_${name}`).value.trim()
    ]));
  }

  function applyGesturePreview() {
  const name = el("aiGesturePreviewSelect").value;
  const value = el(`aiGesture_${name}`).value.trim();

  const preview = el("aiGestureAvatarPreview");
  preview.innerHTML = gesturePreviewSvg;

  const svg = preview.querySelector("svg");
  if (svg) {
    svg.classList.add("tutor-svg");
    setAdminAvatarExpression(svg, name);
    svg.dataset.gestureIdentifier = value;
  }

  el("aiGesturePreviewName").textContent =
    name.charAt(0).toUpperCase() + name.slice(1);

  el("aiGesturePreviewValue").textContent =
    value || "No identifier configured.";
}


function setAdminAvatarExpression(svg, expression) {
  // Same faces the students see: one shared table (js/tutor/expressions.js).
  window.TutorLipSync.expressions.applyExpression(svg, expression);
}

  function resetAvatarForm() {
    selectedAvatarId = null;
    el("aiAvatarForm").reset();
    el("aiAvatarFormTitle").textContent = "Create avatar";
    el("aiAvatarSave").textContent = "Create avatar";
    el("aiAvatarCancel").classList.add("hidden");
  }
function resetModelForm() {
  selectedModelId = null;
  el("aiModelForm").reset();
  el("aiModelFormTitle").textContent = "Add model configuration";
  el("aiModelSave").textContent = "Add model";
  el("aiModelCancel").classList.add("hidden");
  updateModelFields();
}

async function loadGesturePreview() {
  try {
    const response = await fetch(
      "/web/assets/student_tutor_avatar.svg",
      { credentials: "same-origin" }
    );

    if (!response.ok) {
      throw new Error("Could not load avatar preview.");
    }

    gesturePreviewSvg = await response.text();
    applyGesturePreview();
  } catch (error) {
    el("aiGestureAvatarPreview").textContent = error.message;
  }
}

loadGesturePreview();
  function updateModelFields() {
    const local = el("aiModelType").value === "local";
    el("aiModelExternalFields").classList.toggle("hidden", local);
    el("aiModelLocalFields").classList.toggle("hidden", !local);
  }

  function renderAvatars() {
    const target = el("aiAvatarList");
    target.innerHTML = avatars.length ? avatars.map(avatar => `
      <article class="ai-tutor-item">
        <img class="ai-tutor-avatar-image" id="ai-avatar-image-${escapeHtml(avatar.id)}"
             alt="Avatar image" src="" hidden>
        <div class="ai-tutor-item-main">
          <div class="ai-tutor-item-title">${escapeHtml(avatar.name)}</div>
          <div class="ai-tutor-meta">${escapeHtml(avatar.persona)}</div>
          <div class="ai-tutor-meta">ID: ${escapeHtml(avatar.id)}</div>
          <div class="ai-tutor-item-actions">
            <button class="btn" type="button" data-avatar-action="edit" data-id="${escapeHtml(avatar.id)}">Edit</button>
            <button class="btn" type="button" data-avatar-action="lab" data-id="${escapeHtml(avatar.id)}">Test in lab</button>
            <button class="btn" type="button" data-avatar-action="image" data-id="${escapeHtml(avatar.id)}">Upload image</button>
            <button class="btn" type="button" data-avatar-action="view" data-id="${escapeHtml(avatar.id)}">View image</button>
            <button class="btn" type="button" data-avatar-action="toggle" data-id="${escapeHtml(avatar.id)}">${avatar.is_active ? "Deactivate" : "Activate"}</button>
            <button class="btn danger" type="button" data-avatar-action="delete" data-id="${escapeHtml(avatar.id)}">Delete</button>
          </div>
        </div>
        <span class="ai-tutor-status ${avatar.is_active ? "" : "inactive"}">${avatar.is_active ? "Active" : "Inactive"}</span>
      </article>
    `).join("") : emptyState("No avatars configured yet.");

    const selector = el("aiAssetAvatar");
    selector.innerHTML = '<option value="">Select an avatar</option>' +
      avatars.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)}</option>`).join("");
  }

  const formatBytes = bytes => {
    if (!bytes) return "0 MB";
    const units = ["B", "KB", "MB", "GB"];
    let value = bytes;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit += 1; }
    return `${value.toFixed(unit > 1 ? 1 : 0)} ${units[unit]}`;
  };

  function downloadBlock(model) {
    if (model.model_type !== "local") return "";
    const id = escapeHtml(model.id);
    const downloading = model.download_status === "downloading";
    const percent = model.download_progress == null ? null : Math.round(model.download_progress * 100);
    const progress = downloading || model.download_status === "ready"
      ? `<progress max="1" value="${model.download_progress ?? 0}" ${percent == null ? "" : `aria-label="Download ${percent} percent"`}></progress>
         <div class="ai-tutor-meta">${formatBytes(model.downloaded_bytes)}${model.total_bytes ? ` of ${formatBytes(model.total_bytes)}` : ""}${percent == null ? "" : ` (${percent}%)`}</div>`
      : "";
    const error = model.download_error ? `<div class="ai-tutor-meta ai-tutor-error">${escapeHtml(model.download_error)}</div>` : "";
    const url = model.download_url ? `<div class="ai-tutor-meta">Source: ${escapeHtml(model.download_url)}</div>` : "";
    const buttons = [
      model.download_url && !downloading ? `<button class="btn primary" type="button" data-model-action="download" data-id="${id}">${model.download_status === "ready" ? "Download again" : "Download"}</button>` : "",
      downloading ? `<button class="btn" type="button" data-model-action="cancel" data-id="${id}">Cancel download</button>` : "",
      model.download_status === "ready" && !downloading ? `<button class="btn danger" type="button" data-model-action="files" data-id="${id}">Remove file</button>` : "",
    ].join("");
    return `${url}${progress}${error}<div class="ai-tutor-item-actions">${buttons}</div>`;
  }

  function renderModels() {
    el("aiModelList").innerHTML = models.length ? models.map(model => `
      <article class="ai-tutor-item">
        <div class="ai-tutor-item-main">
          <div class="ai-tutor-item-title">${escapeHtml(model.provider)} — ${escapeHtml(model.model_name)}</div>
          <div class="ai-tutor-meta">${escapeHtml(model.model_type.toUpperCase())} · ${escapeHtml(model.id)}</div>
          <div class="ai-tutor-meta">${model.model_type === "external"
            ? `Endpoint: ${escapeHtml(model.endpoint_url)} · Key variable: ${escapeHtml(model.api_key_env)}`
            : `Local path: ${escapeHtml(model.local_model_path)}`}</div>
          ${downloadBlock(model)}
          <div class="ai-tutor-item-actions">
            <button class="btn" type="button" data-model-action="test" data-id="${escapeHtml(model.id)}">Test reply</button>
            <button class="btn" type="button" data-model-action="edit" data-id="${escapeHtml(model.id)}">Edit</button>
            <button class="btn" type="button" data-model-action="toggle" data-id="${escapeHtml(model.id)}">${model.is_active ? "Deactivate" : "Activate"}</button>
            <button class="btn danger" type="button" data-model-action="delete" data-id="${escapeHtml(model.id)}">Delete</button>
          </div>
        </div>
        <div>
          <span class="ai-tutor-status ${model.is_active ? "" : "inactive"}">${model.is_active ? "Active" : "Inactive"}</span>
          <div class="ai-tutor-meta">Status: ${escapeHtml(model.download_status)}</div>
        </div>
      </article>
    `).join("") : emptyState("No AI model configurations yet.");
    scheduleModelPolling();
  }

  // While a download runs, refresh the list every 2 seconds to show progress.
  let pollTimer = null;
  function scheduleModelPolling() {
    clearTimeout(pollTimer);
    pollTimer = null;
    if (!models.some(model => model.download_status === "downloading")) return;
    pollTimer = setTimeout(() => {
      if (!roleIs("admin")) return;
      loadModels().catch(error => reportError("aiModelResult", error));
    }, 2000);
  }

  async function loadAvatars() {
    avatars = await api(`${BASE}/avatars`);
    renderAvatars();
    window.dispatchEvent(new CustomEvent("tutor-admin-loaded", {detail: {avatars}}));
  }

  async function loadModels() {
    models = await api(`${BASE}/models`);
    renderModels();
  }

  window.loadAiTutor = async function() {
    if (!roleIs("admin")) return;
    await Promise.all([loadAvatars(), loadModels()]);
    setStatus("AI Tutor administration loaded.");
  };

  function editAvatar(id) {
    const avatar = avatars.find(item => item.id === id);
    if (!avatar) return;
    selectedAvatarId = id;
    el("aiAvatarName").value = avatar.name;
    el("aiAvatarPersona").value = avatar.persona;
    GESTURES.forEach(name => {
      el(`aiGesture_${name}`).value = avatar.gestures?.[name] || "";
    });
    el("aiAvatarFormTitle").textContent = "Edit avatar";
    el("aiAvatarSave").textContent = "Save avatar";
    el("aiAvatarCancel").classList.remove("hidden");
    el("aiAvatarForm").scrollIntoView({behavior:"smooth", block:"center"});
  }

  function editModel(id) {
    const model = models.find(item => item.id === id);
    if (!model) return;
    selectedModelId = id;
    el("aiModelType").value = model.model_type;
    el("aiModelProvider").value = model.provider;
    el("aiModelName").value = model.model_name;
    el("aiModelEndpoint").value = model.endpoint_url || "";
    el("aiModelKeyEnv").value = model.api_key_env || "";
    el("aiModelPath").value = model.local_model_path || "";
    el("aiModelDownloadUrl").value = model.download_url || "";
    el("aiModelSha256").value = model.expected_sha256 || "";
    el("aiModelStatus").value = model.download_status;
    el("aiModelActive").checked = model.is_active;
    updateModelFields();
    el("aiModelFormTitle").textContent = "Edit model configuration";
    el("aiModelSave").textContent = "Save changes";
    el("aiModelCancel").classList.remove("hidden");
    el("aiModelForm").scrollIntoView({behavior:"smooth", block:"center"});
  }

  el("aiAvatarForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const payload = {
        name: el("aiAvatarName").value.trim(),
        persona: el("aiAvatarPersona").value.trim(),
        gestures: gesturePayload()
      };
      const path = selectedAvatarId
        ? `${BASE}/avatars/${encodeURIComponent(selectedAvatarId)}`
        : `${BASE}/avatars`;
      const result = await api(path, method(selectedAvatarId ? "PATCH" : "POST", payload));
      showResult("aiAvatarResult", result);
      resetAvatarForm();
      await loadAvatars();
      setStatus("Avatar saved successfully.");
    } catch (error) {
      reportError("aiAvatarResult", error);
    }
  });

  el("aiAvatarCancel").addEventListener("click", resetAvatarForm);
  el("aiAvatarRefresh").addEventListener("click", () => loadAvatars().catch(e => reportError("aiAvatarResult", e)));

  el("aiAvatarList").addEventListener("click", async event => {
    const button = event.target.closest("[data-avatar-action]");
    if (!button) return;
    const {id, avatarAction} = {id:button.dataset.id, avatarAction:button.dataset.avatarAction};
    try {
      if (avatarAction === "edit") return editAvatar(id);
      if (avatarAction === "lab") {
        window.dispatchEvent(new CustomEvent("tutor-lab-open", {detail: {id}}));
        return;
      }
      if (avatarAction === "image") {
        el("aiAssetAvatar").value = id;
        el("aiAvatarImageFile").click();
        return;
      }
      if (avatarAction === "view") {
        const result = await api(`${BASE}/avatars/${encodeURIComponent(id)}/asset`);
        if (!isSafeUrl(result.url)) throw new Error("The server returned an unsafe image URL.");
        window.open(result.url, "_blank", "noopener,noreferrer");
        showResult("aiAvatarResult", result);
        return;
      }
      if (avatarAction === "toggle") {
        const avatar = avatars.find(item => item.id === id);
        await api(`${BASE}/avatars/${encodeURIComponent(id)}`, method("PATCH", {is_active:!avatar.is_active}));
        await loadAvatars();
        setStatus("Avatar status updated.");
        return;
      }
      if (avatarAction === "delete") {
        if (!confirm("Delete this avatar? This cannot be undone.")) return;
        const result = await api(`${BASE}/avatars/${encodeURIComponent(id)}`, {method:"DELETE"});
        showResult("aiAvatarResult", result);
        await loadAvatars();
        setStatus("Avatar deleted.");
      }
    } catch (error) {
      reportError("aiAvatarResult", error);
    }
  });

  el("aiAvatarImageFile").addEventListener("change", async event => {
    const file = event.target.files[0];
    const id = el("aiAssetAvatar").value;
    try {
      if (!id) throw new Error("Select an avatar before uploading.");
      if (!file) return;
      if (!["image/jpeg","image/png","image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP image.");
      if (file.size > 10 * 1024 * 1024) throw new Error("Image exceeds the 10 MB limit.");
      const form = new FormData();
      form.append("file", file);
      const result = await api(`${BASE}/avatars/${encodeURIComponent(id)}/asset`, {method:"POST", body:form});
      showResult("aiAvatarResult", result);
      setStatus("Avatar image uploaded.");
    } catch (error) {
      reportError("aiAvatarResult", error);
    } finally {
      event.target.value = "";
    }
  });

  el("aiGesturePreviewSelect").addEventListener(
  "change",
  applyGesturePreview
);

GESTURES.forEach(name => {
  el(`aiGesture_${name}`).addEventListener("input", () => {
    if (el("aiGesturePreviewSelect").value === name) {
      applyGesturePreview();
    }
  });
});

  el("aiModelType").addEventListener("change", updateModelFields);
  el("aiModelForm").addEventListener("submit", async event => {
    event.preventDefault();
    try {
      const type = el("aiModelType").value;
      const payload = {
        provider:el("aiModelProvider").value.trim(),
        model_name:el("aiModelName").value.trim(),
        model_type:type,
        download_status:el("aiModelStatus").value,
        is_active:el("aiModelActive").checked
      };
      if (type === "external") {
        payload.endpoint_url = el("aiModelEndpoint").value.trim();
        payload.api_key_env = el("aiModelKeyEnv").value.trim();
      } else {
        payload.local_model_path = el("aiModelPath").value.trim();
        payload.download_url = el("aiModelDownloadUrl").value.trim() || null;
        payload.expected_sha256 = el("aiModelSha256").value.trim() || null;
      }
      const path = selectedModelId
        ? `${BASE}/models/${encodeURIComponent(selectedModelId)}`
        : `${BASE}/models`;
      if (selectedModelId) delete payload.model_type;
      const result = await api(path, method(selectedModelId ? "PATCH" : "POST", payload));
      showResult("aiModelResult", result);
      resetModelForm();
      await loadModels();
      setStatus("AI model configuration saved.");
    } catch (error) {
      reportError("aiModelResult", error);
    }
  });

  el("aiModelCancel").addEventListener("click", resetModelForm);
  el("aiModelRefresh").addEventListener("click", () => loadModels().catch(e => reportError("aiModelResult", e)));
  el("aiModelList").addEventListener("click", async event => {
    const button = event.target.closest("[data-model-action]");
    if (!button) return;
    const id = button.dataset.id;
    try {
      if (button.dataset.modelAction === "edit") return editModel(id);
      const model = models.find(item => item.id === id);
      if (button.dataset.modelAction === "toggle") {
        await api(`${BASE}/models/${encodeURIComponent(id)}`, method("PATCH", {is_active:!model.is_active}));
        await loadModels();
        setStatus("Model activation status updated.");
      } else if (button.dataset.modelAction === "download") {
        const result = await api(`${BASE}/models/${encodeURIComponent(id)}/download`, {method: "POST"});
        showResult("aiModelResult", result);
        await loadModels();
        setStatus("Model download started.");
      } else if (button.dataset.modelAction === "cancel") {
        await api(`${BASE}/models/${encodeURIComponent(id)}/download/cancel`, {method: "POST"});
        setStatus("Cancelling the download...");
        await loadModels();
      } else if (button.dataset.modelAction === "files") {
        if (!confirm("Remove the downloaded model file from the server? The configuration is kept.")) return;
        const result = await api(`${BASE}/models/${encodeURIComponent(id)}/files`, {method: "DELETE"});
        showResult("aiModelResult", result);
        await loadModels();
        setStatus("Downloaded model file removed.");
      } else if (button.dataset.modelAction === "test") {
        button.disabled = true;
        try {
          const result = await api(`${BASE}/models/${encodeURIComponent(id)}/test`, {method: "POST"});
          showResult("aiModelResult", result);
          setStatus("Model replied successfully.");
        } finally {
          button.disabled = false;
        }
      } else if (button.dataset.modelAction === "delete") {
        if (!confirm("Delete this model configuration?")) return;
        const result = await api(`${BASE}/models/${encodeURIComponent(id)}`, {method:"DELETE"});
        showResult("aiModelResult", result);
        await loadModels();
        setStatus("Model configuration deleted.");
      }
    } catch (error) {
      reportError("aiModelResult", error);
    }
  });

  document.querySelectorAll("[data-ai-tutor-view]").forEach(button => {
    button.addEventListener("click", () => {
      const view = button.dataset.aiTutorView;

      document.querySelectorAll("[data-ai-tutor-view]").forEach(tab => {
        const active = tab === button;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
      });

      document.querySelectorAll(".ai-tutor-section").forEach(section => {
        section.classList.toggle(
          "active",
          section.id === `ai-tutor-section-${view}`
        );
      });
    });
  });

  resetAvatarForm();
  resetModelForm();
})();
