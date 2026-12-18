/* Admin: book PDFs and page images (object storage). */
/* ---------- admin: files ---------- */
// Admin book records already carry grade_name, subject_name and pdf_available,
// so no per-grade / per-subject / per-book requests are needed.
function bookLocation(book){return `${book.grade_name||"Grade"} / ${book.subject_name||"Subject"}`}
async function loadStorageBooks(){
  const bookSelect=$("storageBookId"),pageSelect=$("storagePageId");
  bookSelect.innerHTML='<option value="">Loading books…</option>';
  pageSelect.innerHTML='<option value="">Select a book first</option>';pageSelect.disabled=true;
  $("storageSelectionHint").textContent="Loading all administrator-managed books…";
  try{
    const books=await getAllCurriculumItems("/curriculum/admin/books");
    bookSelect.innerHTML='<option value="">Select a book</option>'+books.map(book=>
      `<option value="${safe(book.id)}">${safe(`${book.title||"Untitled book"} — ${bookLocation(book)} (${book.published?"Published":"Unpublished"})`)}</option>`).join("");
    $("storageSelectionHint").textContent=books.length?`${books.length} book(s), including unpublished books, available. Select one to load its pages.`:"No books found in the curriculum.";
    if(!books.length){pageSelect.innerHTML='<option value="">No pages available</option>';pageSelect.disabled=true}
  }catch(error){
    bookSelect.innerHTML='<option value="">Could not load books</option>';
    $("storageSelectionHint").textContent=error.message;
    throw error;
  }
}
async function loadStoredPdfs(){
  const container=$("storedPdfsList");
  container.innerHTML=emptyState("Checking server storage…");
  try{
    const books=await getAllCurriculumItems("/curriculum/admin/books");
    if(!books.length){container.innerHTML=emptyState("No curriculum books found.");return}
    container.innerHTML=books.map(book=>`
      <div class="item">
        <div class="item-main">
          <div class="item-title">${safe(book.title||"Untitled book")}</div>
          <div class="item-meta">${safe(bookLocation(book))} · ${book.published?"Published":"Unpublished"}</div>
        </div>
        <span class="pill ${book.pdf_available?"":"warning"}">${book.pdf_available?"PDF available":"No PDF uploaded"}</span>
        ${book.pdf_available?`<button class="btn small primary open-stored-pdf" data-id="${safe(book.id)}" type="button">Open PDF</button>`:""}
      </div>`).join("");
    document.querySelectorAll(".open-stored-pdf").forEach(button=>button.onclick=async()=>{
      const tab=window.open("about:blank","_blank");
      if(!tab){setStatus("Pop-up blocked. Allow pop-ups to open the PDF.",true);return}
      tab.opener=null;
      try{
        const result=await api(`/storage/books/${encodeURIComponent(button.dataset.id)}/pdf`);
        if(openSignedUrl(tab,result.url))setStatus("Opening PDF. The signed link expires automatically.");
      }catch(error){
        tab.close();setStatus(error.message,true);
        loadStoredPdfs().catch(()=>{});
      }
    });
  }catch(error){
    container.innerHTML=emptyState(`Could not load PDF list: ${error.message}`);
    throw error;
  }
}
async function loadStoragePages(bookId){
  const pageSelect=$("storagePageId");
  pageSelect.disabled=true;
  pageSelect.innerHTML='<option value="">Loading pages…</option>';
  if(!bookId){pageSelect.innerHTML='<option value="">Select a book first</option>';return}
  const chapters=await getAllCurriculumItems(`/curriculum/books/${bookId}/chapters`);
  const pages=[];
  for(const chapter of chapters){
    const chapterPages=await getAllCurriculumItems(`/curriculum/chapters/${chapter.id}/pages`);
    for(const page of chapterPages)pages.push({...page,selectionLabel:`Page ${page.page_no} — Chapter ${chapter.chapter_no}: ${chapter.title||"Untitled chapter"}`});
  }
  pageSelect.innerHTML='<option value="">Select a page</option>'+pages.map(page=>`<option value="${safe(page.id)}">${safe(page.selectionLabel)}</option>`).join("");
  pageSelect.disabled=pages.length===0;
  $("storageSelectionHint").textContent=pages.length?`${pages.length} page(s) loaded. Select a page to upload or delete its image.`:"No pages found for this book.";
}
$("storageBookId").onchange=async()=>{
  try{await loadStoragePages($("storageBookId").value)}
  catch(error){
    $("storagePageId").innerHTML='<option value="">Could not load pages</option>';
    $("storagePageId").disabled=true;
    $("storageSelectionHint").textContent=error.message;
    setStatus(error.message,true);
  }
};
$("refreshStorageBooks").onclick=()=>loadStorageBooks().then(()=>setStatus("Book list refreshed.")).catch(error=>setStatus(error.message,true));
$("refreshStoredPdfs").onclick=()=>loadStoredPdfs().then(()=>setStatus("Available PDF list refreshed.")).catch(error=>setStatus(error.message,true));

async function runStorageUpload(path,fileInputId,label){
  const file=$(fileInputId).files[0];
  if(!file)throw new Error(`Select a ${label} file first.`);
  const form=new FormData();form.append("file",file);
  const result=await api(path,{method:"POST",body:form});
  showJSON($("storageResult"),result);
  $(fileInputId).value="";
  setStatus(`${label} uploaded successfully.`);
}
async function runStorageDelete(path,label){
  if(!confirm(`Permanently delete this ${label}?`))return;
  const result=await api(path,{method:"DELETE"});
  showJSON($("storageResult"),result??{status:"deleted"});
  setStatus(`${label} deleted successfully.`);
}
const storageFail=error=>{showJSON($("storageResult"),{error:error.message});setStatus(error.message,true)};
$("uploadBookPdf").onclick=async()=>{
  try{
    const id=$("storageBookId").value;
    if(!id)throw new Error("Select a book first.");
    const file=$("bookPdfFile").files[0];
    if(!file)throw new Error("Select a PDF file.");
    if(file.size>50*1024*1024)throw new Error("PDF exceeds the 50 MB limit.");
    if(file.type!=="application/pdf")throw new Error("Select a PDF file.");
    await runStorageUpload(`/storage/books/${encodeURIComponent(id)}/pdf`,"bookPdfFile","Book PDF");
    await loadStoredPdfs().catch(()=>{});
  }catch(error){storageFail(error)}
};
$("deleteBookPdf").onclick=async()=>{
  try{
    const id=$("storageBookId").value;
    if(!id)throw new Error("Select a book first.");
    await runStorageDelete(`/storage/books/${encodeURIComponent(id)}/pdf`,"book PDF");
    await loadStoredPdfs().catch(()=>{});
  }catch(error){storageFail(error)}
};
$("uploadPageImage").onclick=async()=>{
  try{
    const id=$("storagePageId").value;
    if(!id)throw new Error("Select a page first.");
    const file=$("pageImageFile").files[0];
    if(!file)throw new Error("Select an image file.");
    if(file.size>10*1024*1024)throw new Error("Image exceeds the 10 MB limit.");
    if(!["image/jpeg","image/png","image/webp"].includes(file.type))throw new Error("Select a JPEG, PNG or WebP image.");
    await runStorageUpload(`/storage/pages/${encodeURIComponent(id)}/image`,"pageImageFile","Page image");
  }catch(error){storageFail(error)}
};
$("deletePageImage").onclick=async()=>{
  try{
    const id=$("storagePageId").value;
    if(!id)throw new Error("Select a page first.");
    await runStorageDelete(`/storage/pages/${encodeURIComponent(id)}/image`,"page image");
  }catch(error){storageFail(error)}
};
