import { requestPersistence } from './db.js';
import { renderLibrary, bindLibrary } from './library.js';
import { $ } from './ui.js';

async function main() {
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
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

main();
