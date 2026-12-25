const origin = location.origin;
const theme = document.querySelector('#button-theme');
const label = document.querySelector('#button-label');
const width = document.querySelector('#button-width');
const client = document.querySelector('#client-id');
const preview = document.querySelector('#button-preview');
const callback = `${origin}/oauth-callback`;
function updateBuilder(){
  preview.className=`sso-preview-button ${theme.value==='dark'?'dark':''}`;
  preview.querySelector('span:last-child').textContent=label.value;
  preview.style.width=width.value==='auto'?'auto':`${width.value}px`;
  document.querySelector('#button-code').textContent=`<script src="${origin}/auereo-sso.js" defer></script>\n\n<auereo-sign-in\n  issuer="${origin}"\n  client-id="${client.value}"\n  redirect-uri="${callback}"\n  theme="${theme.value}"\n  label="${label.value}"\n  scope="openid profile email"\n  width="${width.value}">\n</auereo-sign-in>`;
}
[theme,label,width,client].forEach(input=>input.addEventListener('input',updateBuilder));
document.querySelector('#quick-code').textContent=`// Server-side code exchange with PKCE\nconst response = await fetch("${origin}/api/oauth/token", {\n  method: "POST",\n  headers: { "Content-Type": "application/json" },\n  body: JSON.stringify({\n    grant_type: "authorization_code",\n    code: req.query.code,\n    code_verifier: req.session.auereoCodeVerifier,\n    client_id: "auereo_dashboard",\n    client_secret: process.env.AUEREO_CLIENT_SECRET\n  })\n});\nconst tokens = await response.json();`;
document.querySelectorAll('[data-copy]').forEach(button=>button.onclick=async()=>{await navigator.clipboard.writeText(document.querySelector('#'+button.dataset.copy).textContent);const before=button.textContent;button.textContent='Copied';button.disabled=true;setTimeout(()=>{button.textContent=before;button.disabled=false},1300);});
preview.onclick=async()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(48)),verifier=btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)),challenge=btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  sessionStorage.setItem('auereo_pkce_developer_preview',JSON.stringify({verifier,createdAt:Date.now()}));
  location.href=`/api/oauth/authorize?client_id=${encodeURIComponent(client.value)}&redirect_uri=${encodeURIComponent(callback)}&response_type=code&scope=${encodeURIComponent('openid profile email')}&state=developer_preview&code_challenge=${encodeURIComponent(challenge)}&code_challenge_method=S256`;
};
updateBuilder();
