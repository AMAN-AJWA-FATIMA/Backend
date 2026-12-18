/* Admin: manage books. */
/* ---------- admin: books ---------- */
async function refreshBookViews(){
  await loadManageBooks();
  await loadStorageBooks().catch(()=>{});
  await loadStoredPdfs().catch(()=>{});
}
async function loadManageBooks(){
  const container=$("manageBooksList");
  container.innerHTML=emptyState("Loading all books…");
  try{
    const books=await getAllCurriculumItems("/curriculum/admin/books");
    managedBooks=books;
    if(!books.length){container.innerHTML=emptyState("No books found. New books remain unpublished until approved.");return}
    container.innerHTML=books.map(book=>`
      <div class="item">
        <div class="item-main">
          <div class="item-title">${safe(book.title||"Untitled book")}</div>
          <div class="item-meta">${safe(book.grade_name||"Grade")} · ${safe(book.subject_name||"Subject")} · ${book.published?"Published":"Unpublished"} · PDF ${book.pdf_available?"available":"not uploaded"}</div>
          <div class="item-meta">${book.published?"Visible to eligible students and linked parents":"Hidden from students and parents until approved"}</div>
        </div>
        <div class="actions">
          <button class="btn small edit-managed-book" data-id="${safe(book.id)}" type="button">Edit details</button>
          <button class="btn small ${book.published?"":"primary"} toggle-managed-book" data-id="${safe(book.id)}" type="button">${book.published?"Unpublish":"Publish"}</button>
          <button class="btn small danger delete-managed-book" data-id="${safe(book.id)}" type="button">Delete</button>
        </div>
      </div>`).join("");
    const find=b=>managedBooks.find(item=>String(item.id)===b.dataset.id);
    document.querySelectorAll(".edit-managed-book").forEach(button=>button.onclick=()=>{
      const book=find(button);if(!book)return;
      $("editBookId").value=book.id;
      $("editBookTitle").value=book.title||"";
      $("editBookDescription").value=book.description||"";
      $("editBookPublished").value=String(Boolean(book.published));
      $("editBookForm").classList.remove("hidden");
      $("editBookForm").scrollIntoView({behavior:"smooth",block:"nearest"});
    });
    document.querySelectorAll(".toggle-managed-book").forEach(button=>button.onclick=async()=>{
      const book=find(button);if(!book)return;
      const next=!book.published;
      if(!confirm(`${next?"Publish":"Unpublish"} “${book.title}”? ${next?"Eligible students and linked parents will be able to view it.":"It will be hidden from students and parents."}`))return;
      try{
        await api(`/curriculum/admin/books/${encodeURIComponent(book.id)}`,method("PATCH",{published:next}));
        setStatus(`Book ${next?"published":"unpublished"} successfully.`);
        await refreshBookViews();
      }catch(error){setStatus(error.message,true)}
    });
    document.querySelectorAll(".delete-managed-book").forEach(button=>button.onclick=async()=>{
      const book=find(button);
      if(!book||!confirm(`Delete “${book.title||"this book"}”? This cannot be undone.`))return;
      try{
        await api(`/curriculum/admin/books/${encodeURIComponent(book.id)}`,method("DELETE"));
        setStatus(`Book “${book.title}” deleted.`);
        $("editBookForm").classList.add("hidden");
        await refreshBookViews();
      }catch(error){setStatus(error.message,true)}
    });
  }catch(error){
    container.innerHTML=emptyState(`Could not load books: ${error.message}`);
    throw error;
  }
}
$("refreshManageBooks").onclick=()=>loadManageBooks().catch(error=>setStatus(error.message,true));
$("cancelEditBook").onclick=()=>$("editBookForm").classList.add("hidden");
$("editBookForm").onsubmit=async event=>{
  event.preventDefault();
  const id=$("editBookId").value;
  const payload={
    title:$("editBookTitle").value.trim(),
    description:$("editBookDescription").value.trim()||null,
    published:$("editBookPublished").value==="true"
  };
  try{
    await api(`/curriculum/admin/books/${encodeURIComponent(id)}`,method("PATCH",payload));
    $("editBookForm").classList.add("hidden");
    setStatus("Book updated successfully.");
    await refreshBookViews();
  }catch(error){setStatus(error.message,true)}
};
