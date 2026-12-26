/* Sign-in, role-based layout, session clearing and logout. */
/* ---------- login / initial loads ---------- */
let loginAttempted=false;
async function postLogin(data){
  accessToken=data.access_token;
  currentUser=await api("/auth/me");
  $("authView").classList.add("hidden");$("appView").classList.remove("hidden");$("logoutBtn").classList.remove("hidden");
  $("welcome").textContent=`Welcome, ${currentUser.full_name.split(" ")[0]}`;
  $("roleDescription").textContent=`Your ${currentUser.role} account workspace. Use the navigation to access features permitted by your role.`;
  $("accountPill").textContent=`${currentUser.role} • ${currentUser.email}`;
  $("roleBadge").textContent=currentUser.role;
  displayAccount(currentUser);roleConfig();
  activate(currentUser.role==="admin"?"admin":currentUser.role==="parent"?"family":"dashboard");
  showJSON($("apiOutput"),{message:"Authenticated. Token values intentionally hidden.",access_expires_in:data.expires_in,refresh_expires_in:data.refresh_expires_in});
  setStatus("Signed in successfully.");
  renderRecentBooks();
  await initialLoads();
}
async function initialLoads(){
  if(roleIs("student")){
    try{
      await loadGrades();
      await loadStudentProfile();
    }catch(err){
      setStatus("Could not load student profile: "+err.message,true);
    }
  }
  if(roleIs("parent")){
    await loadParentProfile().catch(()=>{});
    await loadChildren().catch(()=>{});
  }
  if(roleIs("admin")){await loadAdminRecords("grades").catch(()=>{})}
  if(!roleIs("parent")){await loadTasks().catch(()=>{})}
}
function roleConfig(){
  const r=currentUser.role;
    document.querySelectorAll(".admin-tab").forEach(el=>{
    el.classList.toggle("hidden",r!=="admin");
  });
  document.querySelectorAll(".admin-panel").forEach(el=>{
    el.classList.toggle("hidden",r!=="admin");
  });
  $("dashboardNav").classList.toggle("hidden",r!=="student");
  $("studentTutorNav").classList.toggle("hidden",r!=="student");
  $("studentProfileCard").classList.toggle("hidden",r!=="student");
  $("familyNav").classList.toggle("hidden",r==="admin");
  $("tasksNav").classList.toggle("hidden",r==="parent");
  $("parentProfileCard").classList.toggle("hidden",r!=="parent");
  $("inviteCard").classList.toggle("hidden",r!=="student");
  $("linkCard").classList.toggle("hidden",r!=="parent");
  $("childrenCard").classList.toggle("hidden",r!=="parent");
  $("adminNav").classList.toggle("hidden",r!=="admin");
  $("curriculumChildWrap").classList.toggle("hidden",r!=="parent");
  $("taskHint").textContent=r==="admin"?"Tasks visible to your admin account.":"Tasks belonging to your account.";
  $("studentTutorPanel").classList.toggle("hidden", r !== "student");
}
$("registerForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    const d=await api("/auth/register",method("POST",{full_name:$("regName").value,email:$("regEmail").value,password:$("regPassword").value,role:$("regRole").value}),false);
    setStatus(`Account created (${d.role}). Sign in to continue.`);e.target.reset();
  }catch(err){setStatus(err.message,true)}
};
$("loginForm").onsubmit=async e=>{
  e.preventDefault();
  loginAttempted=true;
  try{
    const d=await api("/auth/login",method("POST",{email:$("loginEmail").value,password:$("loginPassword").value}),false);
    e.target.reset();await postLogin(d);
  }catch(err){
    if(!currentUser){accessToken=null}
    setStatus(err.message,true);
  }
};

/* ---------- session clear / logout ---------- */
function clearSession(){
  window.clearStudentTutorSession?.();
  resetTimerState();
  accessToken=null;currentUser=null;parentChildren=[];selectedCurriculumStudentId=null;
  adminRecordCache={};managedBooks=[];studentProfileExists=false;readingProgress=null;readingBookmarks=[];
  currPage=1;currState={level:"grades",grade:null,subject:null,book:null,chapter:null};
  ["studentName","studentSchool","studentExam","studentDob","parentName","parentPhone","inviteCode","taskTitle","taskDescription",
   "adminRecordSelect","adminBody","adminLearningRecordSelect","adminLearningBody","editBookId","editBookTitle","editBookDescription"].forEach(id=>$(id).value="");
  $("studentGrade").disabled=false;
  $("studentGrade").innerHTML='<option value="">Choose grade</option>';
  $("studentLanguage").value="English";
  $("studentProfileState").textContent="";$("parentProfileState").textContent="";
  $("accountDetails").textContent="Account details will appear here.";
  $("inviteResult").innerHTML="";
  $("childrenList").innerHTML=emptyState("Use refresh to load linked children.");
  $("curriculumStudentSelect").innerHTML='<option value="">Select a child</option>';
  $("taskList").innerHTML=emptyState("Refresh to load tasks.");
  $("recentTasks").innerHTML=emptyState("Your tasks will appear here.");
  $("recentBooks").innerHTML=emptyState("Books you open will appear here.");
  $("usersList").innerHTML=emptyState("Open this section and select Load accounts.");
  $("manageBooksList").innerHTML=emptyState("Refresh to load books.");
  $("storedPdfsList").innerHTML=emptyState("Refresh the list to check stored PDFs.");
  $("storageBookId").innerHTML='<option value="">Load books first</option>';
  $("storagePageId").innerHTML='<option value="">Select a book first</option>';$("storagePageId").disabled=true;
  $("storageSelectionHint").textContent="Load books to select a file destination.";
  $("adminParentFields").innerHTML="";$("adminLearningParentFields").innerHTML="";
  $("editBookForm").classList.add("hidden");
  $("curriculumContent").innerHTML=emptyState("Load grades to begin exploring.");
  $("curriculumPager").textContent="";
  $("adminResult").textContent="Results will appear here.";
  $("adminLearningResult").textContent="Results will appear here.";
  $("storageResult").textContent="Storage operation responses will appear here.";
  $("apiOutput").textContent="Responses will be shown here. Tokens are not displayed.";
  $("appView").classList.add("hidden");$("authView").classList.remove("hidden");$("logoutBtn").classList.add("hidden");
}
async function logout(){
  if(!(await stopActiveTimer(" Logout cancelled.")))return;
  let warn="";
  try{await api("/auth/logout",{method:"POST"},false)}
  catch(e){warn=" The server could not revoke the session: "+e.message}
  clearSession();
  setStatus("Logged out."+(warn||" Refresh token revoked."),!!warn);
}
$("logoutBtn").addEventListener("click",logout);
$("logoutInline").addEventListener("click",logout);


// Restore a still-valid login after all application modules have loaded.
async function restoreSession(){
  try{
    const data=await refreshSession();
    if(loginAttempted)return;
    accessToken=data.access_token;
    await postLogin(data);
  }catch(error){
    if(loginAttempted)return;
    accessToken=null;
    currentUser=null;
  }
}
if (document.readyState === "complete") {
  restoreSession();
} else {
  window.addEventListener("load", restoreSession, { once: true });
}
