const csrf = () => decodeURIComponent(document.cookie.split('; ').find(value => /^(?:__Host-)?auereo_csrf=/.test(value))?.split('=')[1] || '');
const api = async (url, options = {}) => {
  if (window.AuereoAuthorizedFetch) return window.AuereoAuthorizedFetch(url, options);
  const method = options.method || 'GET';
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { ...options, signal: controller.signal, headers: { 'Content-Type': 'application/json', ...(method !== 'GET' ? { 'X-CSRF-Token': csrf() } : {}), ...(options.headers || {}) } });
    const text = await response.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; }
    catch { data = { error: 'Auereo returned an unexpected response. Please try again.' }; }
    if (response.status === 401) location.href = '/?signin=1&return_to=/developers';
    if (!response.ok) throw data;
    return data;
  } catch (error) {
    if (error?.error) throw error;
    if (error?.name === 'AbortError') throw { error: 'The request timed out. Check your connection and try again.' };
    throw { error: 'Auereo is temporarily unreachable. Check your connection and try again.' };
  } finally { clearTimeout(timeout); }
};
const icon = name => `<span class="material-symbols-rounded">${name}</span>`;
const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;' })[character]);
const relative = value => { if (!value) return 'Never'; const seconds = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 1000)); if (seconds < 60) return 'Just now'; if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`; if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`; return new Date(value).toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' }); };
const expires = value => { const days = Math.max(0, Math.ceil((new Date(value).getTime() - Date.now()) / 86400000)); return days ? `in ${days} days` : 'today'; };
let summary = { projects: [], stats: {} };
let currentView = 'overview';
let focusBeforeModal = null;

function openModal(selector, focusSelector = 'input:not([type="hidden"]), button') {
  const modal = document.querySelector(selector);
  focusBeforeModal = document.activeElement;
  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  document.body.classList.add('palette-open');
  requestAnimationFrame(() => modal.querySelector(focusSelector)?.focus());
}
function closeModal(selector) {
  const modal = document.querySelector(selector);
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
  if (![...document.querySelectorAll('.modal')].some(item => !item.classList.contains('hidden'))) document.body.classList.remove('palette-open');
  if (focusBeforeModal instanceof HTMLElement) focusBeforeModal.focus();
}
function setBusy(button, busy, pendingLabel = 'Working…') {
  if (!button) return;
  if (busy) { button.dataset.label = button.textContent; button.textContent = pendingLabel; button.disabled = true; button.setAttribute('aria-busy', 'true'); }
  else { button.textContent = button.dataset.label || button.textContent; button.disabled = false; button.removeAttribute('aria-busy'); }
}

function toast(message, error = false) {
  const node = document.createElement('div'); node.className = `toast${error ? ' error' : ''}`; node.setAttribute('role', error ? 'alert' : 'status'); node.textContent = message; document.querySelector('#portal-toast').append(node); setTimeout(() => node.remove(), 3200);
}
async function refresh() { summary = await api('/api/developer/summary'); await render(currentView); }
function stat(iconName, label, value, note) { return `<article class="portal-stat"><span>${icon(iconName)}</span><small>${label}</small><strong>${value}</strong><p>${note}</p></article>`; }
function projectCard(project) {
  return `<article class="project-card" data-project="${project.id}"><header><div class="project-logo">${esc(project.name[0].toUpperCase())}</div><div><h3>${esc(project.name)}</h3><span class="project-status ${project.status}">${project.status}</span></div><button class="project-menu" data-edit="${project.id}" aria-label="Edit ${esc(project.name)}">${icon('more_horiz')}</button></header><div class="project-detail"><small>CLIENT ID</small><code>${esc(project.clientId)}</code><button data-copy-value="${esc(project.clientId)}">${icon('content_copy')}</button></div><div class="project-detail"><small>CALLBACK</small><code>${esc(project.redirectUris[0])}</code></div><footer><span>${icon('group')} ${project.authorizationCount} users</span><span>Updated ${relative(project.updatedAt || project.createdAt)}</span><button data-integrate="${project.id}">Integrate ${icon('arrow_forward')}</button></footer></article>`;
}
async function render(view) {
  currentView = view;
  document.querySelectorAll('.portal-sidebar [data-portal-view]').forEach(button => { const active=button.dataset.portalView===view;button.classList.toggle('active',active);active?button.setAttribute('aria-current','page'):button.removeAttribute('aria-current'); });
  const titles = { overview:['Overview','Projects, users, and API activity in one place.'], projects:['Projects','Create OAuth clients, callbacks, and credentials.'], users:['Users','People who authorized your Auereo applications.'], logs:['API logs','Inspect OAuth and management activity across projects.'], webhooks:['Webhooks','Configure event destinations and preview signed payloads.'], apiKeys:['API keys','Create scoped keys for the Auereo Management API.'], integration:['Integration tools','Production-ready snippets for your selected project.'] };
  document.querySelector('#portal-title').textContent = titles[view][0]; document.querySelector('#portal-subtitle').textContent = titles[view][1];
  document.querySelector('#new-project').hidden = !['overview','projects'].includes(view);
  const content = document.querySelector('#portal-content');
  if (['users','logs','apiKeys'].includes(view)) content.innerHTML='<div class="skeleton-stack" role="status" aria-label="Loading developer data"><div class="skeleton-block"></div><div class="skeleton-block"></div></div>';
  if (view === 'overview') {
    content.innerHTML = `<div class="portal-stats">${stat('deployed_code','PROJECTS',summary.stats.projects || 0,'OAuth applications')}${stat('group','CONNECTED USERS',summary.stats.users || 0,'Unique Auereo IDs')}${stat('data_object','API REQUESTS',summary.stats.apiRequests || 0,'Recorded OAuth calls')}${stat('webhook','WEBHOOKS',summary.stats.webhooks || 0,'Active destinations')}</div><div class="portal-action-grid"><button data-portal-view="projects">${icon('add_box')}<span><b>Create and manage projects</b><small>OAuth clients, callbacks, and secrets</small></span>${icon('arrow_forward')}</button><button data-portal-view="logs">${icon('monitoring')}<span><b>Inspect API activity</b><small>Authorization and token events</small></span>${icon('arrow_forward')}</button><button data-portal-view="apiKeys">${icon('key')}<span><b>Automate with API keys</b><small>Scoped Management API access</small></span>${icon('arrow_forward')}</button></div><section class="portal-section-head"><div><h2>Recent projects</h2><p>Your OAuth clients and current connection totals.</p></div><button data-show-projects>View all</button></section><div class="project-grid">${summary.projects.slice(0,4).map(projectCard).join('') || emptyProjects()}</div><div class="portal-guide"><div>${icon('rocket_launch')}</div><div><div class="page-kicker">QUICKSTART</div><h2>From project to sign-in button</h2><p>Create a project, add PKCE, copy the generated client ID, then exchange authorization codes on your backend.</p></div><button data-show-integration class="secondary-button">Open integration tools</button></div>`;
  }
  if (view === 'projects') content.innerHTML = `<section class="portal-section-head"><div><h2>All projects</h2><p>${summary.projects.length} of 12 project slots used.</p></div></section><div class="project-grid">${summary.projects.map(projectCard).join('') || emptyProjects()}</div>`;
  if (view === 'users') {
    const { users } = await api('/api/developer/users');
    content.innerHTML = `<div class="portal-table-card"><div class="portal-table-head"><div><h2>Authorized users</h2><p>Real users who granted access to your applications.</p></div><span>${users.length} TOTAL</span></div><div class="portal-user-list">${users.map(user => `<div class="portal-user-row"><span class="user-avatar">${esc(user.name[0].toUpperCase())}</span><div><b>${esc(user.name)}</b><small>${esc(user.email)}</small></div><span class="project-chip">${esc(user.projectName)}</span><span class="user-seen">Used ${relative(user.lastUsedAt)}</span><span class="status">${user.verified ? 'Verified' : 'Limited'}</span><button class="row-button" data-revoke-user="${user.id}" data-project-id="${user.projectId}">Revoke</button></div>`).join('') || '<div class="empty">No users have authorized your projects yet.</div>'}</div></div>`;
  }
  if (view === 'logs') {
    const { logs } = await api('/api/developer/logs?limit=100');
    content.innerHTML = `<div class="portal-toolbar"><label>PROJECT<select id="log-project"><option value="">All projects</option>${summary.projects.map(project=>`<option value="${project.id}">${esc(project.name)}</option>`).join('')}</select></label><span>${logs.length} RECENT EVENTS</span></div><div class="portal-table-card"><div class="portal-table-head"><div><h2>Request history</h2><p>Authorization, token, UserInfo, webhook, and project events.</p></div><span>NEWEST FIRST</span></div><div id="portal-log-list">${logsView(logs)}</div></div>`;
  }
  if (view === 'webhooks') {
    const project = summary.projects[0];
    content.innerHTML = project ? webhookView(project) : emptyProjects();
  }
  if (view === 'apiKeys') {
    const { keys } = await api('/api/developer/api-keys');
    content.innerHTML = `<div class="portal-callout"><div>${icon('admin_panel_settings')}<span><b>Server-side access only</b><small>Keys are shown once, stored as hashes, scoped, expiring, and individually revocable.</small></span></div><button id="create-api-key" class="primary-button">${icon('add')}Create key</button></div><div class="portal-table-card"><div class="portal-table-head"><div><h2>Management API keys</h2><p>Use Bearer authentication with <code>/api/v1</code>.</p></div><span>${keys.length} ACTIVE</span></div><div>${keys.map(key=>apiKeyRow(key)).join('')||'<div class="empty">No API keys yet. Create one for server-side automation.</div>'}</div></div>`;
  }
  if (view === 'integration') {
    const project = summary.projects[0];
    content.innerHTML = project ? integrationView(project) : emptyProjects();
  }
}
function emptyProjects() { return `<div class="portal-empty">${icon('deployed_code')}<h3>No projects yet</h3><p>Create your first OAuth project to connect a real application to Auereo.</p><button data-empty-create class="primary-button">${icon('add')}Create project</button></div>`; }
function integrationView(project) {
  const callback = project.redirectUris[0], markup = `<script src="${location.origin}/auereo-sso.js" defer></script>\n\n<auereo-sign-in\n  issuer="${location.origin}"\n  client-id="${project.clientId}"\n  redirect-uri="${callback}"\n  theme="light"\n  scope="openid profile email">\n</auereo-sign-in>`;
  const exchange = `const response = await fetch("${location.origin}/api/oauth/token", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({\n    grant_type: "authorization_code",\n    code,\n    code_verifier: session.codeVerifier,\n    client_id: "${project.clientId}",\n    client_secret: process.env.AUEREO_CLIENT_SECRET\n  })\n});`;
  return `<div class="integration-project"><label>PROJECT<select id="integration-project">${summary.projects.map(item => `<option value="${item.id}" ${item.id===project.id?'selected':''}>${esc(item.name)}</option>`).join('')}</select></label><span class="status">${project.status}</span></div><div class="integration-notice">${icon('verified_user')}<span><b>PKCE S256 supported</b><small>Use a fresh verifier and state value for every authorization attempt.</small></span></div><div class="portal-code-grid"><article class="portal-code-card"><header><div><small>STEP 1</small><h3>Add the sign-in button</h3></div><button data-copy-code="markup">Copy</button></header><pre id="markup">${esc(markup)}</pre></article><article class="portal-code-card"><header><div><small>STEP 2</small><h3>Exchange the code</h3></div><button data-copy-code="exchange">Copy</button></header><pre id="exchange">${esc(exchange)}</pre></article></div><div class="test-connection"><div>${icon('science')}<span><b>Test your OAuth flow</b><small>Runs consent using this project and its registered callback.</small></span></div><a class="primary-button" href="/api/oauth/authorize?client_id=${encodeURIComponent(project.clientId)}&redirect_uri=${encodeURIComponent(callback)}&response_type=code&scope=openid%20profile%20email&state=portal_test">Test connection</a></div>`;
}
function logsView(logs) {
  return logs.map(log=>`<div class="portal-log-row"><span class="log-status ${esc(log.status)}"></span><div><b>${esc(log.detail)}</b><small>${esc(log.projectName)} · ${esc(log.type)}</small></div><code>${esc(log.id)}</code><time>${relative(log.at)}</time></div>`).join('')||'<div class="empty">No API activity has been recorded yet.</div>';
}
function apiKeyRow(key) {
  return `<div class="api-key-row"><span class="project-logo">${icon('key')}</span><div><b>${esc(key.name)}</b><small>${esc(key.prefix)} · ${key.scopes.map(esc).join(', ')}</small></div><span class="user-seen">${key.lastUsedAt?`Used ${relative(key.lastUsedAt)}`:'Never used'}</span><span class="status muted">Expires ${expires(key.expiresAt)}</span><button class="row-button" data-revoke-key="${key.id}">Revoke</button></div>`;
}
function webhookView(project) {
  const webhook = project.webhook || { url:'', events:['authorization.created','authorization.revoked'], active:true }, events = [['authorization.created','Authorization created'],['authorization.revoked','Authorization revoked'],['token.issued','Token issued'],['project.updated','Project updated']];
  return `<div class="integration-project"><label>PROJECT<select id="webhook-project">${summary.projects.map(item=>`<option value="${item.id}" ${item.id===project.id?'selected':''}>${esc(item.name)}</option>`).join('')}</select></label><span class="status ${webhook.active?'':'muted'}">${webhook.active?'Active':'Inactive'}</span></div><div class="webhook-layout"><form id="webhook-form" class="card webhook-form"><input type="hidden" name="projectId" value="${project.id}"><div class="card-title">DELIVERY SETTINGS</div><h3>Event destination</h3><p>Auereo validates public HTTPS endpoints and lets you preview payloads before delivery integration.</p><label class="field">ENDPOINT URL<input type="url" name="url" required placeholder="https://api.example.com/webhooks/auereo" value="${esc(webhook.url)}"></label><fieldset class="event-picker"><legend>EVENTS</legend>${events.map(([value,label])=>`<label><input type="checkbox" name="events" value="${value}" ${webhook.events.includes(value)?'checked':''}><span>${label}</span><code>${value}</code></label>`).join('')}</fieldset><label class="check-field"><input type="checkbox" name="active" ${webhook.active?'checked':''}>Enable this webhook configuration</label><div class="webhook-actions"><button class="primary-button">Save webhook</button>${project.webhook?'<button type="button" id="test-webhook" class="secondary-button">Preview test event</button>':''}</div></form><article class="card webhook-preview"><div class="card-title">PAYLOAD PREVIEW</div><div class="webhook-empty" id="webhook-preview">${icon('data_object')}<b>No test generated</b><small>Save the endpoint, then preview a representative event payload.</small></div></article></div>`;
}
function openProject(project) {
  const form = document.querySelector('#project-form'); form.reset(); form.projectId.value = project?.id || ''; form.name.value = project?.name || ''; form.redirectUri.value = project?.redirectUris?.[0] || ''; form.status.value = project?.status || 'active';
  document.querySelector('#project-modal-title').textContent = project ? 'Edit project' : 'Create a project'; document.querySelector('#project-status-field').classList.toggle('hidden', !project); document.querySelector('#project-manage-actions').classList.toggle('hidden', !project); document.querySelector('#project-form-message').innerHTML = ''; openModal('#project-modal','input[name="name"]');
}
function showSecret(secret, title = 'Save your secret now', label = 'Client secret created') { document.querySelector('#secret-value').textContent = secret; document.querySelector('#secret-title').textContent = title; document.querySelector('#secret-modal .verify-target b').textContent = label; openModal('#secret-modal','#copy-secret'); }
document.addEventListener('click', async event => {
  const target = event.target.closest('button,a'); if (!target) return;
  if (target.dataset.portalView) render(target.dataset.portalView);
  if (target.id === 'new-project' || target.hasAttribute('data-empty-create')) openProject();
  if (target.id === 'create-api-key') { document.querySelector('#api-key-form').reset(); document.querySelector('#api-key-form-message').innerHTML=''; openModal('#api-key-modal','input[name="name"]'); }
  if (target.hasAttribute('data-show-projects')) render('projects');
  if (target.hasAttribute('data-show-integration')) render('integration');
  if (target.dataset.edit) openProject(summary.projects.find(project => project.id === target.dataset.edit));
  if (target.dataset.integrate) { const project = summary.projects.find(item => item.id === target.dataset.integrate); summary.projects = [project, ...summary.projects.filter(item => item.id !== project.id)]; render('integration'); }
  if (target.dataset.copyValue) { await navigator.clipboard.writeText(target.dataset.copyValue); toast('Client ID copied.'); }
  if (target.dataset.copyCode) { await navigator.clipboard.writeText(document.querySelector(`#${target.dataset.copyCode}`).textContent); toast('Code copied.'); }
  if (target.hasAttribute('data-close-project')) closeModal('#project-modal');
  if (target.hasAttribute('data-close-secret')) closeModal('#secret-modal');
  if (target.hasAttribute('data-close-api-key')) closeModal('#api-key-modal');
  if (target.id === 'copy-secret') { await navigator.clipboard.writeText(document.querySelector('#secret-value').textContent); toast('Client secret copied.'); }
  if (target.id === 'rotate-project-secret') { const projectId = document.querySelector('#project-form').projectId.value; if (confirm('Rotate this client secret? The previous secret will stop working immediately.')) { const data = await api(`/api/developer/projects/${projectId}/rotate-secret`, { method:'POST' }); closeModal('#project-modal'); showSecret(data.clientSecret); toast('Client secret rotated.'); } }
  if (target.id === 'delete-project') { const projectId = document.querySelector('#project-form').projectId.value; if (confirm('Delete this project and revoke every connected user? This cannot be undone.')) { await api(`/api/developer/projects/${projectId}`, { method:'DELETE' }); closeModal('#project-modal'); toast('Project deleted.'); await refresh(); } }
  if (target.dataset.revokeUser && confirm('Revoke this user’s access to the project?')) { await api(`/api/developer/projects/${target.dataset.projectId}/users/${target.dataset.revokeUser}`, { method:'DELETE' }); toast('User access revoked.'); render('users'); }
  if (target.dataset.revokeKey && confirm('Revoke this API key? Applications using it will lose access immediately.')) { await api(`/api/developer/api-keys/${target.dataset.revokeKey}`, { method:'DELETE' }); toast('API key revoked.'); render('apiKeys'); }
  if (target.id === 'test-webhook') { const projectId=document.querySelector('#webhook-form').projectId.value;try{const data=await api(`/api/developer/projects/${projectId}/test-webhook`,{method:'POST'});document.querySelector('#webhook-preview').innerHTML=`<div class="webhook-result"><span><b>Endpoint</b><code>${esc(data.endpoint)}</code></span><span><b>Checksum</b><code>${esc(data.checksum)}</code></span><pre>${esc(JSON.stringify(data.payload,null,2))}</pre><small>${esc(data.note)}</small></div>`;toast('Test payload generated.');}catch(error){toast(error.error||'Unable to create test payload.',true);} }
});
document.addEventListener('change', async event => {
  if (['integration-project','webhook-project'].includes(event.target.id)) { const project = summary.projects.find(item => item.id === event.target.value); if (project) { summary.projects = [project, ...summary.projects.filter(item => item.id !== project.id)]; render(event.target.id==='webhook-project'?'webhooks':'integration'); } }
  if (event.target.id === 'log-project') { const query=event.target.value?`?project_id=${encodeURIComponent(event.target.value)}&limit=100`:'?limit=100';const {logs}=await api('/api/developer/logs'+query);document.querySelector('#portal-log-list').innerHTML=logsView(logs); }
});
document.querySelector('#project-form').onsubmit = async event => {
  event.preventDefault(); const values = Object.fromEntries(new FormData(event.target)); const message = document.querySelector('#project-form-message'), submit=event.submitter;setBusy(submit,true,'Saving…');
  try {
    let createdSecret = '';
    if (values.projectId) { await api(`/api/developer/projects/${values.projectId}`, { method:'PATCH', body:JSON.stringify(values) }); toast('Project updated.'); }
    else { const data = await api('/api/developer/projects', { method:'POST', body:JSON.stringify(values) }); createdSecret=data.clientSecret; }
    closeModal('#project-modal'); if(createdSecret)showSecret(createdSecret); await refresh();
  } catch (error) { message.innerHTML = `<div class="error" role="alert">${esc(error.error || 'Unable to save project.')}</div>`; }
  finally { setBusy(submit,false); }
};
document.querySelector('#api-key-form').onsubmit = async event => {
  event.preventDefault(); const form=new FormData(event.target), scopes=form.getAll('scopes'), message=document.querySelector('#api-key-form-message'), submit=event.submitter;setBusy(submit,true,'Creating…');
  try { const data=await api('/api/developer/api-keys',{method:'POST',body:JSON.stringify({name:form.get('name'),scopes,expiresInDays:Number(form.get('expiresInDays'))})});closeModal('#api-key-modal');showSecret(data.token,'Save your API token now','Management API key created');await refresh();render('apiKeys'); }
  catch(error){message.innerHTML=`<div class="error" role="alert">${esc(error.error||'Unable to create API key.')}</div>`;}
  finally{setBusy(submit,false);}
};
document.addEventListener('submit',async event=>{
  if(event.target.id!=='webhook-form')return;event.preventDefault();const form=new FormData(event.target),submit=event.submitter;setBusy(submit,true,'Saving…');
  try{await api(`/api/developer/projects/${form.get('projectId')}/webhook`,{method:'PUT',body:JSON.stringify({url:form.get('url'),events:form.getAll('events'),active:form.has('active')})});toast('Webhook configuration saved.');await refresh();render('webhooks');}
  catch(error){toast(error.error||'Unable to save webhook.',true);}
  finally{setBusy(submit,false);}
});
document.querySelectorAll('.modal').forEach(modal=>modal.addEventListener('click',event=>{if(event.target===modal)closeModal(`#${modal.id}`);}));
document.addEventListener('keydown',event=>{
  const modal=[...document.querySelectorAll('.modal')].find(item=>!item.classList.contains('hidden'));
  if(!modal)return;
  if(event.key==='Escape'){closeModal(`#${modal.id}`);return;}
  if(event.key!=='Tab')return;
  const controls=[...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]')].filter(node=>node.offsetParent!==null);
  if(!controls.length)return;
  const first=controls[0],last=controls[controls.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
});
Promise.all([api('/api/account/me'), api('/api/developer/summary')]).then(([{ user }, data]) => {
  summary = data; document.querySelector('#portal-account-name').textContent = user.name; document.querySelector('#portal-account-avatar').textContent = user.avatar; document.querySelector('#portal-avatar').textContent = user.avatar; render('overview');
}).catch(error => {const text=error.error||'Unable to load the developer portal.';document.querySelector('#portal-content').innerHTML=`<div class="load-error">${icon('cloud_off')}<h2>Developer workspace unavailable</h2><p>${esc(text)}</p><button class="primary-button" onclick="location.reload()">Try again</button></div>`;toast(text,true);});
