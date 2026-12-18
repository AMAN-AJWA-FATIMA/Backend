/* Recently opened books, remembered per user. */
/* ---------- recent books (per user) ---------- */
function recentKey(){return currentUser?`recentBooks:${currentUser.id}`:null}
function getRecentBooks(){
  const k=recentKey();if(!k)return[];
  try{return JSON.parse(localStorage.getItem(k)||"[]")}catch{return[]}
}
function trackRecentBook(book){
  const k=recentKey();
  if(k){
    const recent=getRecentBooks().filter(x=>x.id!==book.id);
    recent.unshift({id:book.id,title:book.title||"Untitled book",visited_at:new Date().toISOString()});
    try{localStorage.setItem(k,JSON.stringify(recent.slice(0,6)))}catch{}
  }
  renderRecentBooks();
}
function renderRecentBooks(){
  const el=$("recentBooks");if(!el)return;
  const books=getRecentBooks();
  el.innerHTML=books.length?books.map(b=>`<div class="item"><div class="item-main"><div class="item-title">${safe(b.title)}</div><div class="item-meta">Recently opened</div></div></div>`).join(""):emptyState("Books you open will appear here.");
}
