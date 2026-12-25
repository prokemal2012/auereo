const inferredAuereoIssuer = (() => {
  try { return new URL(document.currentScript?.src || location.href).origin; }
  catch { return location.origin; }
})();

class AuereoSignIn extends HTMLElement {
  connectedCallback() {
    const root = this.attachShadow({ mode: 'open' });
    const theme = this.getAttribute('theme') || 'light';
    const label = this.getAttribute('label') || 'Continue with Auereo';
    const width = this.getAttribute('width') || 'auto';
    root.innerHTML = `<style>
      :host{display:inline-block;width:${width==='auto'?'auto':`${Number(width)||280}px`}}
      button{width:100%;height:44px;display:flex;align-items:center;justify-content:center;gap:11px;padding:0 16px;border:1px solid ${theme==='dark'?'#3b3b3b':'#c8d7ed'};border-radius:8px;background:${theme==='dark'?'#171717':'#fff'};color:${theme==='dark'?'#fff':'#17345f'};font:500 14px Inter,Arial,sans-serif;cursor:pointer;transition:.18s ease;box-shadow:0 1px 2px #0002}
      button:hover{border-color:${theme==='dark'?'#707070':'#2563eb'};background:${theme==='dark'?'#202020':'#f6f9ff'};box-shadow:0 3px 9px #0002}button:active{transform:scale(.985)}button:focus-visible{outline:2px solid ${theme==='dark'?'#e7ff66':'#2563eb'};outline-offset:2px}
      i{position:relative;width:24px;height:24px;min-width:24px;overflow:hidden;border:1px solid ${theme==='dark'?'#777':'#7592b8'};border-radius:50%;display:block}
      i:before{content:"";position:absolute;left:6px;top:5px;width:9px;height:10px;border-left:2px solid currentColor;border-top:2px solid currentColor;transform:skew(-18deg)}
      i:after{content:"";position:absolute;right:2px;top:11px;width:10px;height:2px;background:${theme==='dark'?'#e7ff66':'#2563eb'};transform:rotate(-34deg)}
    </style><button type="button" part="button" aria-label="${label.replace(/"/g,'&quot;')}"><i></i><span>${label.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[c]))}</span></button>`;
    root.querySelector('button').onclick = async () => {
      const clientId = this.getAttribute('client-id');
      const redirectUri = this.getAttribute('redirect-uri');
      const scope = this.getAttribute('scope') || 'openid profile email';
      const state = this.getAttribute('state') || crypto.getRandomValues(new Uint32Array(4)).join('');
      if (!clientId || !redirectUri) return this.dispatchEvent(new CustomEvent('auereo-error', { detail: { message: 'client-id and redirect-uri are required' } }));
      let base;
      try { base = new URL(this.getAttribute('issuer') || inferredAuereoIssuer); }
      catch { return this.dispatchEvent(new CustomEvent('auereo-error', { detail: { message: 'issuer must be a valid URL' } })); }
      if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) return this.dispatchEvent(new CustomEvent('auereo-error', { detail: { message: 'issuer must use HTTPS' } }));
      const url = new URL('/api/oauth/authorize', base);
      const bytes = crypto.getRandomValues(new Uint8Array(48));
      const verifier = btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
      sessionStorage.setItem(`auereo_pkce_${state}`, JSON.stringify({ verifier, createdAt: Date.now() }));
      Object.entries({ client_id: clientId, redirect_uri: redirectUri, response_type: 'code', scope, state, code_challenge: challenge, code_challenge_method: 'S256' }).forEach(([k,v])=>url.searchParams.set(k,v));
      location.assign(url);
    };
  }
}
if (!customElements.get('auereo-sign-in')) customElements.define('auereo-sign-in', AuereoSignIn);
