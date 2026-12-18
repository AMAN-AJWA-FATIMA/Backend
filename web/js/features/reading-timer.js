/* Reading timer: idempotent 30-second progress saves. */
/* ---------- reading timer ---------- */
async function saveActiveReadingProgress(bookId,pageNo){
  if(!readingTimerStartedAt||readingTimerBookId!==bookId)return null;
  const previousSave=readingTimerSavePromise;
  const saveRequest=(async()=>{
    if(previousSave)await previousSave.catch(()=>{});
    if(!readingTimerStartedAt||readingTimerBookId!==bookId)return null;
    const elapsed=Math.floor((Date.now()-readingTimerStartedAt)/1000);
    return api(`/reading-progress/${bookId}`,method("PUT",{page_no:pageNo,time_spent_seconds:readingTimerBaseSeconds+elapsed}));
  })();
  readingTimerSavePromise=saveRequest;
  try{
    const result=await saveRequest;
    if(result&&currState.book?.id===bookId)readingProgress=result;
    return result;
  }finally{
    if(readingTimerSavePromise===saveRequest)readingTimerSavePromise=null;
  }
}
function resetTimerState(){
  if(readingTimerInterval)clearInterval(readingTimerInterval);
  if(readingTimerAutosaveInterval)clearInterval(readingTimerAutosaveInterval);
  readingTimerStartedAt=null;readingTimerPage=null;readingTimerBookId=null;
  readingTimerBaseSeconds=0;readingTimerElapsed=0;readingTimerInterval=null;readingTimerAutosaveInterval=null;
}
// Saves and stops a running timer. Returns false if the save failed (caller should abort).
async function stopActiveTimer(failSuffix=""){
  if(!readingTimerStartedAt)return true;
  try{await saveActiveReadingProgress(readingTimerBookId,readingTimerPage)}
  catch(err){setStatus(`Could not save reading progress: ${err.message}${failSuffix}`,true);return false}
  resetTimerState();
  setStatus("Reading progress saved.");
  return true;
}
