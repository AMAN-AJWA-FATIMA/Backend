/* Security tab: role checks against protected endpoints. */
/* ---------- security tab ---------- */
$("refreshTokenBtn").onclick=async()=>{
  if(!refreshToken){setStatus("No active refresh token. Please sign in again.",true);return}
  try{
    await refreshSession();
    showJSON($("apiOutput"),{message:"Refresh successful. Both tokens have been rotated. Token values intentionally hidden."});
    setStatus("Session refreshed successfully.");
  }catch(err){
    clearSession();
    setStatus("Session expired. Please sign in again.",true);
  }
};
async function roleCheck(path){
  try{showJSON($("apiOutput"),{status:200,...(await api(path))})}
  catch(err){showJSON($("apiOutput"),{status:err.status||"Error",detail:err.message})}
}
$("checkAdmin").onclick=()=>roleCheck("/admin/dashboard");
$("checkParent").onclick=()=>roleCheck("/parent/dashboard");
