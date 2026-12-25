(() => {
  const key = 'auereo_theme';
  const media = matchMedia('(prefers-color-scheme: light)');
  let preference = localStorage.getItem(key) || 'system';
  if (!['light', 'dark', 'system'].includes(preference)) preference = 'system';
  const resolved = choice => choice === 'system' ? (media.matches ? 'light' : 'dark') : choice;
  const syncChoices = () => document.querySelectorAll('[data-theme-choice]').forEach(button => {
    const selected = button.dataset.themeChoice === preference;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-checked', String(selected));
    button.toggleAttribute('data-selected', selected);
  });
  const apply = (choice, persist = true) => {
    preference = ['light', 'dark', 'system'].includes(choice) ? choice : 'system';
    const theme = resolved(preference);
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.themePreference = preference;
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme === 'dark');
    if (persist) localStorage.setItem(key, preference);
    document.querySelectorAll('[data-theme-label]').forEach(label => label.textContent = preference === 'system' ? `System (${theme})` : `${preference[0].toUpperCase()}${preference.slice(1)} mode`);
    syncChoices();
  };
  const enhanceHeroUI = root => {
    const query = (selector, classes) => {
      const nodes = [];
      if (root instanceof Element && root.matches(selector)) nodes.push(root);
      if (root.querySelectorAll) nodes.push(...root.querySelectorAll(selector));
      nodes.forEach(node => node.classList.add(...classes));
    };
    query('.primary-button, .form-submit', ['button', 'button--primary']);
    query('.secondary-button', ['button', 'button--secondary']);
    query('.danger-button', ['button', 'button--danger-soft']);
    query('.icon-button, .theme-button, .mobile-menu-button, .mobile-search-button, .password-toggle', ['button', 'button--tertiary', 'button--icon-only']);
    query('.close', ['close-button']);
    query('.card, .feature, .product-frame, .security-block, .portal-stat, .project-card, .portal-table-card, .portal-code-card', ['card', 'card--default']);
    query('.user-avatar, .portal-avatar', ['avatar']);
    query('.status, .project-chip', ['chip']);
    query('.toast', ['toast']);
    query('.field', ['text-field']);
    query('.field', ['label']);
    query('.field input:not([type="checkbox"]):not([type="radio"]), .field select', ['input', 'input--primary', 'input--full-width']);
    query('.check-field', ['checkbox']);
    query('.theme-options', ['radio-group']);
    query('.theme-option', ['radio']);
    query('.preference-row', ['switch']);
    query('.preference-row > i', ['switch__control']);
    query('.notice, .integration-notice, .verification-alert', ['alert']);
    query('.palette-card, .notification-panel, .mobile-more-sheet', ['surface']);
  };
  apply(preference, false);
  addEventListener('DOMContentLoaded', () => {
    apply(preference, false);
    enhanceHeroUI(document);
    new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType === Node.ELEMENT_NODE) enhanceHeroUI(node);
    }))).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('click', event => {
      const choice = event.target.closest('[data-theme-choice]');
      if (choice) apply(choice.dataset.themeChoice);
    });
  });
  media.addEventListener?.('change', () => { if (preference === 'system') apply('system', false); });
  window.AuereoTheme = { apply, current: () => preference, resolved: () => resolved(preference) };
})();
