// The pinned 19.0 UI predates loginMode and the split monitor identity fields.
// Request the same published API representation on both sides of its pixel comparison.
export async function useOriginal19Protocol(context, origin) {
  await context.route(url => url.origin === origin &&
    (url.pathname === '/session' || url.pathname.startsWith('/session/') ||
     url.pathname.endsWith('/test-sessions')), async route => {
    const headers = await route.request().allHeaders();
    delete headers['x-testcenter-client-version'];
    await route.fallback({headers});
  });
}
