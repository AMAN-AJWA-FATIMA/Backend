/* Light / dark theme toggle. */
/* ---------- theme ---------- */
function applyTheme(t){document.documentElement.setAttribute("data-theme",t);$("themeBtn").textContent=t==="dark"?"Light mode":"Dark mode";$("themeBtn").setAttribute("aria-pressed",String(t==="dark"))}
applyTheme(document.documentElement.getAttribute("data-theme")||"light");
$("themeBtn").onclick=()=>{const t=document.documentElement.getAttribute("data-theme")==="dark"?"light":"dark";applyTheme(t);try{localStorage.setItem("theme",t)}catch(e){}};
