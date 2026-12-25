const page = document.body.dataset.page || 'overview';
const pageInfo = {
  overview: ['Overview', 'Your identity and account health at a glance.'],
  apps: ['Connected apps', 'Review the products linked to your Auereo ID.'],
  activity: ['Activity', 'A chronological record of account events.'],
  security: ['Security', 'Strengthen your identity and credentials.'],
  sessions: ['Sessions', 'Control where your Auereo ID is signed in.'],
  profile: ['Profile', 'Manage the personal information on your Auereo ID.'],
  preferences: ['Preferences', 'Choose notifications, updates, and session defaults.'],
  privacy: ['Privacy & data', 'Understand and export the data Auereo keeps.']
};
const nav = [
  ['overview','account','space_dashboard','Overview'],['apps','apps','apps','Connected apps'],['activity','activity','history','Activity'],
  ['security','security','shield_lock','Security'],['sessions','sessions','devices','Sessions'],['profile','profile','person','Profile'],['preferences','preferences','tune','Preferences'],['privacy','privacy','privacy_tip','Privacy & data']
];
const ms = name => `<span class="material-symbols-rounded">${name}</span>`;
const setUserAvatars = user => document.querySelectorAll('[data-avatar]').forEach(node => {
  node.replaceChildren();
  if (user.avatarImage) {
    const image = document.createElement('img');
    image.src = user.avatarImage;
    image.alt = '';
    image.className = 'avatar-image';
    node.append(image);
  } else node.textContent = user.avatar;
});
window.addEventListener('auereo:avatar-updated', event => setUserAvatars(event.detail.user));
const csrf = () => document.cookie.split('; ').find(x => /^(?:__Host-)?auereo_csrf=/.test(x))?.split('=')[1] || '';
async function request(url, options = {}) {
  const method = options.method || 'GET';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'X-CSRF-Token': decodeURIComponent(csrf()) } : {}), ...(options.headers || {}) } });
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = { error: 'Auereo returned an unexpected response. Please try again.' }; }
    if (res.status === 401) { location.href = '/?signin=1'; throw data; }
    if (!res.ok) throw data;
    return data;
  } catch (error) {
    if (error?.error) throw error;
    if (error?.name === 'AbortError') throw { error: 'The request timed out. Check your connection and try again.' };
    throw { error: 'Auereo is temporarily unreachable. Check your connection and try again.' };
  } finally { clearTimeout(timeout); }
}
function shell() {
  const [title, subtitle] = pageInfo[page];
  document.querySelector('#app').innerHTML = `
    <a class="skip-link" href="#page-content">Skip to account content</a>
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="/"><span class="brand-mark"></span>Auereo</a>
        <div class="sidebar-section">WORKSPACE</div><nav aria-label="Workspace">
          ${nav.slice(0,3).map(n => navLink(n)).join('')}
        </nav><div class="sidebar-section">ACCOUNT</div><nav aria-label="Account">
          ${nav.slice(3).map(n => navLink(n)).join('')}
        </nav>
        <div class="user-menu"><span class="user-avatar" data-avatar>A</span><div><b data-name>Loading…</b><small data-email></small></div><button id="signout" class="signout" aria-label="Sign out" title="Sign out">${ms('logout')}</button></div>
      </aside>
      <main class="workspace">
        <div class="workspace-top">
          <a class="mobile-app-brand brand" href="/account"><span class="brand-mark"></span>Auereo</a>
          <div class="workspace-tools">
            <button id="mobile-search" class="mobile-search-button" aria-label="Search Auereo">${ms('search')}</button>
            <div class="search-wrap">${ms('search')}<input id="global-search" class="search" autocomplete="off" aria-label="Search Auereo" placeholder="Search Auereo"><kbd>⌘ K</kbd></div>
            <div class="top-actions"><a class="icon-button" href="/developers" aria-label="Open developer portal" title="Developer portal">${ms('code')}</a><button id="notifications-button" class="icon-button notification-button" aria-label="Open notifications" aria-expanded="false" title="Notifications">${ms('notifications')}<i></i></button><a class="top-avatar user-avatar" href="/profile" aria-label="Open profile" data-avatar>A</a></div>
          </div>
        </div>
        <header class="page-header"><div><div class="page-kicker">${page.toUpperCase()}</div><h1>${title}</h1><p>${subtitle}</p></div><div id="page-actions" class="page-actions"></div></header>
        <div id="page-content" tabindex="-1"><div class="skeleton-stack" role="status" aria-label="Loading account data"><div class="skeleton-block"></div><div class="skeleton-block"></div></div></div>
      </main>
      <nav class="mobile-bottom-nav" aria-label="Primary navigation">${[nav[0],nav[1],nav[3],nav[2]].map(n => `<a href="/${n[1]}" class="${page===n[0]?'active':''}" ${page===n[0]?'aria-current="page"':''}>${ms(n[2])}<span>${n[0]==='overview'?'Home':n[0]==='apps'?'Apps':n[3]}</span></a>`).join('')}<button id="mobile-more-button" class="${['sessions','profile','preferences','privacy'].includes(page)?'active':''}" aria-label="More navigation" aria-expanded="false">${ms('more_horiz')}<span>More</span></button></nav>
      <aside id="mobile-more-sheet" class="mobile-more-sheet" aria-hidden="true" aria-labelledby="mobile-more-title" hidden><header><div><b id="mobile-more-title">More from Auereo</b><small>Account, data, and developer tools</small></div><button id="close-mobile-more" aria-label="Close menu">${ms('close')}</button></header><nav aria-label="More account navigation">${nav.slice(4).map(n=>`<a href="/${n[1]}" class="${page===n[0]?'active':''}" ${page===n[0]?'aria-current="page"':''}>${ms(n[2])}<span><b>${n[3]}</b><small>${pageInfo[n[0]][1]}</small></span>${ms('chevron_right')}</a>`).join('')}<a href="/developers">${ms('terminal')}<span><b>Developer portal</b><small>Projects, keys, logs, and integrations.</small></span>${ms('chevron_right')}</a><a href="/docs">${ms('menu_book')}<span><b>API documentation</b><small>Guides and endpoint reference.</small></span>${ms('chevron_right')}</a></nav></aside>
      <div id="command-palette" class="command-palette hidden" role="dialog" aria-modal="true" aria-hidden="true" aria-labelledby="palette-title"><div class="palette-card"><header class="palette-heading"><div><b id="palette-title">Search Auereo</b><small>Jump to any page or account action</small></div><button id="close-palette" aria-label="Close search">${ms('close')}</button></header><div class="palette-search">${ms('search')}<input id="palette-input" autocomplete="off" aria-label="Search pages and actions" placeholder="Type a page or action"></div><div class="palette-meta"><span>PAGES & ACTIONS</span><span><kbd>↑</kbd><kbd>↓</kbd> Navigate <kbd>↵</kbd> Open</span></div><div id="palette-results"></div><footer class="palette-footer">${ms('lock')} Your account data stays private</footer></div></div>
      <aside id="notification-panel" class="notification-panel" aria-hidden="true" aria-labelledby="notifications-title" hidden><header><div><b id="notifications-title">Notifications</b><small>Recent security events</small></div><button id="close-notifications" aria-label="Close notifications">${ms('close')}</button></header><div id="notification-list"></div><a href="/activity">View all activity ${ms('arrow_forward')}</a></aside>
      <div id="panel-scrim" class="panel-scrim" hidden></div>
    </div>`;
}
function navLink([key, href, icon, label]) { return `<a href="/${href}" class="${page === key ? 'active' : ''}" ${page === key ? 'aria-current="page"' : ''}><span class="nav-icon material-symbols-rounded">${icon}</span><span>${label}</span></a>`; }
const relativeTime = date => { const seconds = Math.max(1, Math.floor((Date.now() - new Date(date).getTime()) / 1000)); if (seconds < 60) return 'Just now'; if (seconds < 3600) return `${Math.floor(seconds/60)} min ago`; if (seconds < 86400) return `${Math.floor(seconds/3600)} hr ago`; return new Date(date).toLocaleDateString(undefined,{month:'short',day:'numeric'}); };
const icon = type => ms(({ account:'person_add',verify:'verified',login:'login',profile:'person',security:'shield_lock',app:'apps' }[type] || 'circle'));
const toast = (text, error = false) => { if(window.AuereoHeroToast)return window.AuereoHeroToast(text,error);const node = document.createElement('div'); node.className = `toast${error?' error':''}`; node.setAttribute('role', error ? 'alert' : 'status'); node.setAttribute('aria-live', error ? 'assertive' : 'polite'); node.textContent = text; document.body.append(node); setTimeout(() => node.remove(), 3200); };
const setBusy = (button, busy, label='Working…') => { if(!button)return;if(busy){button.dataset.label=button.textContent;button.textContent=label;button.disabled=true;button.setAttribute('aria-busy','true');}else{button.textContent=button.dataset.label||button.textContent;button.disabled=false;button.removeAttribute('aria-busy');} };

async function init() {
  shell();
  try {
    const { user } = await request('/api/account/me');
    document.querySelectorAll('[data-name]').forEach(n => n.textContent = user.name);
    document.querySelectorAll('[data-email]').forEach(n => n.textContent = user.email);
    setUserAvatars(user);
    window.AuereoAccountUser = user;
    window.dispatchEvent(new CustomEvent('auereo:account-ready', { detail: { user, page } }));
    document.querySelector('#signout').onclick = async () => { await request('/api/auth/logout', { method:'POST' }); location.href='/'; };
    setupShell(user);
    await ({ overview, apps, activity, security, sessions, profile, preferences, privacy }[page] || overview)(user);
  } catch (error) {
    window.dispatchEvent(new CustomEvent('auereo:account-error', { detail: { error } }));
    const text = error?.error || 'Your account could not be loaded.';
    if (document.querySelector('#page-content')) document.querySelector('#page-content').innerHTML = `<div class="load-error">${ms('cloud_off')}<h2>We couldn’t load this page</h2><p>${escapeHtml(text)}</p><button class="primary-button" onclick="location.reload()">Try again</button></div>`;
    toast(text, true);
  }
}

async function overview(user) {
  const [{ apps }, { activity }, { sessions }, security] = await Promise.all([request('/api/account/apps'),request('/api/account/activity'),request('/api/account/sessions'),request('/api/account/security')]);
  document.querySelector('#page-actions').innerHTML = `<a class="secondary-button" href="/sessions">Review sessions</a><a class="primary-button" href="/security">Improve security</a>`;
  document.querySelector('#page-content').innerHTML = `<section class="overview-welcome"><div><div class="page-kicker">ACCOUNT HEALTH</div><h2>Welcome back, ${escapeHtml(user.name.split(' ')[0])}.</h2><p>Your Auereo ID is verified and protecting ${apps.length} connected ${apps.length===1?'application':'applications'}.</p></div><div class="overview-health"><span class="material-symbols-rounded">verified_user</span><div><strong>${security.score}/100</strong><small>Security score</small></div><a href="/security">Review</a></div></section><div class="quick-actions">
    <a href="/security">${ms('shield_lock')}<span><b>Security check</b><small>Review protection</small></span>${ms('chevron_right')}</a>
    <a href="/sessions">${ms('devices')}<span><b>Your devices</b><small>${sessions.length} active ${sessions.length===1?'session':'sessions'}</small></span>${ms('chevron_right')}</a>
    <a href="/apps">${ms('apps')}<span><b>App access</b><small>${apps.length} connections</small></span>${ms('chevron_right')}</a>
    <a href="/api/account/export" download>${ms('download')}<span><b>Export your data</b><small>Portable JSON copy</small></span>${ms('chevron_right')}</a>
  </div><div class="overview-layout">
    <article class="card score-card"><div class="card-title">SECURITY SCORE <a href="/security">DETAILS →</a></div><div class="metric">${security.score}<small> / 100</small></div><div class="score-track"><i style="width:${security.score}%"></i></div><div class="score-checks">${security.checks.map(c=>`<div class="score-check"><b>${c.name}</b><span class="${c.complete?'':'needs-action'}">${c.complete?'Complete':'Action needed'}</span></div>`).join('')}</div></article>
    <div class="overview-side">
      <div class="overview-metrics">
        <article class="card metric-card"><div class="metric-icon">${ms('apps')}</div><div class="card-title">CONNECTED APPS <a href="/apps">VIEW ALL →</a></div><div class="metric">${apps.length}</div><div class="metric-note">${apps.filter(a=>a.trusted).length} trusted connections</div></article>
        <article class="card metric-card"><div class="metric-icon">${ms('devices')}</div><div class="card-title">ACTIVE SESSIONS <a href="/sessions">MANAGE →</a></div><div class="metric">${sessions.length}</div><div class="metric-note">Across ${new Set(sessions.map(s=>s.device)).size || 1} device types</div></article>
      </div>
      <article class="card activity-card"><div class="card-title">RECENT ACTIVITY <a href="/activity">FULL HISTORY →</a></div>${activity.slice(0,4).map(activityRow).join('')||'<div class="empty">No activity yet.</div>'}</article>
    </div>
  </div>`;
}
function setupShell(user) {
  const palette = document.querySelector('#command-palette'), paletteInput = document.querySelector('#palette-input'), results = document.querySelector('#palette-results');
  let focusBeforeOverlay = null;
  let suppressPaletteFocus = false;
  const commands = [...nav.map(n=>({label:n[3],detail:pageInfo[n[0]][1],icon:n[2],href:'/'+n[1]})),{label:'Developer portal',detail:'Projects, users, keys, and OAuth tools',icon:'code',href:'/developers'},{label:'API documentation',detail:'SSO guides and endpoint reference',icon:'menu_book',href:'/docs'},{label:'Appearance',detail:'Choose light, dark, or system theme',icon:'palette',href:'/preferences'},{label:'Sign out',detail:'End this session securely',icon:'logout',action:()=>document.querySelector('#signout').click()}];
  let visibleCommands = [], selectedCommand = 0;
  const renderCommands = query => { const value=query.trim().toLowerCase(); visibleCommands=commands.filter(c=>!value||`${c.label} ${c.detail}`.toLowerCase().includes(value));selectedCommand=0;results.innerHTML=visibleCommands.map((c,i)=>`<button class="command-row ${i===0?'selected':''}" data-command="${commands.indexOf(c)}">${ms(c.icon)}<span><b>${c.label}</b><small>${c.detail}</small></span><span class="command-arrow">${ms('arrow_forward')}</span></button>`).join('')||`<div class="palette-empty">${ms('search_off')}<b>No results found</b><small>Try “security”, “profile”, or “sessions”.</small></div>`; };
  const selectCommand = index => {
    if (!visibleCommands.length) return;
    selectedCommand = (index + visibleCommands.length) % visibleCommands.length;
    document.querySelectorAll('.command-row').forEach((row, i) => {
      row.classList.toggle('selected', i === selectedCommand);
      if (i === selectedCommand) row.scrollIntoView({ block: 'nearest' });
    });
  };
  const runCommand = command => { if(!command)return;command.action?command.action():location.href=command.href; };
  const openPalette = () => {
    focusBeforeOverlay = document.activeElement;
    palette.classList.remove('hidden');
    palette.setAttribute('aria-hidden', 'false');
    document.body.classList.add('palette-open');
    renderCommands('');
    setTimeout(() => paletteInput.focus(), 20);
  };
  const closePalette = () => {
    if (palette.classList.contains('hidden')) return;
    palette.classList.add('hidden');
    palette.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('palette-open');
    if (focusBeforeOverlay instanceof HTMLElement) { suppressPaletteFocus=true;focusBeforeOverlay.focus();queueMicrotask(()=>suppressPaletteFocus=false); }
  };
  document.querySelector('#global-search').addEventListener('focus', () => { if(!suppressPaletteFocus)openPalette(); });
  document.querySelector('#global-search').addEventListener('input', e => { openPalette(); paletteInput.value=e.target.value; renderCommands(e.target.value); });
  document.querySelector('#mobile-search').onclick=openPalette;
  document.querySelector('#close-palette').onclick=closePalette;
  palette.onclick=e=>{if(e.target===palette)closePalette();};
  paletteInput.oninput=e=>renderCommands(e.target.value);
  paletteInput.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();selectCommand(selectedCommand+1)}if(e.key==='ArrowUp'){e.preventDefault();selectCommand(selectedCommand-1)}if(e.key==='Enter'){e.preventDefault();runCommand(visibleCommands[selectedCommand])}};
  results.onclick=e=>{const button=e.target.closest('[data-command]');if(!button)return;runCommand(commands[button.dataset.command]);};
  const panel=document.querySelector('#notification-panel'),scrim=document.querySelector('#panel-scrim');
  const notificationsButton=document.querySelector('#notifications-button');
  const hideScrimIfIdle=()=>{if(!panel.classList.contains('open')&&!document.querySelector('#mobile-more-sheet').classList.contains('open')){scrim.classList.remove('open');scrim.hidden=true;document.body.classList.remove('palette-open');}};
  const closePanel=()=>{const wasOpen=panel.classList.contains('open');panel.classList.remove('open');panel.setAttribute('aria-hidden','true');panel.hidden=true;notificationsButton.setAttribute('aria-expanded','false');hideScrimIfIdle();if(wasOpen&&focusBeforeOverlay instanceof HTMLElement)focusBeforeOverlay.focus();};
  notificationsButton.onclick=async()=>{
    focusBeforeOverlay=document.activeElement;
    panel.hidden=false;panel.setAttribute('aria-hidden','false');panel.classList.add('open');
    scrim.hidden=false;scrim.classList.add('open');document.body.classList.add('palette-open');notificationsButton.setAttribute('aria-expanded','true');
    document.querySelector('#notification-list').innerHTML='<div class="empty" role="status">Loading notifications…</div>';
    try{const {activity}=await request('/api/account/activity');document.querySelector('#notification-list').innerHTML=activity.slice(0,6).map(a=>`<div class="notification-item"><span>${icon(a.type)}</span><div><b>${a.title}</b><small>${a.detail} · ${relativeTime(a.at)}</small></div></div>`).join('')||'<div class="empty">You’re all caught up.</div>';}
    catch(error){document.querySelector('#notification-list').innerHTML=`<div class="empty" role="alert">${escapeHtml(error.error||'Notifications could not be loaded.')}</div>`;}
  };
  document.querySelector('#close-notifications').onclick=closePanel;scrim.onclick=closePanel;
  const moreSheet=document.querySelector('#mobile-more-sheet'),moreButton=document.querySelector('#mobile-more-button');
  const closeMore=()=>{const wasOpen=moreSheet.classList.contains('open');moreSheet.classList.remove('open');moreSheet.setAttribute('aria-hidden','true');moreSheet.hidden=true;moreButton.setAttribute('aria-expanded','false');hideScrimIfIdle();if(wasOpen&&focusBeforeOverlay instanceof HTMLElement)focusBeforeOverlay.focus();};
  moreButton.onclick=()=>{focusBeforeOverlay=document.activeElement;moreSheet.hidden=false;moreSheet.classList.add('open');moreSheet.setAttribute('aria-hidden','false');moreButton.setAttribute('aria-expanded','true');scrim.hidden=false;scrim.classList.add('open');document.body.classList.add('palette-open');setTimeout(()=>document.querySelector('#close-mobile-more').focus(),20);};
  document.querySelector('#close-mobile-more').onclick=closeMore;
  scrim.addEventListener('click',closeMore);
  document.addEventListener('keydown',e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();openPalette();return;}
    if(e.key==='Escape'){closePalette();closePanel();closeMore();return;}
    if(e.key==='Tab'&&!palette.classList.contains('hidden')){const controls=[...palette.querySelectorAll('button:not(:disabled),input:not(:disabled),a[href]')].filter(node=>node.offsetParent!==null);if(!controls.length)return;const first=controls[0],last=controls[controls.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  });
}
async function apps() {
  const data = await request('/api/account/apps');
  document.querySelector('#page-actions').innerHTML = `<a class="secondary-button" href="/docs">Connect an app</a>`;
  const draw = apps => document.querySelector('#page-content').innerHTML = `<div class="grid wide-grid"><article class="card full"><div class="card-title">AUTHORIZED APPLICATIONS <span>${apps.length} TOTAL</span></div><div id="app-rows">${apps.map(a=>`<div class="app-row"><span class="app-logo">${a.initial}</span><div class="row-copy"><b>${a.name}</b><small>${a.access} · Last used ${a.lastUsedAt?relativeTime(a.lastUsedAt):'Never'}</small></div><span class="status ${a.trusted?'':'warn'}">${a.trusted?'Trusted':'Standard'}</span><button class="row-button" data-revoke="${a.id}" aria-label="Revoke ${escapeHtml(a.name)} access">Revoke</button></div>`).join('')||'<div class="empty">No applications are connected to this Auereo ID yet.</div>'}</div></article></div>`;
  draw(data.apps);
  document.addEventListener('click', async e => { const id=e.target.dataset.revoke;if(!id)return;if(!confirm('Revoke this app’s access?'))return;const button=e.target;setBusy(button,true,'Revoking…');try{await request('/api/account/apps/'+id,{method:'DELETE'});toast('App access revoked.');draw((await request('/api/account/apps')).apps);}catch(error){toast(error.error||'Unable to revoke app access.',true);setBusy(button,false);} },{once:false});
}
async function activity() {
  const { activity } = await request('/api/account/activity');
  let filter='all';
  const draw=()=>{const rows=activity.filter(a=>filter==='all'||a.type===filter);document.querySelector('#activity-rows').innerHTML=rows.map(activityRow).join('')||'<div class="empty">No events in this category.</div>';};
  document.querySelector('#page-content').innerHTML=`<div class="filter-bar" role="group" aria-label="Filter activity">${['all','login','security','verify','app'].map(x=>`<button class="filter ${x==='all'?'active':''}" data-filter="${x}" aria-pressed="${x==='all'}">${x[0].toUpperCase()+x.slice(1)}</button>`).join('')}</div><article class="card"><div class="card-title">ACCOUNT EVENTS <span>NEWEST FIRST</span></div><div id="activity-rows"></div></article>`;draw();
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>{const active=x===b;x.classList.toggle('active',active);x.setAttribute('aria-pressed',String(active));});draw();});
}
function activityRow(a){return `<div class="activity-row"><span class="row-icon">${icon(a.type)}</span><div class="row-copy"><b>${a.title}</b><small>${a.detail}</small></div><span class="row-meta">${relativeTime(a.at)}</span></div>`;}
async function security() {
  const data=await request('/api/account/security');
  document.querySelector('#page-actions').innerHTML=`<a class="secondary-button" href="/sessions">Manage sessions</a>`;
  document.querySelector('#page-content').innerHTML=`<div class="security-layout">
    <article class="card full"><div class="card-title">ACCOUNT PROTECTION <span>${data.score}/100</span></div><div class="security-score"><div class="score-number" style="--score:${data.score}"><span>${data.score}</span></div><div><h3>${data.score>=85?'Strong protection':'More protection available'}</h3><p>${data.checks.filter(c=>c.complete).length} of ${data.checks.length} protections complete. Finish the remaining recommendations to strengthen your Auereo ID.</p></div></div></article>
    <div class="security-columns">
      <div class="security-column">
        <article class="card"><div class="card-title">SECURITY CHECKS</div>${data.checks.map(c=>`<div class="setting-row"><span class="row-icon">${c.complete?'✓':'!'}</span><div class="row-copy"><b>${c.name}</b><small>${c.complete?'Protection enabled':'Recommended action'}</small></div><span class="status ${c.complete?'':'warn'}">${c.complete?'Complete':'Review'}</span></div>`).join('')}</article>
        <article class="card form-card mfa-card"><div class="card-title">TWO-STEP VERIFICATION <span>${data.mfaEnabled?'ACTIVE':'OPTIONAL'}</span></div><h3>${data.mfaEnabled?'Extra sign-in protection is on':'Protect every sign-in'}</h3><p>Require a short-lived email code after your password. Recovery codes still work if email is unavailable.</p><form id="mfa-form" class="inline-form"><input name="method" type="hidden" value="email"><label class="field">CURRENT PASSWORD<input name="currentPassword" type="password" autocomplete="current-password" required></label><button class="${data.mfaEnabled?'secondary-button':'primary-button'}">${data.mfaEnabled?'Turn off two-step verification':'Enable two-step verification'}</button></form></article>
      </div>
      <div class="security-column">
        <article class="card"><div class="card-title">ACTIVE DEFENSES</div>${data.protections.map(item=>`<div class="setting-row"><span class="row-icon">${ms('verified_user')}</span><div class="row-copy"><b>${escapeHtml(item)}</b><small>Enabled automatically</small></div><span class="status">Active</span></div>`).join('')}</article>
        <article class="card"><div class="card-title">RECOVERY CODES</div><p class="notice">Recovery codes can restore access when email is unavailable. Confirm your password; each code works once.</p><label class="field recovery-field">CURRENT PASSWORD<input id="recovery-password" type="password" autocomplete="current-password"></label><button id="generate-codes" class="primary-button recovery-action">${data.recoveryCodesGenerated?'Replace codes':'Generate codes'}</button><div id="codes"></div></article>
      </div>
    </div>
    <article class="card full form-card"><div class="card-title">CHANGE PASSWORD</div><h3>Update your password</h3><p>Changing it rotates your security stamp, revokes refresh tokens, and signs out every other device.</p><form id="password-form" class="inline-form"><div class="field-row password-grid"><label class="field">CURRENT PASSWORD<input name="currentPassword" type="password" autocomplete="current-password" required></label><label class="field">NEW PASSWORD<input name="newPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label><label class="field">CONFIRM PASSWORD<input name="confirmPassword" type="password" minlength="8" maxlength="128" autocomplete="new-password" required></label></div><button class="primary-button">Change password</button></form></article>
  </div>`;
  document.querySelector('#generate-codes').onclick=async event=>{if(data.recoveryCodesGenerated&&!confirm('Replace your existing recovery codes?'))return;const button=event.currentTarget,currentPassword=document.querySelector('#recovery-password').value;setBusy(button,true,'Generating…');try{const {codes}=await request('/api/account/recovery-codes',{method:'POST',body:JSON.stringify({currentPassword})});document.querySelector('#recovery-password').value='';document.querySelector('#codes').innerHTML=`<div class="recovery-grid">${codes.map(c=>`<div class="recovery-code">${c}</div>`).join('')}</div><p class="notice">Save these now. Auereo will not show them again.</p>`;toast('Recovery codes generated.');}catch(error){toast(error.error||'Unable to generate recovery codes.',true);}finally{setBusy(button,false);}};
  document.querySelector('#mfa-form').onsubmit=async event=>{event.preventDefault();const values=Object.fromEntries(new FormData(event.target)),submit=event.submitter;setBusy(submit,true,'Saving…');try{await request('/api/account/mfa',{method:'POST',body:JSON.stringify({enabled:!data.mfaEnabled,method:values.method,currentPassword:values.currentPassword})});toast(`Two-step verification ${data.mfaEnabled?'disabled':'enabled'}.`);await security();}catch(error){toast(error.error||'Unable to change two-step verification.',true);setBusy(submit,false);}};
  document.querySelector('#password-form').onsubmit=async e=>{e.preventDefault();const submit=e.submitter;setBusy(submit,true,'Changing…');try{await request('/api/account/password',{method:'POST',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});e.target.reset();toast('Password changed. Other sessions were signed out.');}catch(err){toast(err.error||'Unable to change password.',true);}finally{setBusy(submit,false);}};
}
async function sessions() {
  const draw=async()=>{const {sessions}=await request('/api/account/sessions');document.querySelector('#session-rows').innerHTML=sessions.map(s=>`<div class="session-row"><span class="row-icon">${ms(s.device.includes('Mobile')?'smartphone':'laptop_mac')}</span><div class="row-copy"><b>${s.device}${s.current?' · This device':''}</b><small>${s.ip} · Last active ${relativeTime(s.lastSeenAt)}</small></div><span class="status ${s.current?'':'muted'}">${s.current?'Current':'Active'}</span>${s.current?'':`<button class="row-button" data-session="${s.id}" aria-label="Revoke ${escapeHtml(s.device)} session">Revoke</button>`}</div>`).join('');};
  document.querySelector('#page-actions').innerHTML=`<button id="revoke-all" class="secondary-button">Sign out other devices</button>`;
  document.querySelector('#page-content').innerHTML=`<article class="card"><div class="card-title">SIGNED-IN DEVICES <span>SESSIONS EXPIRE AUTOMATICALLY</span></div><div id="session-rows"></div></article>`;await draw();
  document.querySelector('#revoke-all').onclick=async event=>{const button=event.currentTarget;setBusy(button,true,'Signing out…');try{await request('/api/account/sessions/revoke-all',{method:'POST'});toast('Other devices signed out.');await draw();}catch(error){toast(error.error||'Unable to sign out other devices.',true);}finally{setBusy(button,false);}};
  document.addEventListener('click',async e=>{if(!e.target.dataset.session)return;const button=e.target;setBusy(button,true,'Revoking…');try{await request('/api/account/sessions/'+button.dataset.session,{method:'DELETE'});toast('Session revoked.');await draw();}catch(error){toast(error.error||'Unable to revoke the session.',true);setBusy(button,false);}});
}
async function profile(user) {
  document.querySelector('#page-content').innerHTML=`<div class="profile-layout"><article class="card identity-card"><div id="profile-avatar-root"></div><div><div class="page-kicker">VERIFIED AUEREO ID</div><h2>${escapeHtml(user.name)}</h2><p>Member since ${new Date(user.createdAt).toLocaleDateString(undefined,{month:'long',year:'numeric'})}</p></div><div class="identity-badges"><span>${ms('verified')} Email verified</span></div><div class="account-id"><div><small>ACCOUNT ID</small><code>${escapeHtml(user.id)}</code></div><button id="copy-account-id" class="icon-button" aria-label="Copy account ID" title="Copy account ID">${ms('content_copy')}</button></div></article><article class="card form-card"><div class="card-title">PERSONAL INFORMATION <span>VERIFIED</span></div><h3>Your Auereo profile</h3><p>Your verified email is protected. Contact support if you need to change it.</p><form id="profile-form" class="inline-form"><label class="field">DISPLAY NAME<input name="name" value="${escapeHtml(user.name)}" required maxlength="80"></label><label class="field">EMAIL ADDRESS<input value="${escapeHtml(user.email)}" disabled></label><button class="primary-button">Save profile</button></form></article></div>`;
  window.dispatchEvent(new CustomEvent('auereo:profile-ready',{detail:{user}}));
  document.querySelector('#copy-account-id').onclick=async()=>{try{await navigator.clipboard.writeText(user.id);toast('Account ID copied.');}catch{toast('Unable to copy the account ID.',true);}};
  document.querySelector('#profile-form').onsubmit=async e=>{e.preventDefault();const submit=e.submitter;setBusy(submit,true,'Saving…');try{const {user}=await request('/api/account/me',{method:'PATCH',body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});document.querySelectorAll('[data-name]').forEach(n=>n.textContent=user.name);toast('Profile saved.');}catch(err){toast(err.error,true);}finally{setBusy(submit,false);}};
}
async function preferences() {
  const { preferences: data } = await request('/api/account/preferences');
  const themePreference = window.AuereoTheme?.current?.() || 'system';
  document.querySelector('#page-content').innerHTML=`<form id="preferences-form" class="preferences-layout">
    <article class="card settings-card appearance-card"><div class="card-title">APPEARANCE <span data-theme-label>${themePreference === 'system' ? 'System' : `${themePreference[0].toUpperCase()}${themePreference.slice(1)} mode`}</span></div><h3>Choose your theme</h3><p>A simple HeroUI color preference that follows you across Auereo.</p><div class="theme-options radio-group" role="radiogroup" aria-label="Color theme">
      <button type="button" class="theme-option radio ${themePreference==='light'?'selected':''}" data-theme-choice="light" role="radio" aria-checked="${themePreference==='light'}"><span class="radio__control"><span class="radio__indicator"></span></span><span data-slot="label"><b>Light</b><small>Clear white surfaces</small></span></button>
      <button type="button" class="theme-option radio ${themePreference==='dark'?'selected':''}" data-theme-choice="dark" role="radio" aria-checked="${themePreference==='dark'}"><span class="radio__control"><span class="radio__indicator"></span></span><span data-slot="label"><b>Dark</b><small>Quiet low-glare surfaces</small></span></button>
      <button type="button" class="theme-option radio ${themePreference==='system'?'selected':''}" data-theme-choice="system" role="radio" aria-checked="${themePreference==='system'}"><span class="radio__control"><span class="radio__indicator"></span></span><span data-slot="label"><b>System</b><small>Match this device</small></span></button>
    </div></article>
    <article class="card settings-card"><div class="card-title">NOTIFICATIONS <span>ACCOUNT LEVEL</span></div><h3>Keep the useful signals</h3><p>Security alerts are recommended. Product messages are always optional.</p>
      <label class="preference-row"><span class="preference-icon">${ms('security')}</span><span><b>Security alerts</b><small>Important sign-ins, password changes, and revoked access.</small></span><input type="checkbox" name="securityAlerts" ${data.securityAlerts?'checked':''}><i></i></label>
      <label class="preference-row"><span class="preference-icon">${ms('calendar_month')}</span><span><b>Weekly security digest</b><small>A compact account-health summary once a week.</small></span><input type="checkbox" name="weeklyDigest" ${data.weeklyDigest?'checked':''}><i></i></label>
      <label class="preference-row"><span class="preference-icon">${ms('new_releases')}</span><span><b>Product updates</b><small>Occasional notes about meaningful Auereo improvements.</small></span><input type="checkbox" name="productUpdates" ${data.productUpdates?'checked':''}><i></i></label>
    </article>
    <article class="card settings-card"><div class="card-title">SESSION DEFAULTS</div><h3>Remembered sign-ins</h3><p>Choose how long “Remember me” keeps a trusted browser signed in. You can revoke it anytime.</p><label class="field">REMEMBERED SESSION<select name="rememberDays"><option value="7" ${data.rememberDays===7?'selected':''}>7 days</option><option value="30" ${data.rememberDays===30?'selected':''}>30 days</option><option value="90" ${data.rememberDays===90?'selected':''}>90 days</option></select></label><div class="preference-note">${ms('lock')} Session cookies remain protected and revocable from the Sessions page.</div></article>
    <div class="preferences-actions"><button class="primary-button">Save preferences</button><a class="secondary-button" href="/sessions">Review sessions</a></div>
  </form>`;
  document.querySelector('#preferences-form').onsubmit=async event=>{event.preventDefault();const form=new FormData(event.target),submit=event.submitter;setBusy(submit,true,'Saving…');try{await request('/api/account/preferences',{method:'PATCH',body:JSON.stringify({securityAlerts:form.has('securityAlerts'),weeklyDigest:form.has('weeklyDigest'),productUpdates:form.has('productUpdates'),rememberDays:Number(form.get('rememberDays'))})});toast('Preferences saved.');}catch(error){toast(error.error||'Unable to save preferences.',true);}finally{setBusy(submit,false);}};
}
async function privacy() {
  const {storage}=await request('/api/account/storage');
  const formatBytes=value=>value<1024?`${value} B`:value<1048576?`${(value/1024).toFixed(1)} KB`:`${(value/1048576).toFixed(2)} MB`;
  document.querySelector('#page-actions').innerHTML=`<a class="primary-button" href="/api/account/export" download>Export my data</a>`;
  document.querySelector('#page-content').innerHTML=`<div class="privacy-layout"><section class="overview-metrics privacy-overview"><article class="card metric-card"><div class="metric-icon">${ms('database')}</div><div class="card-title">YOUR STORAGE</div><div class="metric">${formatBytes(storage.usedBytes)}</div><div class="metric-note">${storage.usedPercent}% of your compact record allowance</div></article><article class="card metric-card"><div class="metric-icon">${ms('history')}</div><div class="card-title">ACTIVITY RETENTION</div><div class="metric">${storage.activityEntries}</div><div class="metric-note">Latest ${storage.activityLimit} security events retained</div></article></section><article class="card privacy-card"><div class="card-title">YOUR DATA <span>TRANSPARENT BY DESIGN</span></div><div class="privacy-list"><section class="privacy-item"><span class="row-icon">${ms('encrypted')}</span><div><h3>What Auereo stores</h3><p>Your verified profile, resized profile photo, password hash and salt, active sessions, app permissions, security settings, and compact activity history. Raw passwords, reset links, API keys, tokens, and recovery codes are never stored.</p></div></section><section class="privacy-item"><span class="row-icon">${ms('compress')}</span><div><h3>Storage efficiency</h3><p>Strict record limits, expiring grants, and bounded activity logs keep data small. The default service target is ${storage.serviceTargetUsers.toLocaleString()} users inside a ${(storage.serviceBudgetBytes/1073741824).toFixed(0)} GB budget.</p></div></section><section class="privacy-item"><span class="row-icon">${ms('download')}</span><div><h3>Portable export</h3><p>Download a JSON copy of your profile, connected applications, preferences, and account activity at any time.</p></div></section><section class="privacy-item"><span class="row-icon">${ms('database')}</span><div><h3>Production storage</h3><p>Auereo uses compact local JSON by default and selects MySQL when complete database credentials are available. Production databases should use encrypted backups with tested restores.</p></div></section></div></article></div>`;
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]));}
init();
