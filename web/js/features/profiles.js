/* Student and parent profile forms. */
/* ---------- student profile ---------- */
async function loadGrades(){
  const response=await api("/curriculum/grades?page=1&page_size=100");
  const select=$("studentGrade");
  const selected=select.value;
  select.innerHTML='<option value="">Choose grade</option>';
  for(const grade of response.items||[]){
    const option=document.createElement("option");
    option.value=grade.id;option.textContent=grade.name;
    select.appendChild(option);
  }
  if(selected)select.value=selected;
}
async function loadStudentProfile(){
  try{
    const profile=await api("/profiles/student/me");
    studentProfileExists=true;
    $("studentName").value=profile.name||"";
    $("studentGrade").value=profile.grade_id??"";
    $("studentSchool").value=profile.school||"";
    $("studentExam").value=profile.exam_date||"";
    $("studentDob").value=profile.date_of_birth||"";
    $("studentLanguage").value=profile.preferred_language||"English";
    // Students cannot change their assigned grade after profile creation.
    $("studentGrade").disabled=true;
    $("studentProfileState").textContent="Profile loaded. Contact an administrator if your assigned grade is incorrect.";
    return profile;
  }catch(err){
    if(err.status!==404)throw err;
    studentProfileExists=false;
    $("studentGrade").disabled=false;
    $("studentProfileState").textContent="Complete your profile and select your grade.";
    return null;
  }
}
$("studentProfileForm").onsubmit=async e=>{
  e.preventDefault();
  const gradeId=$("studentGrade").value;
  if(!studentProfileExists&&!gradeId){setStatus("Please select your grade before saving.",true);return}
  const body={
    name:$("studentName").value.trim(),
    school:$("studentSchool").value.trim()||null,
    exam_date:$("studentExam").value||null,
    date_of_birth:$("studentDob").value||null,
    preferred_language:$("studentLanguage").value
  };
  if(!studentProfileExists)body.grade_id=gradeId;
  try{
    const result=await api(studentProfileExists?"/profiles/student/me":"/profiles/student",method(studentProfileExists?"PATCH":"POST",body));
    studentProfileExists=true;
    $("studentGrade").disabled=true;
    setStatus("Student profile saved successfully.");
    await loadGrades();
    await loadStudentProfile();
    $("studentProfileState").textContent=`Profile saved successfully for ${result.name}.`;
  }catch(err){setStatus(err.message,true)}
};
$("loadStudentProfile").onclick=async()=>{
  try{await loadGrades();await loadStudentProfile();setStatus("Student profile reloaded.")}
  catch(err){setStatus(err.message,true)}
};

/* ---------- parent profile ---------- */
async function loadParentProfile(){
  const p=await api("/profiles/parent/me");
  $("parentName").value=p.name||"";$("parentPhone").value=p.phone||"";
  $("parentProfileState").textContent="Profile loaded.";
  return p;
}
$("loadParentProfile").onclick=()=>loadParentProfile().then(()=>setStatus("Parent profile reloaded.")).catch(e=>setStatus(e.message,true));
$("parentProfileForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    let existing=null;
    try{existing=await api("/profiles/parent/me")}catch(err){if(err.status!==404)throw err}
    const body={name:$("parentName").value,phone:$("parentPhone").value||null};
    const d=await api(existing?"/profiles/parent/me":"/profiles/parent",method(existing?"PATCH":"POST",body));
    $("parentProfileState").textContent=`Saved profile for ${d.name}.`;
    setStatus("Parent profile saved.");
  }catch(err){setStatus(err.message,true)}
};
