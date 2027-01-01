import { requestPersistence } from './db.js';
import { renderLibrary, bindLibrary } from './library.js';
import { $ } from './ui.js';
import { applyTheme, applyFont } from './theme.js';
import { settings } from './editor.js';
import { bootOK, nowIn } from './trace.js';

async function main() {
  applyTheme(settings.theme);
  applyFont(settings.font);
  bindLibrary();
  await renderLibrary();
  setTimeout(() => { bootOK(); if (!document.getElementById('library').hidden) nowIn('in the library'); }, 3000);          // made it through opening
  requestPersistence();

  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !standalone && !localStorage.getItem('inkwell.installHintClosed')) {
    $('#installHint').hidden = false;
    $('#installHint button').onclick = () => { $('#installHint').hidden = true; localStorage.setItem('inkwell.installHintClosed', '1'); };
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadController = !!navigator.serviceWorker.controller;
    // Look for updates once the app has settled, never while it's still opening.
    setTimeout(() => navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {}), 3000);
    // A new version finished installing: reload to use it (never mid-note — wait until back in the library).
    let pending = false;
    // At most once every 10 minutes, so it can never end up reloading over and over.
    const reloadIfIdle = () => {
      if (!pending || document.getElementById('library').hidden || document.querySelector('.modal, .popover')) return;
      pending = false;
      try {
        if (Date.now() - (+localStorage.getItem('inkwell.updatedAt') || 0) < 600000) return;
        localStorage.setItem('inkwell.updatedAt', String(Date.now()));
      } catch { return; }
      setTimeout(() => { if (!document.getElementById('library').hidden) location.reload(); else pending = true; }, 400);
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { pending = true; reloadIfIdle(); } });
    new MutationObserver(reloadIfIdle).observe(document.getElementById('library'), { attributes: true, attributeFilter: ['hidden'] });
  }
}

main();
