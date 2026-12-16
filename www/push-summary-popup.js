(() => {
  'use strict';
  const platform = window.Capacitor?.getPlatform?.();
  if (!['ios', 'android'].includes(platform)) return;
  const endpoint = 'https://app.a-esthetic.de/api/mobile/notifications/push-summaries/';
  const auth = () => localStorage.getItem('aplus_token') || '';
  const dismissedKey = 'aplus_dismissed_push_batches';
  const nativeSummaryTitle = 'Neue Benachrichtigungen';
  let lastAuth = '', loading = false, saving = false;
  let overlay = null, displayedId = null, revision = 0;
  function clear() { overlay?.remove(); overlay = null; displayedId = null; }
  function node(tag, value) { const el = document.createElement(tag); if (value) el.textContent = value; return el; }
  function dismissedIds() {
    try { return JSON.parse(localStorage.getItem(dismissedKey) || '[]'); }
    catch (_) { return []; }
  }
  async function acknowledge(token, ids) {
    const response = await fetch(endpoint, {
      method: 'POST', cache: 'no-store',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids }),
    });
    if (!response.ok) throw Error('Acknowledgement failed');
  }
  async function showNative(batch, token) {
    if (!window.APlusNativeStaffAvailable) return false;
    const message = batch.notifications.map(item => [
      item.title, item.body, new Date(item.created_at).toLocaleString('de-DE', { timeZone: 'Europe/Berlin' }),
    ].join('\n')).join('\n\n');
    let result;
    try { result = await window.APlusNativeStaff.showPushSummary({ title: nativeSummaryTitle, message }); }
    catch (_) { return false; }
    if (!result?.closed || token !== auth()) return Boolean(result?.closed);
    const closed = [...dismissedIds(), batch.id];
    localStorage.setItem(dismissedKey, JSON.stringify(closed));
    try {
      await acknowledge(token, [batch.id]);
      localStorage.setItem(dismissedKey, JSON.stringify(closed.filter(id => id !== batch.id)));
    } catch (_) { /* Retry acknowledgement on the next launch or resume. */ }
    return true;
  }
  function show(batch) {
    if (!batch) { clear(); return; }
    if (displayedId === batch.id) return;
    clear();
    displayedId = batch.id;
    const notices = batch.notifications;
    overlay = node('div');
    overlay.setAttribute('role','dialog'); overlay.setAttribute('aria-modal','true');
    overlay.setAttribute('aria-label','Neue Benachrichtigungen');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483001;background:#29261f99;display:grid;place-items:center;padding:20px;';
    const panel = node('section');
    panel.style.cssText = 'box-sizing:border-box;width:100%;max-width:460px;max-height:78dvh;overflow:auto;background:#fff;color:#29261f;border-radius:20px;padding:20px;box-shadow:0 16px 48px #0004;font:15px system-ui;';
    panel.append(node('h2','Neue Benachrichtigungen'),node('p',notices.length+' Ereignisse im Überblick'));
    notices.forEach(item => {
      const row = node('article'); row.style.cssText='padding:12px 0;border-top:1px solid #e8dfd3;';
      const body = node('p',item.body); body.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;margin:5px 0;';
      row.append(node('strong',item.title),body,node('small',new Date(item.created_at).toLocaleString('de-DE',{timeZone:'Europe/Berlin'})));
      panel.append(row);
    });
    const error = node('p'); error.setAttribute('role','alert'); panel.append(error);
    const close = node('button','Schließen'); close.type='button';
    close.style.cssText='width:100%;border:0;border-radius:12px;background:#29261f;color:white;padding:13px;font-weight:650;';
    close.onclick = async () => {
      if (saving) return;
      const token = auth();
      const ids = [batch.id];
      revision++;
      saving = true;
      close.disabled = true;
      try {
        await acknowledge(token, ids);
        if (token === auth()) clear();
      } catch (_) { error.textContent='Bitte erneut versuchen.'; }
      finally { saving=false; close.disabled=false; void sync(); }
    };
    panel.append(close); overlay.append(panel); document.body.append(overlay);
  }
  async function sync() {
    const token = auth();
    if (token !== lastAuth) { lastAuth=token; clear(); }
    if (!token || loading || saving || document.hidden) return;
    const requestedRevision = revision;
    loading=true;
    try {
      const response=await fetch(endpoint,{cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/json'}});
      if (!response.ok) return;
      const data=await response.json();
      if (token !== auth() || requestedRevision !== revision || !Array.isArray(data.batches)) return;
      const dismissed = dismissedIds();
      const pendingAcknowledgements = data.batches.filter(batch => dismissed.includes(batch.id)).map(batch => batch.id);
      if (pendingAcknowledgements.length) {
        try {
          await acknowledge(token, pendingAcknowledgements);
          localStorage.setItem(dismissedKey, JSON.stringify(dismissed.filter(id => !pendingAcknowledgements.includes(id))));
        } catch (_) { /* Closed batches stay hidden while acknowledgement is retried. */ }
      }
      for (const batch of data.batches.filter(item => !dismissed.includes(item.id))) {
        if (token !== auth() || requestedRevision !== revision) return;
        if (!await showNative(batch, token)) {
          if (token === auth() && requestedRevision === revision) show(batch);
          return;
        }
        clear();
      }
      clear();
    } catch (_) {} finally {
      loading = false;
      if (requestedRevision !== revision || token !== auth()) void sync();
    }
  }
  ['focus','pageshow','aplus-push-summary-refresh'].forEach(event=>window.addEventListener(event,sync));
  document.addEventListener('visibilitychange',sync);
  window.Capacitor?.Plugins?.App?.addListener?.('appStateChange', state=>{if(state.isActive) void sync();});
  setInterval(()=>{if(auth()!==lastAuth) void sync();},1000);
  void sync();
})();
