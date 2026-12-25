const mobileMenu = document.querySelector('#mobile-menu');
const publicNav = document.querySelector('#public-nav');
const menuScrim = document.querySelector('#menu-scrim');
function closeMobileMenu() {
  publicNav?.classList.remove('open');
  menuScrim?.classList.remove('open');
  document.body.classList.remove('menu-open');
  mobileMenu?.setAttribute('aria-expanded', 'false');
  mobileMenu?.setAttribute('aria-label', 'Open menu');
  const icon = mobileMenu?.querySelector('.material-symbols-rounded');
  if (icon) icon.textContent = 'menu';
}
mobileMenu?.addEventListener('click', () => {
  const isOpen = publicNav?.classList.toggle('open');
  mobileMenu.setAttribute('aria-expanded', String(isOpen));
  mobileMenu.setAttribute('aria-label', isOpen ? 'Close menu' : 'Open menu');
  mobileMenu.querySelector('.material-symbols-rounded').textContent = isOpen ? 'close' : 'menu';
  menuScrim?.classList.toggle('open', Boolean(isOpen));
  document.body.classList.toggle('menu-open', Boolean(isOpen));
});
menuScrim?.addEventListener('click', closeMobileMenu);
document.querySelectorAll('#public-nav a, #public-nav [data-open]').forEach(control => control.addEventListener('click', closeMobileMenu));
window.addEventListener('resize', () => { if (window.innerWidth > 760) closeMobileMenu(); });
