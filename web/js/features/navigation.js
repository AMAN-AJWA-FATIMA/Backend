/* Sidebar navigation between sections. */
/* ---------- navigation ---------- */
function displayAccount(u){$("accountDetails").innerHTML=`<div class="list"><div class="item"><div class="item-main"><div class="item-title">${safe(u.full_name)}</div><div class="item-meta">${safe(u.email)}</div></div><span class="pill">Account #${safe(u.id)}</span></div><div class="note">Account ID: ${safe(u.id)} • Created: ${safe(u.created_at||"—")}</div></div>`}
// Returns true if the section was actually switched.
async function activate(section){
  if(section!=="curriculum"&&!(await stopActiveTimer()))return false;
  if(section!=="curriculum")window.stopTutorSpeech?.();
  document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.section===section));
  document.querySelectorAll(".section").forEach(s=>s.classList.toggle("active",s.id==="section-"+section));
  return true;
}
document.querySelectorAll(".nav-btn").forEach(b=>b.addEventListener("click",async()=>{
  const section=b.dataset.section;
  if(!(await activate(section)))return;
  if(section==="curriculum"){
  loadCurriculum().catch(()=>{});
  if (roleIs("student")) {
  loadStudentTutors().catch(error =>
    setStatus("Could not load AI tutors: " + error.message, true)
  );
}
}
  if(section==="admin")loadAdminRecords("grades").catch(e=>setStatus(e.message,true));
}));
