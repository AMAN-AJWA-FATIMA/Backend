/* Curriculum browser: grades > subjects > books > chapters > pages. */
/* ---------- curriculum explorer ---------- */
const GRADES_STATE=()=>({level:"grades",grade:null,subject:null,book:null,chapter:null});
function pathRender(){
  const steps=[["grades","Grades"],["subjects","Subjects"],["books","Books"],["chapters","Chapters"],["pages","Pages"]];
  $("curriculumPath").innerHTML=steps.map(([level,label])=>`<button class="crumb ${currState.level===level?"active":""}" data-level="${level}">${label}</button>`).join("");
  document.querySelectorAll(".crumb").forEach(b=>b.onclick=async()=>{
    const l=b.dataset.level;
    const ok=l==="grades"||(l==="subjects"&&currState.grade)||(l==="books"&&currState.subject)||(l==="chapters"&&currState.book)||(l==="pages"&&currState.chapter);
    if(!ok)return;
    if(!(await stopActiveTimer()))return;
    if(l==="grades")currState=GRADES_STATE();
    else if(l==="subjects"){currState.level=l;currState.subject=null;currState.book=null;currState.chapter=null}
    else if(l==="books"){currState.level=l;currState.book=null;currState.chapter=null}
    else if(l==="chapters"){currState.level=l;currState.chapter=null}
    else currState.level=l;
    currPage=1;loadCurriculum();
  });
}
$("curriculumHome").onclick=async()=>{
  if(!(await stopActiveTimer()))return;
  currState=GRADES_STATE();currPage=1;loadCurriculum();
};
async function loadCurriculum(){
  if(!currentUser)return;
  if(roleIs("parent")&&!selectedCurriculumStudentId){$("curriculumContent").innerHTML=emptyState("Link a child and select them to view their grade curriculum.");return}
  pathRender();
  const level=currState.level;
  const url=level==="grades"?"/curriculum/grades"
    :level==="subjects"?`/curriculum/grades/${currState.grade.id}/subjects`
    :level==="books"?`/curriculum/subjects/${currState.subject.id}/books`
    :level==="chapters"?`/curriculum/books/${currState.book.id}/chapters`
    :`/curriculum/chapters/${currState.chapter.id}/pages`;
  try{
    const accessQuery=roleIs("parent")?`student_id=${encodeURIComponent(selectedCurriculumStudentId)}&`:"";
    const d=await api(url+`?${accessQuery}page=${currPage}&page_size=20`);
    const items=d.items||[];
    $("curriculumPager").textContent=`Page ${d.page} of ${d.pages||0} • ${d.total} records`;
    if(!items.length){
      $("curriculumContent").innerHTML=emptyState("No records on this page. Admin may need to seed or publish content.");
    }else if(level==="pages"){
      await renderPages(items);
    }else{
      renderBrowseList(items,level);
    }
    const prev=document.createElement("button");prev.className="btn small";prev.textContent="Previous";prev.disabled=currPage<=1;
    prev.onclick=async()=>{if(!(await stopActiveTimer()))return;currPage--;loadCurriculum()};
    const next=document.createElement("button");next.className="btn small";next.textContent="Next";next.disabled=currPage>=d.pages;
    next.onclick=async()=>{if(!(await stopActiveTimer()))return;currPage++;loadCurriculum()};
    const pbar=document.createElement("div");pbar.className="pagination";pbar.append(prev,next);
    $("curriculumContent").append(pbar);
  }catch(e){
    $("curriculumContent").innerHTML=emptyState(e.message);
    setStatus(e.message,true);
  }
}
function renderBrowseList(items,level){
  $("curriculumContent").innerHTML=items.map(x=>{
    const label=level==="grades"||level==="subjects"?x.name:level==="books"?x.title:`Chapter ${x.chapter_no}: ${x.title}`;
    const info=level==="books"
      ?`<p>${safe(x.description||"")}</p><span class="pill">${x.published?"Published":"Not published"}</span>${x.published?`<div class="curriculum-actions"><button class="btn small pdf-btn" data-id="${safe(x.id)}">Open PDF</button></div>`:""}`
      :"";
    return `<article class="book-row"><div class="item"><div class="item-main"><div class="item-title">${safe(label)}</div>${info}</div><button class="btn small primary browse-btn" data-id="${safe(x.id)}">${level==="chapters"?"Open pages":"Explore"}</button></div></article>`;
  }).join("");
  document.querySelectorAll(".browse-btn").forEach(b=>b.onclick=async()=>{
    const item=items.find(x=>String(x.id)===b.dataset.id);
    if(!item)return;
    if(!(await stopActiveTimer()))return;
    if(level==="grades"){currState.grade=item;currState.level="subjects"}
    else if(level==="subjects"){currState.subject=item;currState.level="books"}
    else if(level==="books"){currState.book=item;currState.level="chapters";trackRecentBook(item)}
    else if(level==="chapters"){currState.chapter=item;currState.level="pages"}
    currPage=1;loadCurriculum();
  });
  document.querySelectorAll(".pdf-btn").forEach(b=>b.onclick=async()=>{
    const tab=window.open("about:blank","_blank");
    if(!tab){setStatus("Pop-up blocked. Allow pop-ups to open the PDF.",true);return}
    tab.opener=null;
    try{
      const pdfQuery=roleIs("parent")?`?student_id=${encodeURIComponent(selectedCurriculumStudentId)}`:"";
      const d=await api(`/storage/books/${encodeURIComponent(b.dataset.id)}/pdf${pdfQuery}`);
      if(openSignedUrl(tab,d.url))setStatus("Opening book PDF.");
    }catch(err){tab.close();setStatus(err.message,true)}
  });
}
