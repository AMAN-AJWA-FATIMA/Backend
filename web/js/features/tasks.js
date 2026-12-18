/* Personal task list. */
/* ---------- tasks ---------- */
async function loadTasks(){
  const tasks=await api("/tasks/");
  $("recentTasks").innerHTML=tasks.length
    ?tasks.slice(0,5).map(t=>`<div class="item"><div class="item-main"><div class="item-title">${safe(t.title)}</div><div class="item-meta">${t.is_completed?"Completed":"Open"}</div></div></div>`).join("")
    :emptyState("No tasks yet.");
  if(!tasks.length){$("taskList").innerHTML=emptyState("No tasks found.");return}
  $("taskList").innerHTML=tasks.map(t=>`<div class="item"><div class="item-main"><div class="item-title">${safe(t.title)} ${t.is_completed?'<span class="pill">Complete</span>':'<span class="pill warning">Open</span>'}</div><div class="item-meta">${safe(t.description||"No description")} • Task #${safe(t.id)}</div></div><div class="actions"><button class="btn small toggle-task" data-id="${safe(t.id)}" data-done="${t.is_completed}">${t.is_completed?"Reopen":"Complete"}</button><button class="btn small danger delete-task" data-id="${safe(t.id)}">Delete</button></div></div>`).join("");
  document.querySelectorAll(".toggle-task").forEach(b=>b.onclick=async()=>{
    try{await api(`/tasks/${encodeURIComponent(b.dataset.id)}`,method("PATCH",{is_completed:b.dataset.done!=="true"}));await loadTasks()}
    catch(e){setStatus(e.message,true)}
  });
  document.querySelectorAll(".delete-task").forEach(b=>b.onclick=async()=>{
    if(!confirm("Delete this task?"))return;
    try{await api(`/tasks/${encodeURIComponent(b.dataset.id)}`,method("DELETE"));await loadTasks()}
    catch(e){setStatus(e.message,true)}
  });
}
$("refreshTasks").onclick=()=>loadTasks().catch(e=>setStatus(e.message,true));
$("taskForm").onsubmit=async e=>{
  e.preventDefault();
  try{
    await api("/tasks/",method("POST",{title:$("taskTitle").value,description:$("taskDescription").value||null,user_id:currentUser.id,is_completed:false}));
    e.target.reset();await loadTasks();setStatus("Task created.");
  }catch(err){setStatus(err.message,true)}
};
