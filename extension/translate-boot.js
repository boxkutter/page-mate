// Tiny script registered only for the sites you chose to translate automatically. It runs once when a page of such a site has
// loaded and just tells the extension, which checks the site is still on the list and then translates the page.
(() => {
  try { chrome.runtime.sendMessage({ type: 'kt-boot' }).catch(() => {}); } catch (_) {}
})();
