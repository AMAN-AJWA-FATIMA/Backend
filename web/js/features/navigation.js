/* Sidebar navigation between sections. */
/* ---------- navigation ---------- */
function displayAccount(u){$("accountDetails").innerHTML=`<div class="list"><div class="item"><div class="item-main"><div class="item-title">${safe(u.full_name)}</div><div class="item-meta">${safe(u.email)}</div></div><span class="pill">Account #${safe(u.id)}</span></div><div class="note">Account ID: ${safe(u.id)} • Created: ${safe(u.created_at||"—")}</div></div>`}
// Returns true if the section was actually switched.

async function activate(section) {
  if (section !== "curriculum" && !(await stopActiveTimer())) return false;

  if (section !== "curriculum") window.stopTutorSpeech?.();

  document.querySelectorAll(".nav-btn").forEach((button) => {
    button.classList.toggle("active", button.dataset.section === section);
  });

  document.querySelectorAll(".section").forEach((element) => {
    element.classList.toggle("active", element.id === "section-" + section);
  });

  if (section === "ai-tutor" && roleIs("student")) {
    try {
      await loadStudentTutors();
    } catch (error) {
      setStatus("Could not load AI tutors: " + error.message, true);
    }
  }

  return true;
}


document.querySelectorAll(".nav-btn").forEach((button) => {
  button.addEventListener("click", async () => {
    const section = button.dataset.section;

    if (!(await activate(section))) return;

    if (section === "curriculum") {
      loadCurriculum().catch(() => {});
    }

    if (section === "admin") {
      loadAdminRecords("grades").catch((error) => setStatus(error.message, true));
    }
  });
});