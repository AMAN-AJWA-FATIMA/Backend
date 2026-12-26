/* Page reader: bookmarks, reading timer and 'ask the tutor'. */
async function renderPages(items){
  const studentView=roleIs("student"),bookId=currState.book?.id;
  readingProgress=null;readingBookmarks=[];
  if(studentView&&bookId){
    try{readingProgress=await api(`/reading-progress/${bookId}`)}catch{}
    try{const all=await api("/bookmarks");readingBookmarks=all.filter(x=>x.book_id===bookId)}catch{}
  }
  const pageCards=await Promise.all(items.map(async p=>{
    let imageUrl="";
    if(p.id){
      try{
        const q=roleIs("parent")?`?student_id=${encodeURIComponent(selectedCurriculumStudentId)}`:"";
        const signed=await api(`/storage/pages/${p.id}/image${q}`);
        if(signed.url&&isSafeUrl(signed.url))imageUrl=signed.url;
      }catch{}
    }
    const bookmarked=readingBookmarks.some(x=>x.page_no===p.page_no);
    const controls=studentView?`<div class="curriculum-actions"><button class="btn small primary ask-tutor-page-btn" data-page-id="${safe(p.id)}" data-page="${safe(p.page_no)}">Ask AI Tutor about this page</button><button class="btn small bookmark-btn" data-page="${safe(p.page_no)}">${bookmarked?"Remove bookmark":"Bookmark"}</button><button class="btn small timer-btn" data-page="${safe(p.page_no)}">Start reading timer</button><button class="btn small primary save-reading-btn" data-page="${safe(p.page_no)}">Stop &amp; save progress</button></div>`:"";
    const saved=studentView&&readingProgress?.page_no===p.page_no?`<p class="note">Last saved reading page: ${safe(readingProgress.page_no)} • Total time: ${Math.floor(readingProgress.time_spent_seconds/60)} min ${readingProgress.time_spent_seconds%60} sec</p>`:"";
    return `<article class="curr-item"><h4>Page ${safe(p.page_no)}</h4>${imageUrl?`<img src="${safe(imageUrl)}" alt="Page ${safe(p.page_no)}">`:""}<p>${safe(p.text||"No page text available.")}</p>${saved}${controls}</article>`;
  }));
  $("curriculumContent").innerHTML=pageCards.join("");
  if(!studentView)return;

  document.querySelectorAll(".ask-tutor-page-btn").forEach(button=>{
    button.onclick=()=>{
      const page=items.find(item=>String(item.id)===button.dataset.pageId);
      if(!page)return;

      window.dispatchEvent(new CustomEvent("curriculum-page-selected",{
        detail:{
          pageNo:page.page_no,
          text:page.text||"",
          bookTitle:currState.book?.title||"Current book",
          chapterTitle:currState.chapter?.title||""
        }
      }));

      activate("ai-tutor").then(switched=>{if(switched)$("studentTutorPanel").scrollIntoView({behavior:"smooth",block:"start"});});
    };
  });

  document.querySelectorAll(".bookmark-btn").forEach(b=>b.onclick=async()=>{
    const pageNo=Number(b.dataset.page);
    const existing=readingBookmarks.find(x=>x.page_no===pageNo);
    try{
      if(existing){
        await api(`/bookmarks/${existing.id}`,{method:"DELETE"});
        readingBookmarks=readingBookmarks.filter(x=>x.id!==existing.id);b.textContent="Bookmark";
      }else{
        const added=await api("/bookmarks",method("POST",{book_id:bookId,page_no:pageNo}));
        readingBookmarks.push(added);b.textContent="Remove bookmark";
      }
      setStatus("Bookmark updated.");
    }catch(err){setStatus(err.message,true)}
  });

  document.querySelectorAll(".timer-btn").forEach(b=>b.onclick=async()=>{
    if(readingTimerStartedAt){
      try{await saveActiveReadingProgress(readingTimerBookId,readingTimerPage)}
      catch(err){setStatus(`Previous timer could not be saved: ${err.message}`,true);return}
      // Carry the saved total forward so the new timer does not lose time.
      if(readingTimerBookId===bookId)readingProgress=readingProgress||null;
    }
    if(readingTimerInterval)clearInterval(readingTimerInterval);
    if(readingTimerAutosaveInterval)clearInterval(readingTimerAutosaveInterval);
    readingTimerStartedAt=Date.now();
    readingTimerPage=Number(b.dataset.page);
    readingTimerBookId=bookId;
    readingTimerBaseSeconds=Number(readingProgress?.time_spent_seconds||0);
    b.textContent="Timer running…";
    readingTimerInterval=setInterval(()=>{
      const elapsed=Math.floor((Date.now()-readingTimerStartedAt)/1000);
      b.textContent=`Timer running: ${Math.floor(elapsed/60)}m ${elapsed%60}s`;
    },1000);
    readingTimerAutosaveInterval=setInterval(async()=>{
      try{await saveActiveReadingProgress(readingTimerBookId,readingTimerPage);setStatus("Reading progress autosaved.")}
      catch(err){setStatus(`Autosave failed: ${err.message}`,true)}
    },30000);
    setStatus(`Reading timer started for page ${readingTimerPage}.`);
  });

  document.querySelectorAll(".save-reading-btn").forEach(b=>b.onclick=async()=>{
    const pageNo=Number(b.dataset.page);
    try{
      let result;
      if(readingTimerStartedAt&&readingTimerBookId===bookId&&readingTimerPage===pageNo){
        result=await saveActiveReadingProgress(bookId,pageNo);
        resetTimerState();
      }else{
        const previous=Number(readingProgress?.time_spent_seconds||0);
        result=await api(`/reading-progress/${bookId}`,method("PUT",{page_no:pageNo,time_spent_seconds:previous}));
        readingProgress=result;
      }
      setStatus(`Reading progress saved. Total recorded: ${Math.floor(result.time_spent_seconds/60)}m ${result.time_spent_seconds%60}s`);
      loadCurriculum();
    }catch(err){setStatus(err.message,true)}
  });
}
