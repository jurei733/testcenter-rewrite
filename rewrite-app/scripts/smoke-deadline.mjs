// A losing timeout must not keep a successful smoke process alive, or fire
// cleanup against an already closed resource while another scenario runs.
export async function raceWithSmokeDeadline(work, milliseconds, onTimeout) {
  let timer;
  try {
    return await Promise.race([work, new Promise((resolve, reject) => {
      timer = setTimeout(() => {
        try { resolve(onTimeout()); } catch (error) { reject(error); }
      }, milliseconds);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

// Playwright's action timeout does not bound a Promise returned from
// page.evaluate. Keep this deadline in Node even if the renderer stops painting.
export async function waitForViewportPaint(page, milliseconds = 15000) {
  const {width, height} = page.viewportSize();
  await raceWithSmokeDeadline(page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  }), milliseconds, () => {
    throw Error(`Timed out waiting for fonts and two frames at ${width} × ${height}`);
  });
}
