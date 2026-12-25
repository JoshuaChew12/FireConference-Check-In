
/*** FC EVENT CHECK-IN ***/

const API_URL="https://script.google.com/macros/s/AKfycbyYlxspcevkiuopqBiU6nO0dAFM_xxXEp0PYSFVUFk6gLL6C2VXVsguF-tXEVxA53jstA/exec";
let token=sessionStorage.getItem("FC_TOKEN")||"";
let currentRole="";

const $=id=>document.getElementById(id);

async function api(action,data={}){
  const res=await fetch(API_URL,{
    method:"POST",
    headers:{"Content-Type":"text/plain;charset=utf-8"},
    body:JSON.stringify({action,...data})
  });
  return res.json();
}

function showPage(page){
  if(page==="register"&&currentRole!=="ADMIN")return;
  document.querySelectorAll(".content-page").forEach(p=>p.hidden=true);
  $(page+"Page").hidden=false;
  document.querySelectorAll("#bottomNav button").forEach(b=>{
    b.classList.toggle("active",b.dataset.page===page);
  });
  if(page==="home")loadDashboard();
}

function enterApp(user){
  currentRole=String(user.role||"").toUpperCase();
  $("loginPage").hidden=true;
  $("appPage").hidden=false;
  $("userInfo").textContent=user.name||user.username||"";
  $("registerNav").hidden=currentRole!=="ADMIN";
  showPage("home");
}

async function login(e){
  e.preventDefault();
  const btn=$("loginBtn");
  btn.disabled=true;
  $("loginMessage").textContent="Logging in...";

  try{
    const r=await api("login",{
      username:$("username").value.trim(),
      password:$("password").value
    });
    if(!r.success)throw Error(r.message||"Login failed");

    token=r.data.token;
    sessionStorage.setItem("FC_TOKEN",token);
    enterApp(r.data);
  }catch(err){
    $("loginMessage").textContent=err.message;
  }finally{
    btn.disabled=false;
  }
}

async function verifyLogin(){
  if(!token)return;
  try{
    const r=await api("verifysession",{token});
    if(r.success)enterApp(r);
    else logout();
  }catch(err){
    $("loginMessage").textContent="Connection failed. Please login again.";
  }
}

function logout(){
  token="";
  currentRole="";
  sessionStorage.removeItem("FC_TOKEN");
  $("appPage").hidden=true;
  $("loginPage").hidden=false;
  $("loginForm").reset();
  $("loginMessage").textContent="";
}

async function loadDashboard(){
  try{
    const r=await api("dashboard",{token});
    if(!r.success)throw Error(r.message||"Dashboard failed");
    const d=r.data;
    $("totalMembers").textContent=d.totalMembers??0;
    $("totalCheckedIn").textContent=d.totalCheckedIn??0;
    $("totalNotCheckedIn").textContent=d.totalNotCheckedIn??0;
    $("checkinPercentage").textContent=(d.checkInPercentage??0)+"%";
  }catch(err){
    console.error(err);
  }
}

$("loginForm").addEventListener("submit",login);
$("logoutBtn").addEventListener("click",logout);

$("bottomNav").addEventListener("click",e=>{
  const btn=e.target.closest("button[data-page]");
  if(btn)showPage(btn.dataset.page);
});

document.addEventListener("DOMContentLoaded",verifyLogin);
