// During a deliberate network cut WebKit may report the same failed
// write as a request failure and as a diagnostic on the document.
// Reconcile both event orders, within this one interruption only.
export function observeOfflineErrors(page, browserName) {
  const errors = [];
  let outage;
  page.on('pageerror', error => (outage?.diagnostics ?? errors).push(error));
  page.on('requestfailed', request => {
    if (!outage || outage.writes.get(request.url()) !== request.method()) return;
    const url = new URL(request.url());
    outage.messages.push('/' + url.host + url.pathname + ' due to access control checks.');
  });
  return {
    errors,
    begin(id) {
      if (browserName !== 'webkit') return;
      const unit = new URL('/test/' + id + '/unit/result/', page.url());
      outage = {
        writes: new Map([[unit.href + 'response', 'PUT'], [unit.href + 'state', 'PATCH']]),
        messages: [],
        diagnostics: []
      };
    },
    end() {
      if (!outage) return;
      for (const error of outage.diagnostics) {
        const match = outage.messages.indexOf(error.message);
        if (match < 0 || error.name !== 'Fetch API cannot load http') errors.push(error);
        else outage.messages.splice(match, 1);
      }
      outage = undefined;
    }
  };
}
