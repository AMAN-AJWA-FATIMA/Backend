/* Small helpers: status line, escaping, URL safety, signed-URL tabs. */
function setStatus(msg,error=false){$("status").textContent=msg||"";$("status").classList.toggle("error",!!error)}
function showJSON(el,data){if(el)el.textContent=JSON.stringify(data,null,2)}
function method(method,body){return{method,body:body===undefined?undefined:JSON.stringify(body)}}
function roleIs(r){return currentUser?.role===r}
function safe(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function emptyState(text){return `<div class="empty">${safe(text)}</div>`}

// Only allow https links (or http on localhost for local dev storage).
function isSafeUrl(u){
  try{
    const x=new URL(u,location.href);
    if(x.protocol==="https:")return true;
    return x.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(x.hostname);
  }catch{return false}
}
function openSignedUrl(tab,url){
  if(!isSafeUrl(url)){tab.close();setStatus("The server returned an unsafe file link.",true);return false}
  tab.location=url;return true;
}
