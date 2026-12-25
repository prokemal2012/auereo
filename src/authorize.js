import {apiUrl, authorizedFetch} from './appwrite-client.js';

const params = new URLSearchParams(location.search);
const scopes = (params.get('scope') || 'openid profile email').split(' ');
document.querySelectorAll('[data-scope]').forEach(row => row.hidden = !scopes.includes(row.dataset.scope));

Promise.all([
  authorizedFetch('/api/account/me'),
  fetch(apiUrl(`/api/oauth/client?client_id=${encodeURIComponent(params.get('client_id') || '')}`)).then(response => response.ok ? response.json() : Promise.reject(new Error('This application is unavailable.')))
]).then(([{user}, {client}]) => {
  Object.assign(document.querySelector('#consent-avatar'), {textContent: user.avatar});
  Object.assign(document.querySelector('#consent-name'), {textContent: user.name});
  Object.assign(document.querySelector('#consent-email'), {textContent: user.email});
  Object.assign(document.querySelector('#consent-app-icon'), {textContent: client.initial});
  Object.assign(document.querySelector('#consent-app-label'), {textContent: client.name.toUpperCase()});
  Object.assign(document.querySelector('#consent-heading'), {textContent: `${client.name} wants access to your account`});
  document.title = `Authorize ${client.name} — Auereo`;
}).catch(() => location.href = `/signin?return_to=${encodeURIComponent(location.pathname + location.search)}`);

document.querySelector('#allow').onclick = async event => {
  const button = event.currentTarget; button.disabled = true; button.textContent = 'Authorizing…';
  try { const data = await authorizedFetch('/api/oauth/consent', {method: 'POST', body: JSON.stringify(Object.fromEntries(params))}); location.href = data.redirect_to; }
  catch (error) { const note = document.querySelector('.consent-note'); note.textContent = error.message; note.setAttribute('role', 'alert'); button.disabled = false; button.textContent = 'Continue securely'; }
};
document.querySelector('#deny').onclick = () => history.back();
