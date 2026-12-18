/* API client with automatic token refresh and paged curriculum loading. */
/* ---------- API ---------- */
let refreshing=null;
function refreshSession(){
  if(!refreshing){
    refreshing=(async()=>{
      const res=await fetch("/auth/refresh",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({refresh_token:refreshToken})});
      const d=await res.json().catch(()=>({}));
      if(!res.ok)throw new Error(d.detail||"Session expired.");
      accessToken=d.access_token;refreshToken=d.refresh_token;
    })().finally(()=>{refreshing=null});
  }
  return refreshing;
}
async function api(path,opt={},auth=true,retry=true){
  const h={...(opt.body instanceof FormData?{}:{"Content-Type":"application/json"}),...(opt.headers||{})};
  if(auth&&accessToken)h.Authorization="Bearer "+accessToken;
  let res;
  try{res=await fetch(path,{...opt,headers:h})}
  catch(e){const err=new Error("Network error. Check your connection and try again.");err.status=0;throw err}
  if(res.status===204)return null;
  if(res.status===401&&auth&&retry&&refreshToken){
    try{await refreshSession()}
    catch{
      clearSession();
      setStatus("Session expired. Please sign in again.",true);
      const err=new Error("Session expired. Please sign in again.");err.status=401;throw err;
    }
    return api(path,opt,auth,false);
  }
  let d={};
  try{d=await res.json()}catch{}
  if(!res.ok){
    let detail=d.detail;
    if(Array.isArray(detail))detail=detail.map(x=>x.msg||JSON.stringify(x)).join("; ");
    const err=new Error(detail||`HTTP ${res.status}`);err.status=res.status;throw err;
  }
  return d;
}
async function getAllCurriculumItems(url){
  const first=await api(`${url}?page=1&page_size=100`);
  const items=[...(first.items||[])];
  for(let page=2;page<=(first.pages||1);page++){
    const result=await api(`${url}?page=${page}&page_size=100`);
    items.push(...(result.items||[]));
  }
  return items;
}
