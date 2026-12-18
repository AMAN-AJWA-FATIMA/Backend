/* Admin: tab switching and lazy loading of each admin view. */
document.querySelectorAll(".admin-tab").forEach(button=>button.addEventListener("click",async()=>{
  const view=button.dataset.adminView;
  document.querySelectorAll(".admin-tab").forEach(tab=>tab.classList.toggle("active",tab===button));
  document.querySelectorAll(".admin-panel").forEach(panel=>panel.classList.toggle("active",panel.id===`admin-panel-${view}`));
  const report=error=>setStatus(error.message,true);
  if(view==="grades")await loadAdminRecords("grades").catch(report);
  if(view==="learning"){
    await loadManageBooks().catch(report);
    await loadAdminRecords("learning").catch(report);
    await loadAdminParentFields("learning").catch(report);
  }
  if(view==="files"){
    await loadStorageBooks().catch(report);
    await loadStoredPdfs().catch(report);
  }
  if(view==="accounts")$("usersList").innerHTML=emptyState("Select Load accounts to retrieve user records.");
  if(view==="ai-tutor")await loadAiTutor().catch(report);
}));
