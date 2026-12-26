
/*** FC EVENT CHECK-IN APP ***/

// 1. CONFIG
const API_URL="https://script.google.com/macros/s/AKfycbyYlxspcevkiuopqBiU6nO0dAFM_xxXEp0PYSFVUFk6gLL6C2VXVsguF-tXEVxA53jstA/exec";
const DRAFT_KEY="FC_REGISTER_DRAFT";
const TOKEN_KEY="FC_TOKEN";

let token=sessionStorage.getItem(TOKEN_KEY)||"";
let currentRole="";
let currentPage="home";
let scanner=null;
let scannerRunning=false;
let checking=false;
let resultTimer=null;
let idleTimer=null;

const $=id=>document.getElementById(id);

// 2. API
async function api(action,data={}){
  const response=await fetch(API_URL,{
    method:"POST",
    headers:{"Content-Type":"text/plain;charset=utf-8"},
    body:JSON.stringify({action,...data})
  });

  return response.json();
}

// 3. LOGIN
$("loginForm").addEventListener("submit",login);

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

    if(!r.success)throw Error(r.message||"LOGIN FAILED");

    token=r.data.token;
    sessionStorage.setItem(TOKEN_KEY,token);

    enterApp(r.data);

  }catch(err){
    $("loginMessage").textContent=err.message;
  }finally{
    btn.disabled=false;
  }
}

// 4. SESSION
async function verifyLogin(){
  if(!token){
    showLogin();
    return;
  }

  try{
    const r=await api("verifysession",{token});

    if(!r.success){
      logout(false);
      return;
    }

    enterApp(r);

  }catch(err){
    logout(false);
  }
}

function enterApp(user){
  currentRole=String(user.role||"").toUpperCase();

  $("loginPage").hidden=true;
  $("appPage").hidden=false;

  $("userInfo").textContent=
    (user.name||user.username||"User")+" ("+currentRole+")";

  $("registerNav").hidden=currentRole!=="ADMIN";

  const savedPage=sessionStorage.getItem("currentPage")||"home";
  showPage(savedPage);
  if(savedPage!=="home")loadDashboard();
  restoreRegisterDraft();
  resetIdleTimer();
}

function showLogin(){
  $("loginPage").hidden=false;
  $("appPage").hidden=true;
}

function logout(callServer=true){
  // Stop timers
  clearTimeout(idleTimer);
  clearTimeout(resultTimer);
  clearTimeout(window.searchTimer);
  clearTimeout(window.copyToastTimer);

  // Stop QR scanner
  if(scannerRunning)stopScanner();

  // Clear session
  sessionStorage.removeItem(TOKEN_KEY);
  token="";
  currentRole="";
  sessionStorage.removeItem("currentPage");

  // Clear login fields
  $("username").value="";
  $("password").value="";
  $("loginMessage").textContent="";

  // Clear search
  if($("searchKeyword"))$("searchKeyword").value="";
  if($("searchInput"))$("searchInput").value="";
  if($("searchResults"))$("searchResults").replaceChildren();

  // Clear search data
  window.searchData=null;
  window.searchTimer=null;

  // Clear register result
  if($("registerResult")){
    $("registerResult").replaceChildren();
    $("registerResult").hidden=true;
  }

  // Clear user information
  $("userInfo").textContent="";

  // Hide overlays and modals
  $("checkinOverlay")?.classList.add("hidden");
  $("qrModal")?.classList.add("hidden");
  $("pdfModal")?.classList.add("hidden");

  if($("pdfFrame"))$("pdfFrame").src="";

  // Reset copy toast
  $("copyToast")?.classList.remove("show");

  // Return to login
  showLogin();
}

$("logoutBtn").addEventListener("click",()=>logout());

// 5. IDLE SESSION
function resetIdleTimer(){
  clearTimeout(idleTimer);

  if(!token)return;

  idleTimer=setTimeout(()=>{
    alert("Session expired. Please login again.");
    logout();
  },600000);
}

["click","keydown","touchstart","mousemove"].forEach(event=>{
  document.addEventListener(event,()=>{
    if(token)resetIdleTimer();
  },{passive:true});
});

// 6. PAGE NAVIGATION
document.querySelectorAll("#bottomNav [data-page]").forEach(btn=>{
  btn.addEventListener("click",()=>{
    showPage(btn.dataset.page);
  });
});

function showPage(page){
  if(page==="register"&&currentRole!=="ADMIN")return;

  if(currentPage==="scan"&&page!=="scan"){
    stopScanner();
  }

  if(currentPage==="search"&&page!=="search"){
    $("searchKeyword").value="";
    $("searchResults").innerHTML="";
    $("searchPrompt").hidden=false;
  }

  currentPage=page;
  sessionStorage.setItem("currentPage",page);

  const pages={
    home:"homePage",
    manual:"manualPage",
    scan:"scanPage",
    search:"searchPage",
    register:"registerPage"
  };

  Object.entries(pages).forEach(([key,id])=>{
    $(id).hidden=key!==page;
  });

  document.querySelectorAll("#bottomNav [data-page]")
    .forEach(btn=>{
      btn.classList.toggle("active",btn.dataset.page===page);
    });

  if(page==="home")loadDashboard();

  if(page==="manual"){
    setTimeout(()=>$("manualMemberId").focus(),100);
  }

  if(page==="scan")startScanner();
}

// 7. DASHBOARD
async function loadDashboard(){
  try{
    const r=await api("dashboard",{token});

    if(!r.success){
      if(r.message==="INVALID SESSION"||
         r.message==="SESSION EXPIRED")logout();
      return;
    }

    const d=r.data||{};

    $("totalMembers").textContent=d.totalMembers??0;
    $("totalCheckedIn").textContent=d.totalCheckedIn??0;
    $("totalNotCheckedIn").textContent=d.totalNotCheckedIn??0;

    $("checkinPercentage").textContent=
      Number(d.checkInPercentage||0).toFixed(2)+"%";

  }catch(err){
    console.error("Dashboard:",err);
  }
}

// 8. SHARED CHECK-IN RESULT
function showChecking(){
  clearTimeout(resultTimer);

  checking=true;

  const box=document.querySelector(".checkin-result-box");

  box.className="checkin-result-box";
  $("checkinOverlay").hidden=false;

  $("checkinIcon").textContent="⏳";
  $("checkinTitle").textContent="Checking...";
  $("checkinMessage").textContent="Checking participant...";
  $("checkinDetails").hidden=true;
}

function showCheckinResult(r){
  checking=false;

  const box=document.querySelector(".checkin-result-box");
  const duplicate=!r.success&&
    String(r.message||"").toUpperCase().includes("ALREADY CHECKED-IN");

  box.className="checkin-result-box "+
    (r.success?"success":duplicate?"duplicate":"error");

  $("checkinIcon").textContent=
    r.success?"✓":duplicate?"!":"✕";

  $("checkinTitle").textContent=
    r.success?"Check-in Successful":
    duplicate?"Already Checked In":
    "Check-in Failed";

  $("checkinMessage").textContent=
    r.success?"Participant checked in successfully.":
    duplicate?"This participant has already checked in.":
    r.message||"Please try again.";

  const hasDetails=!!r.memberId;

  $("checkinDetails").hidden=!hasDetails;

  if(hasDetails){
    $("resultMemberID").textContent=r.memberId||"-";
    $("resultChineseName").textContent=r.chineseName||"-";
    $("resultEnglishName").textContent=r.englishName||"-";
    $("resultChurch").textContent=r.church||"-";
    $("resultType").textContent=r.type||"-";
    $("resultTime").textContent=formatTime(r.checkInTime);
  }

  if(r.success)loadDashboard();

  clearTimeout(resultTimer);
  resultTimer=setTimeout(closeCheckinResult,8000);
}

function formatTime(value){
  if(!value)return "-";

  const date=new Date(value);

  return Number.isNaN(date.getTime())
    ?String(value)
    :date.toLocaleString();
}

function closeCheckinResult(){
  if(checking)return;

  clearTimeout(resultTimer);
  $("checkinOverlay").hidden=true;

  if(currentPage==="manual"){
    $("manualMemberId").value="";
    setTimeout(()=>$("manualMemberId").focus(),100);
  }

  if(currentPage==="scan"){
    startScanner();
  }
}

// 9. CHECK-IN REQUEST
async function performCheckin(memberId,method){
  if(checking)return;

  const id=String(memberId||"").trim().toUpperCase();

  if(!id){
    if(method==="MANUAL")$("manualMemberId").focus();
    return;
  }

  showChecking();

  if(method==="QR")await stopScanner();

  try{
    const action=method==="QR"?"qrcheckin":"manualcheckin";

    const r=await api(action,{
      memberId:id,
      token
    });

    showCheckinResult(r);

  }catch(err){
    showCheckinResult({
      success:false,
      message:"NETWORK ERROR. PLEASE TRY AGAIN."
    });
  }
}

// 10. MANUAL CHECK-IN
$("manualMemberId").addEventListener("input",e=>{
  e.target.value=e.target.value.toUpperCase();
});

$("manualMemberId").addEventListener("keydown",e=>{
  if(e.key==="Enter"){
    e.preventDefault();
    performCheckin(e.target.value,"MANUAL");
  }
});

$("manualCheckinBtn").addEventListener("click",()=>{
  performCheckin($("manualMemberId").value,"MANUAL");
});

// 11. QR SCANNER
async function startScanner(){
  if(currentPage!=="scan"||scannerRunning||checking)return;

  if(typeof Html5Qrcode==="undefined"){
    $("qrReader").textContent="QR scanner library unavailable.";
    return;
  }

  try{
    if(!scanner)scanner=new Html5Qrcode("qrReader");

    await scanner.start(
      {facingMode:"environment"},
      {fps:10,qrbox:250},
      decodedText=>{
        if(checking)return;

        performCheckin(decodedText,"QR");
      },
      ()=>{}
    );

    scannerRunning=true;

  }catch(err){
    $("qrReader").textContent=
      "Unable to start camera. Please allow camera permission.";
    console.error("Scanner:",err);
  }
}

async function stopScanner(){
  if(!scanner||!scannerRunning)return;

  try{
    await scanner.stop();
    scannerRunning=false;
  }catch(err){
    console.error("Stop scanner:",err);
  }
}

$("startScanBtn").addEventListener("click",()=>{
  startScanner();
});

// 12. SEARCH MEMBER
$("searchBtn").addEventListener("click",searchMembers);

$("searchKeyword").addEventListener("keydown",e=>{
  if(e.key==="Enter")searchMembers();
});

async function searchMembers(){
  const keyword=$("searchKeyword").value.trim();
  const result=$("searchResults");

  if(!keyword){
    $("searchPrompt").hidden=false;
    result.innerHTML="";
    return;
  }

  $("searchPrompt").hidden=true;
  result.textContent="Searching...";

  try{
    const r=await api("searchparticipant",{
      keyword,
      token
    });

    if(currentPage!=="search"||
       $("searchKeyword").value.trim()!==keyword)return;

    if(!r.success)throw Error(r.message||"SEARCH FAILED");

    renderSearchResults(r.data||[]);

  }catch(err){
    if(currentPage==="search"&&
       $("searchKeyword").value.trim()===keyword){
      result.textContent=err.message;
    }
  }
}

function renderSearchResults(data){
  const container=$("searchResults");
  container.replaceChildren();

  if(!data.length){
    container.innerHTML=`
      <div class="result-empty">
        <div class="empty-icon">🔍</div>
        <h3>No Members Found</h3>
        <p>Please try another keyword.</p>
      </div>`;
    return;
  }

  data.forEach(member=>{
    const id=String(member.memberId||"");

    const card=document.createElement("div");
    card.className="member-card";

    const header=document.createElement("div");
    header.className="member-card-header";
    header.innerHTML=`
      <h3></h3>
      <p></p>`;
    header.children[0].textContent=member.chineseName||"-";
    header.children[1].textContent=member.englishName||"-";

    const info=document.createElement("div");
    info.className="member-info";

    [
      ["Church",member.church],
      ["Type",member.type],
      ["Email",member.email],
      ["Phone",member.phone]
    ].forEach(([label,value])=>{
      const row=document.createElement("div");
      row.className="member-info-row";

      const span=document.createElement("span");
      span.textContent=label;

      const strong=document.createElement("strong");
      strong.textContent=value||"-";

      row.append(span,strong);
      info.appendChild(row);
    });

    const idBox=document.createElement("div");
    idBox.className="member-id-box";

    const idText=document.createElement("strong");
    idText.textContent=id||"-";

    const copy=document.createElement("button");
    copy.type="button";
    copy.className="copy-member-id";
    copy.textContent="📋";
    copy.onclick=()=>copyMemberID(id);

    idBox.append(idText,copy);

    const qrBox=document.createElement("div");
    qrBox.className="member-qr-section";

    if(member.qrCode){
      const img=document.createElement("img");
      img.src=member.qrCode;
      img.alt="Member QR Code";
      qrBox.appendChild(img);
    }

    const caption=document.createElement("span");
    caption.textContent="MEMBER QR CODE";

    qrBox.appendChild(caption);

    const actions=document.createElement("div");
    actions.className="member-actions";

    if(member.whatsappLink){
      const wa=document.createElement("a");
      wa.className="member-wa-button";
      wa.href=member.whatsappLink;
      wa.target="_blank";
      wa.rel="noopener";
      wa.textContent="💬 Open WhatsApp";

      actions.appendChild(wa);
    }

    card.append(header,info,idBox,qrBox,actions);
    container.appendChild(card);
  });
}

// 13. REGISTER FORM DRAFT
const registerForm=$("registerForm");

registerForm.addEventListener("input",saveRegisterDraft);
registerForm.addEventListener("change",saveRegisterDraft);

function saveRegisterDraft(){
  const draft={};

  registerForm.querySelectorAll("input,select,textarea")
    .forEach(field=>{
      if(field.id)draft[field.id]=field.value;
    });

  localStorage.setItem(DRAFT_KEY,JSON.stringify(draft));
}

function restoreRegisterDraft(){
  try{
    const draft=JSON.parse(localStorage.getItem(DRAFT_KEY)||"{}");

    Object.entries(draft).forEach(([id,value])=>{
      const field=$(id);
      if(field)field.value=value;
    });
  }catch(err){
    localStorage.removeItem(DRAFT_KEY);
  }
}

function clearRegisterDraft(){
  localStorage.removeItem(DRAFT_KEY);
  registerForm.reset();
}

// 14. REGISTER MEMBER
registerForm.addEventListener("submit",registerMember);

async function registerMember(e){
  e.preventDefault();

  if(currentRole!=="ADMIN")return;

  const btn=$("registerBtn");
  btn.disabled=true;

  $("registerResult").hidden=false;
  $("registerResult").textContent="Registering...";

  const member={
    chineseName:$("regChineseName").value.trim(),
    englishName:$("regEnglishName").value.trim(),
    email:$("regEmail").value.trim(),
    phone:$("regPhone").value.trim(),
    church:$("regChurch").value.trim(),
    type:$("regType").value
  };

  try{
    const r=await api("register",{member,token});

    if(!r.success)throw Error(r.message||"REGISTRATION FAILED");

    clearRegisterDraft();
    showRegistrationSuccess(r);

    loadDashboard();

  }catch(err){
    $("registerResult").hidden=false;
    $("registerResult").textContent=err.message;
  }finally{
    btn.disabled=false;
  }
}

function showRegistrationSuccess(r){
  const box=$("registerResult");
  box.hidden=false;
  box.replaceChildren();

  const card=document.createElement("div");
  card.className="member-card";

  const success=document.createElement("div");
  success.className="result-success";
  success.textContent="✓ Registration Successful";

  const header=document.createElement("div");
  header.className="member-card-header";

  const h3=document.createElement("h3");
  h3.textContent=r.chineseName||"-";

  const en=document.createElement("p");
  en.textContent=r.englishName||"-";

  header.append(h3,en);

  const info=document.createElement("div");
  info.className="member-info";

  [
    ["Church",r.church],
    ["Type",r.type],
    ["Email",r.email],
    ["Phone",r.phone]
  ].forEach(([label,value])=>{
    const row=document.createElement("div");
    row.className="member-info-row";

    const span=document.createElement("span");
    span.textContent=label;

    const strong=document.createElement("strong");
    strong.textContent=value||"-";

    row.append(span,strong);
    info.appendChild(row);
  });
  
  const idBox=document.createElement("div");
  idBox.className="member-id-box";

  const id=document.createElement("strong");
  id.textContent=r.memberId||"-";

  const copy=document.createElement("button");
  copy.type="button";
  copy.className="copy-member-id";
  copy.textContent="📋";
  copy.onclick=()=>copyMemberID(r.memberId);

  idBox.append(id,copy);

  const qrBox=document.createElement("div");
  qrBox.className="member-qr-section";

  if(r.qrCode){
    const img=document.createElement("img");
    img.src=r.qrCode;
    img.alt="Member QR Code";
    qrBox.appendChild(img);
  }

  const caption=document.createElement("span");
  caption.textContent="MEMBER QR CODE";

  qrBox.appendChild(caption);

  const actions=document.createElement("div");
  actions.className="member-actions";

  if(r.whatsappLink){
    const wa=document.createElement("a");
    wa.className="member-wa-button";
    wa.href=r.whatsappLink;
    wa.target="_blank";
    wa.rel="noopener";
    wa.textContent="💬 Open WhatsApp";

    actions.appendChild(wa);
  }

  card.append(success,header,info,idBox,qrBox,actions);
  box.appendChild(card);
}

async function copyMemberID(id){
  if(!id)return;

  try{
    await navigator.clipboard.writeText(String(id));
    showCopyToast();
  }catch(err){
    const input=document.createElement("textarea");
    input.value=String(id);
    input.style.position="fixed";
    input.style.opacity="0";
    document.body.appendChild(input);
    input.select();

    const copied=document.execCommand("copy");
    input.remove();

    if(copied)showCopyToast();
  }
}

function showCopyToast(){
  let toast=document.getElementById("copyToast");

  if(!toast){
    toast=document.createElement("div");
    toast.id="copyToast";
    toast.textContent="✓ Copied";
    document.body.appendChild(toast);
  }

  toast.classList.add("show");

  clearTimeout(window.copyToastTimer);
  window.copyToastTimer=setTimeout(()=>{
    toast.classList.remove("show");
  },1500);
}

document.addEventListener("click",e=>{
  const img=e.target.closest(".member-qr-section img");
  const enlarged=document.querySelector(".member-qr-section img.enlarged");

  if(img){
    if(enlarged&&enlarged!==img)
      enlarged.classList.remove("enlarged");

    img.classList.toggle("enlarged");
    return;
  }

  if(enlarged){
    enlarged.classList.remove("enlarged");
  }
});

// 15. START APP
function prepareStartupView(){
  if(!token){
    showLogin();
    return;
  }

  // Immediately restore the app instead of showing Login
  $("loginPage").hidden=true;
  $("appPage").hidden=false;

  const savedPage=sessionStorage.getItem("currentPage")||"home";

  const pages={
    home:"homePage",
    manual:"manualPage",
    scan:"scanPage",
    search:"searchPage",
    register:"registerPage"
  };

  currentPage=savedPage;

  Object.entries(pages).forEach(([key,id])=>{
    $(id).hidden=key!==savedPage;
  });

  document.querySelectorAll("#bottomNav [data-page]")
    .forEach(btn=>{
      btn.classList.toggle("active",btn.dataset.page===savedPage);
    });
}

prepareStartupView();
verifyLogin();
