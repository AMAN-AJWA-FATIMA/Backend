/* Admin: user list. */
async function loadUsers(){
  const users=await api("/users/");
  $("usersList").innerHTML=users.length
    ?users.map(u=>`<div class="item"><div class="item-main"><div class="item-title">${safe(u.full_name)}</div><div class="item-meta">${safe(u.email)} • ID ${safe(u.id)}</div></div><span class="pill">Account #${safe(u.id)}</span></div>`).join("")
    :emptyState("No registered users.");
}
$("loadUsers").onclick=()=>loadUsers().catch(e=>setStatus(e.message,true));
