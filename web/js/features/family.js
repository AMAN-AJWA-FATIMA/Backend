/* Parent-child linking, consent and the linked-children list. */
/* ---------- family linking ---------- */
function getStudentAge(dob){
  if(typeof dob!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(dob))return null;
  const birth=new Date(`${dob}T00:00:00.000Z`);
  if(Number.isNaN(birth.getTime())||birth.toISOString().slice(0,10)!==dob)return null;

  const today=new Date();
  const todayUtc=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth(),today.getUTCDate()));
  if(birth>todayUtc)return null;

  let age=todayUtc.getUTCFullYear()-birth.getUTCFullYear();
  if(
    todayUtc.getUTCMonth()<birth.getUTCMonth()||
    (todayUtc.getUTCMonth()===birth.getUTCMonth()&&todayUtc.getUTCDate()<birth.getUTCDate())
  )age--;
  return age;
}
$("generateInvite").onclick=async()=>{
  try{
    const d=await api("/family/invites",method("POST",{}));
    $("inviteResult").innerHTML=`<div class="code-display">${safe(d.code)}</div><div class="note">Expires: ${safe(d.expires_at)} • Share this code with your parent. It is single-use.</div><button class="btn small" id="copyInvite">Copy code</button>`;
    $("copyInvite").onclick=()=>navigator.clipboard?.writeText(d.code).then(()=>setStatus("Invite code copied.")).catch(()=>setStatus("Could not copy. Select the code and copy it manually.",true));
    setStatus("Invitation generated. Code shown only once.");
  }catch(e){setStatus(e.message,true)}
};
$("linkForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    const d=await api("/family/link",method("POST",{code:$("inviteCode").value.toUpperCase()}));
    $("inviteCode").value="";
    setStatus(`Student linked successfully (student ID ${d.student_id}).`);
    await loadChildren();
  }catch(err){setStatus(err.message,true)}
};
$("loadChildren").onclick=()=>loadChildren().catch(e=>setStatus(e.message,true));
$("curriculumStudentSelect").onchange=async()=>{
  if(!(await stopActiveTimer()))return;
  selectedCurriculumStudentId=$("curriculumStudentSelect").value||null;
  currPage=1;currState={level:"grades",grade:null,subject:null,book:null,chapter:null};
  if(selectedCurriculumStudentId)loadCurriculum();
  else $("curriculumContent").innerHTML=emptyState("Select one of your linked children to view their curriculum.");
};
async function loadChildren(){
  const children=await api("/family/children");
  parentChildren=children;
  // One grade lookup per child, reused for both the dropdown and the list.
  const gradeNames=await Promise.all(children.map(async c=>{
    try{
      const gd=await api(`/curriculum/grades?student_id=${encodeURIComponent(c.user_id)}&page=1&page_size=100`);
      return gd.items?.[0]?.name||"Assigned grade";
    }catch{return "Assigned grade"}
  }));
  const select=$("curriculumStudentSelect");
  select.innerHTML='<option value="">Select a child</option>'+
    children.map((c,i)=>`<option value="${safe(c.user_id)}">${safe(c.name)} — ${safe(gradeNames[i])}</option>`).join("");
  if(!selectedCurriculumStudentId||!children.some(c=>String(c.user_id)===String(selectedCurriculumStudentId))){
    selectedCurriculumStudentId=children.length?children[0].user_id:null;
  }
  select.value=selectedCurriculumStudentId?String(selectedCurriculumStudentId):"";
  if(selectedCurriculumStudentId&&$("section-curriculum").classList.contains("active")&&!readingTimerStartedAt){
    currPage=1;currState={level:"grades",grade:null,subject:null,book:null,chapter:null};
    await loadCurriculum();
  }
  if(!children.length){
    $("childrenList").innerHTML=emptyState("No children linked yet. Link a student to view their curriculum.");
    return;
  }
  $("childrenList").innerHTML=children.map((full,i)=>{
    const dob=full.date_of_birth,consent=full.parent_consent_given;
    const age=getStudentAge(dob);
    const consentBtn=age===null
      ?`<span class="pill warning">Valid date of birth required for consent check</span>`
      :age>=18
        ?`<span class="pill">Consent not required (18+)</span>`
        :consent
          ?`<span class="pill">Consent saved ${safe(full.parent_consent_date||"")}</span>`
          :`<button class="btn small primary consent-btn" data-student="${safe(full.user_id)}">Record parent consent</button>`;
    return `<div class="item"><div class="item-main"><div class="item-title">${safe(full.name)} <span class="pill purple">${safe(full.preferred_language||"")}</span></div><div class="item-meta">Grade: ${safe(gradeNames[i])} • School: ${safe(full.school||"—")} • DOB: ${safe(dob||"—")} • Exam: ${safe(full.exam_date||"—")}</div><div style="margin-top:8px">${consentBtn}</div></div></div>`;
  }).join("");
  document.querySelectorAll(".consent-btn").forEach(b=>b.onclick=async()=>{
    try{
      const d=await api(`/family/children/${encodeURIComponent(b.dataset.student)}/consent`,method("POST",{consent_given:true}));
      setStatus(`Consent recorded on ${d.consent_date}.`);
      await loadChildren();
    }catch(e){setStatus(e.message,true)}
  });
}
