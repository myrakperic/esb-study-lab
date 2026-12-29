/* Supabase owns authentication and access control. No passwords or grades are stored in GitHub. */
const Classroom = (() => {
  let db=null,user=null,profile=null,classes=[],classId=null,poll=null,authRole='student',lastDashboard=null,recovering=false;
  const root=()=>document.querySelector('#app'),esc=escapeHtml;
  const configured=Boolean(window.ESB_CLOUD?.url && window.ESB_CLOUD?.publishableKey);
  const stamp=v=>v?new Date(v).toLocaleString():'—';
  const notice=(message,error=false)=>{let el=document.querySelector('#cloud-message');if(el){el.textContent=message;el.className=error?'cloud-message error':'cloud-message';}};
  async function rpc(name,args={}) {const {data,error}=await db.rpc(name,args);if(error)throw Error(error.message);return data;}
  function stop(){clearInterval(poll);poll=null;}
  function hookNavigation(){stop();}
  function accountBar(){
    document.querySelector('#account-controls').innerHTML=user?`<button class="button small secondary" id="my-classroom">${profile?.role==='teacher'?'Teacher dashboard':'My classroom'}</button><button class="text-button" id="sign-out">Sign out</button>`:`<button class="button small secondary" id="student-login">Student login</button><button class="button small secondary" id="teacher-login">Teacher login</button>`;
    document.querySelector('#student-login')?.addEventListener('click',()=>login('student'));
    document.querySelector('#teacher-login')?.addEventListener('click',()=>login('teacher'));
    document.querySelector('#my-classroom')?.addEventListener('click',()=>open());
    document.querySelector('#sign-out')?.addEventListener('click',async()=>{
      if(activeTest?.cloudId&&!confirm('Sign out? Saved answers remain available when you sign back in.'))return;
      stop();clearInterval(timerId);activeTest=null;await db.auth.signOut({scope:'local'});user=profile=null;classId=null;classes=[];saved={results:{},mastered:[]};accountBar();go('home');
    });
  }
  function shell(title,body){stop();clearInterval(timerId);location.hash='classroom';root().innerHTML=`<section class="page-head"><p class="eyebrow">SMA ESB V.2 classroom</p><h1>${esc(title)}</h1></section><section class="classroom-panel">${body}<p id="cloud-message" role="status" aria-live="polite"></p></section>`;root().focus();}
  function login(role='student'){
    authRole=role;
    shell(role==='teacher'?'Teacher login':'Student login',`
      <p>${role==='teacher'?'Use your approved teacher account to see only your classes.':'Sign in with your school email. Your teacher sees results for the class you join.'}</p>
      ${!configured?'<div class="cloud-message error">Classroom accounts are not activated yet. The shared database must be connected by the site owner. Independent practice and short quizzes are available now.</div>':''}
      <form id="login-form" class="account-form"><label>Email<input type="email" name="email" autocomplete="username" required maxlength="254"></label><label>Password<input type="password" name="password" autocomplete="current-password" required minlength="6" maxlength="128"></label><button class="button primary" ${!configured?'disabled':''}>Sign in</button></form>
      <div class="form-actions"><button class="text-button" id="forgot-password" ${!configured?'disabled':''}>Forgot password?</button>${role==='student'?`<button class="text-button" id="create-account" ${!configured?'disabled':''}>Create student account</button>`:''}<button class="text-button" id="independent-practice">Independent practice</button></div>`);
    document.querySelector('#independent-practice').onclick=()=>go('home');
    document.querySelector('#create-account')?.addEventListener('click',signup);
    document.querySelector('#forgot-password').onclick=resetRequest;
    document.querySelector('#login-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget;const b=form.querySelector('button');b.disabled=true;try{
      const f=new FormData(form);const {data,error}=await db.auth.signInWithPassword({email:f.get('email').trim(),password:f.get('password')});if(error)throw error;
      user=data.user;await loadAccount();if(authRole==='teacher'&&profile.role!=='teacher'){notice('This account has student access. Ask the site owner to approve your teacher email.',true);return;}await open();
    }catch(err){notice(err.message,true);}finally{b.disabled=false;}};
  }
  function signup(){
    shell('Create student account',`<p>Use your school email and a password of at least six characters. Numbers-only passwords are accepted; symbols and capital letters are not required. Confirm the email before signing in. Class membership needs teacher approval.</p><form id="signup-form" class="account-form"><label>School email<input name="email" type="email" required autocomplete="username"></label><label>Password (at least 6 characters)<input name="password" type="password" minlength="6" maxlength="128" required autocomplete="new-password"></label><button class="button primary">Create account</button></form><button id="back-login" class="text-button">Back to sign in</button>`);
    document.querySelector('#back-login').onclick=()=>login();
    document.querySelector('#signup-form').onsubmit=async e=>{e.preventDefault();const b=e.currentTarget.querySelector('button');b.disabled=true;try{const f=new FormData(e.currentTarget);const {error}=await db.auth.signUp({email:f.get('email').trim(),password:f.get('password'),options:{emailRedirectTo:location.origin+location.pathname}});if(error)throw error;notice('Check your school email for the confirmation link, then sign in.');e.target.reset();}catch(err){notice(err.message,true);}finally{b.disabled=false;}};
  }
  async function resetRequest(){
    const email=document.querySelector('[name=email]')?.value.trim();if(!email)return notice('Enter your email first.',true);
    const {error}=await db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});notice(error?error.message:'If the address has an account, a password reset email is on its way.',Boolean(error));
  }
  function resetPassword(){
    shell('Choose a new password',`<form id="reset-form" class="account-form"><label>New password<input name="password" type="password" minlength="6" maxlength="128" autocomplete="new-password" required></label><button class="button primary">Update password</button></form>`);
    document.querySelector('#reset-form').onsubmit=async e=>{e.preventDefault();const {error}=await db.auth.updateUser({password:new FormData(e.target).get('password')});if(error)return notice(error.message,true);await db.auth.signOut({scope:'local'});user=profile=null;accountBar();login();notice('Password updated. Sign in with your new password.');};
  }
  async function loadAccount(){
    profile=await rpc('esb_profile');classes=await rpc('esb_classes_for_me');
    if(!classes.some(c=>c.id===classId))classId=classes.find(c=>c.membership==='teacher'||c.membership==='approved')?.id||classes[0]?.id||null;
    let mastered=[];try{mastered=JSON.parse(sessionStorage.getItem('esb-flash-'+user.id)||'[]');}catch{}saved={results:{},mastered};
    const attempts=await rpc('esb_my_attempts');for(const a of attempts.filter(a=>a.status==='submitted')){let r=saved.results[a.test_id]||{best:0,latest:a.stats.score,attempts:0};r.best=Math.max(r.best,a.stats.score);r.attempts++;saved.results[a.test_id]=r;}
    accountBar();
  }
  function classSelect(){return `<label>Class<select id="class-select">${classes.map(c=>`<option value="${esc(c.id)}" ${c.id===classId?'selected':''}>${esc(c.name)}${c.membership==='pending'?' (waiting for approval)':c.membership==='denied'?' (access inactive)':''}</option>`).join('')}</select></label>`;}
  async function open(){
    try{if(!user)return login();await loadAccount();if(profile.role==='teacher')await teacher();else await student();}catch(err){shell('Classroom unavailable','<p>Try again when your connection returns.</p><button id="reload-classroom" class="button primary">Retry</button>');notice(err.message,true);document.querySelector('#reload-classroom').onclick=open;}
  }
  async function student(){
    const attempts=await rpc('esb_my_attempts');const visible=attempts.filter(a=>a.class_id===classId);
    shell('My classroom',`<p>Signed in as <strong>${esc(profile.display_name)}</strong>. Answers save to your selected class. A saved attempt can be resumed on another device.</p>
      <div class="classroom-columns"><section><h2>Your profile</h2><form id="profile-form" class="account-form"><label>Student name<input name="name" required maxlength="80" value="${esc(profile.display_name==='Student'?'':profile.display_name)}"></label><label>Student ID (if your teacher requests it)<input name="number" maxlength="40" value="${esc(profile.student_number)}"></label><button class="button secondary">Save profile</button></form></section><section><h2>Join your class</h2><form id="join-form" class="account-form"><label>Class join code<input name="code" required maxlength="20" autocomplete="off"></label><button class="button secondary">Request to join</button></form><p>Your teacher approves requests before tracked quizzes can begin.</p></section></div>
      <div class="classroom-toolbar">${classSelect()}<button class="button secondary" id="refresh-classroom">Refresh</button><button class="button primary" id="short-quizzes">Short quizzes</button><button class="button secondary" id="all-assessments">All tests and exams</button></div>
      <h2>Your attempts</h2>${attemptTable(visible,false)}<p>Scores are classroom practice results. Abandoned attempts are excluded from averages.</p>`);
    document.querySelector('#profile-form').onsubmit=async e=>{e.preventDefault();try{const f=new FormData(e.target);profile=await rpc('esb_profile',{p_name:f.get('name'),p_student_number:f.get('number')});notice('Profile saved.');}catch(err){notice(err.message,true);}};
    document.querySelector('#join-form').onsubmit=async e=>{e.preventDefault();try{const data=await rpc('esb_join_class',{p_code:new FormData(e.target).get('code')});if(data.error)throw Error(data.error);await open();notice('Join request recorded. Your teacher must approve it.');}catch(err){notice(err.message,true);}};
    document.querySelector('#class-select').onchange=async e=>{classId=e.target.value;await student();};
    document.querySelector('#refresh-classroom').onclick=open;document.querySelector('#short-quizzes').onclick=()=>go('short');document.querySelector('#all-assessments').onclick=()=>go('tests');
    root().querySelectorAll('[data-resume]').forEach(b=>b.onclick=()=>resume(b.dataset.resume));
    root().querySelectorAll('[data-end]').forEach(b=>b.onclick=async()=>{if(confirm('End this attempt without a score? Saved answers remain visible to your teacher.')){await rpc('esb_close_attempt',{p_attempt:b.dataset.end,p_abandon:true});await student();}});
    root().querySelectorAll('[data-review-own]').forEach(b=>b.onclick=()=>resume(b.dataset.reviewOwn));
  }
  function attemptTable(attempts,teacherMode,roster=[]){
    const names=new Map(roster.map(p=>[p.id,p]));
    return attempts.length?`<div class="table-scroll"><table class="progress-table"><thead><tr>${teacherMode?'<th>Student / ID</th>':''}<th>Assessment</th><th>Status</th><th>Progress</th><th>Score</th><th>Last saved</th><th>Action</th></tr></thead><tbody>${attempts.map(a=>`<tr>${teacherMode?`<td>${esc(names.get(a.student_id)?.name||'Student')}<small>${esc(names.get(a.student_id)?.student_number||'')}</small></td>`:''}<td>${esc(a.title)}</td><td>${esc(a.status.replace('_',' '))}</td><td>${a.stats.answered}${a.stats.total?' / '+a.stats.total:''}</td><td>${a.status==='submitted'||(teacherMode&&a.status==='expired')?a.stats.score+'%':'—'}</td><td>${esc(stamp(a.updated_at))}</td><td>${teacherMode?`<button class="text-button" data-detail="${esc(a.id)}">Details</button>`:a.status==='in_progress'?`<button class="text-button" data-resume="${esc(a.id)}">Resume</button><button class="text-button" data-end="${esc(a.id)}">End attempt</button>`:a.status==='submitted'?`<button class="text-button" data-review-own="${esc(a.id)}">Review</button>`:'—'}</td></tr>`).join('')}</tbody></table></div>`:'<p>No attempts yet. Start with a five-question quiz.</p>';
  }
  async function teacher(){
    shell('Teacher dashboard',`<p>Track only students in classes you own. Results refresh every 10 seconds while this page is open. Progress means answers saved; an open browser is not proof of student activity.</p><div class="classroom-toolbar">${classSelect()}<button class="button secondary" id="refresh-dashboard">Refresh now</button><button class="button secondary" id="export-csv">Export results CSV</button></div><form id="create-class" class="inline-form"><label>New class name<input name="name" required maxlength="80" placeholder="ESB — Period 2"></label><button class="button primary">Create class</button></form><p id="class-code"></p><div id="teacher-data"></div>`);
    document.querySelector('#create-class').onsubmit=async e=>{e.preventDefault();try{const c=await rpc('esb_create_class',{p_name:new FormData(e.target).get('name')});classId=c.id;await open();}catch(err){notice(err.message,true);}};
    document.querySelector('#class-select').onchange=async e=>{classId=e.target.value;await refreshTeacher();};
    document.querySelector('#refresh-dashboard').onclick=()=>refreshTeacher();document.querySelector('#export-csv').onclick=exportCSV;
    await refreshTeacher();poll=setInterval(()=>{if(!document.hidden&&document.querySelector('#teacher-data'))refreshTeacher();},10000);
  }
  async function refreshTeacher(){
    if(!classId){document.querySelector('#teacher-data').innerHTML='<p>Create a class to get its join code.</p>';return;}
    const target=classId;
    try{const data=await rpc('esb_teacher_dashboard',{p_class:target});if(target!==classId||!document.querySelector('#teacher-data'))return;
      lastDashboard=data;const c=classes.find(x=>x.id===classId);document.querySelector('#class-code').textContent=`Class join code: ${c?.join_code||''} — students request access; you approve below.`;
      const completed=data.attempts.filter(a=>['submitted','expired'].includes(a.status));const live=data.attempts.filter(a=>a.status==='in_progress');const approved=data.roster.filter(p=>p.membership==='approved');
      const means=completed.length?Math.round(completed.reduce((s,a)=>s+a.stats.score,0)/completed.length):null;
      const domains=DOMAINS.map(d=>{const totals=completed.flatMap(a=>a.stats.domains).filter(x=>x.domain===d.id).reduce((s,x)=>({total:s.total+x.total,correct:s.correct+x.correct}),{total:0,correct:0});return `<article><h3>${esc(d.name)}</h3><strong>${totals.total?Math.round(100*totals.correct/totals.total)+'%':'Not tested'}</strong><p>${totals.correct} / ${totals.total} scored responses across completed attempts</p></article>`;}).join('');
      document.querySelector('#teacher-data').innerHTML=`<div class="teacher-metrics"><article><strong>${approved.length}</strong><span>Approved students</span></article><article><strong>${live.length}</strong><span>Open attempts</span></article><article><strong>${completed.length}</strong><span>Completed / timed out</span></article><article><strong>${means===null?'—':means+'%'}</strong><span>Attempt average, including retakes</span></article></div><h2>Class topic performance</h2><div class="classroom-domains">${domains}</div><h2>Roster and join requests</h2><div class="table-scroll"><table class="progress-table"><thead><tr><th>Name</th><th>Student ID</th><th>Membership</th><th>Action</th></tr></thead><tbody>${data.roster.map(p=>`<tr><td>${esc(p.name)}</td><td>${esc(p.student_number)}</td><td>${esc(p.membership)}</td><td>${p.membership!=='approved'?`<button class="text-button" data-approve="${esc(p.id)}">Approve</button>`:''}${p.membership!=='denied'?`<button class="text-button" data-deny="${esc(p.id)}">${p.membership==='pending'?'Deny':'Suspend access'}</button>`:''}</td></tr>`).join('')||'<tr><td colspan="4">No join requests yet.</td></tr>'}</tbody></table></div><h2>Quiz and exam attempts</h2><label>Filter by student or assessment<input id="attempt-filter" type="search" placeholder="Type a name, student ID, or quiz"></label><div id="attempt-list">${attemptTable(data.attempts,true,data.roster)}</div><p class="muted">Updated ${esc(stamp(data.updated_at))}. Showing up to ${data.limit} recent attempts for this class.</p>`;
      for(const [attr,status] of [['approve','approved'],['deny','denied']])root().querySelectorAll(`[data-${attr}]`).forEach(b=>b.onclick=async()=>{try{await rpc('esb_enrollment',{p_class:classId,p_student:b.dataset[attr],p_status:status});await refreshTeacher();}catch(err){notice(err.message,true);}});
      const attach=()=>root().querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>teacherDetail(b.dataset.detail));attach();
      document.querySelector('#attempt-filter').oninput=e=>{const v=e.target.value.toLowerCase();document.querySelector('#attempt-list').innerHTML=attemptTable(data.attempts.filter(a=>{const p=data.roster.find(p=>p.id===a.student_id);return `${p?.name} ${p?.student_number} ${a.title}`.toLowerCase().includes(v);}),true,data.roster);attach();};
      notice('Connected. Student answers are saved to the shared classroom.');
    }catch(err){notice('Could not refresh. Showing the last loaded results. '+err.message,true);}
  }
  async function teacherDetail(id){
    try{const a=await rpc('esb_teacher_attempt',{p_attempt:id});shell('Attempt details',`<button id="teacher-back" class="button secondary">Back to dashboard</button><h2>${esc(a.title)}</h2><p>${esc(a.status)} · ${a.stats.answered} / ${a.stats.total} answered</p><div class="review-list">${a.items.map((q,i)=>`<article class="review-item"><h3>${i+1}. ${esc(q.prompt)}</h3><p><strong>Student response:</strong> ${esc(a.answers[i]?.choice||'Not answered')}</p><p><strong>${q.unscored?'Teacher review rubric':'Correct answer'}:</strong> ${esc(q.unscored?q.explanation:q.answer)}</p>${q.unscored?'<span class="pill">Not auto-scored</span>':''}</article>`).join('')}</div>`);document.querySelector('#teacher-back').onclick=open;}catch(err){notice(err.message,true);}
  }
  function exportCSV(){
    if(!lastDashboard)return;const {attempts,roster}=lastDashboard;
    const cell=v=>'"'+String(v??'').replace(/^(\s*[=+@\-]|[\t\r])/s,"'$1").replace(/"/g,'""')+'"';
    const rows=[['Student name','Student ID','Assessment','Status','Answered','Total','Score percent','Started','Last saved']];
    for(const a of attempts){const p=roster.find(x=>x.id===a.student_id);rows.push([p?.name,p?.student_number,a.title,a.status,a.stats.answered,a.stats.total,['submitted','expired'].includes(a.status)?a.stats.score:'',a.started_at,a.updated_at]);}
    const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='ESB-Class-Progress.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function start(testId){
    if(!user)return null;if(profile.role==='teacher')throw Error('Use a separate student account to record a student attempt. Teacher practice stays in independent practice after sign-out.');
    if(!classId||classes.find(c=>c.id===classId)?.membership!=='approved')throw Error('Open My classroom and join a teacher-approved class first.');
    return rpc('esb_start_attempt',{p_class:classId,p_test:testId});
  }
  async function resume(id){try{const a=await rpc('esb_get_attempt',{p_attempt:id});await applyCloudAttempt(a);}catch(err){notice(err.message,true);}}
  async function answer(index,value){return rpc('esb_save_answer',{p_attempt:activeTest.cloudId,p_index:index,p_answer:value});}
  async function finish(){return rpc('esb_close_attempt',{p_attempt:activeTest.cloudId,p_abandon:false});}
  function isSignedIn(){return Boolean(user);}
  function localKey(){return user?null:STORAGE_KEY;}
  function savePreferences(mastered){if(user)sessionStorage.setItem('esb-flash-'+user.id,JSON.stringify(mastered));}
  async function init(){
    accountBar();if(!configured){if(location.hash==='#classroom')login();return;}
    try{
      if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(window.ESB_CLOUD.url))throw Error('Invalid classroom database URL.');
      await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.121.0/dist/umd/supabase.js';s.onload=resolve;s.onerror=()=>reject(Error('The sign-in service could not load.'));document.head.appendChild(s);});
      db=window.supabase.createClient(window.ESB_CLOUD.url,window.ESB_CLOUD.publishableKey,{auth:{storage:sessionStorage,persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
      db.auth.onAuthStateChange((event)=>{if(event==='PASSWORD_RECOVERY'){recovering=true;setTimeout(resetPassword,0);}});
      const {data,error}=await db.auth.getUser();if(error&&error.name!=='AuthSessionMissingError')console.warn('Sign in again to reconnect your classroom.');
      user=data?.user||null;if(user){await loadAccount();if(!recovering){if(location.hash==='#classroom')await open();else if(!activeTest)go(['short','tests','flashcards','lessons'].includes(location.hash.slice(1))?location.hash.slice(1):'home');}}
    }catch(err){shell('Classroom connection needs attention','<p>Independent practice is available from the navigation above.</p>');notice(err.message,true);}
  }
  return {init,open,login,start,answer,finish,isSignedIn,localKey,hookNavigation,savePreferences};
})();
window.ESB_CLASSROOM=Classroom;
Classroom.init();
