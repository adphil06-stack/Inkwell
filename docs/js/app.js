import { requestPersistence } from './db.js';
import { renderLibrary, bindLibrary } from './library.js';
import { $ } from './ui.js';
import { applyTheme, applyFont } from './theme.js';
import { settings } from './editor.js';

async function main() {
  applyTheme(settings.theme);
  applyFont(settings.font);
  bindLibrary();
  await renderLibrary();
  requestPersistence();

  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS && !standalone && !localStorage.getItem('inkwell.installHintClosed')) {
    $('#installHint').hidden = false;
    $('#installHint button').onclick = () => { $('#installHint').hidden = true; localStorage.setItem('inkwell.installHintClosed', '1'); };
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register('./sw.js').then(reg => reg.update()).catch(() => {});
    // A new version finished installing: reload to use it (never mid-note — wait until back in the library).
    let pending = false;
    const reloadIfIdle = () => { if (pending && !document.getElementById('library').hidden) location.reload(); };
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { pending = true; reloadIfIdle(); } });
    new MutationObserver(reloadIfIdle).observe(document.getElementById('library'), { attributes: true, attributeFilter: ['hidden'] });
  }
}

main();
