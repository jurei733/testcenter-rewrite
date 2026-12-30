// Playwright serializes the render callback into the embedded document.
// The in-process fixture supplies its own animation-frame scheduler.
export function createControllerInput(page, requestAnimationFrame = globalThis.requestAnimationFrame) {
  const checkOriginalControllerRadio = async frame => {
    // Complete a real viewport render of the opaque frame before native input.
    // Chrome can target its owner when check() combines an off-screen scroll
    // and immediate radio click. Keep the checked-state assertion unchanged.
    await page.locator("#participantVeronaPlayerFrame").scrollIntoViewIfNeeded();
    await page.locator("#participantVeronaPlayerFrame").screenshot();
    // Painting the owner does not ensure that its embedded document has had
    // a render opportunity. Keep the first native click inside the child;
    // no input retry, forced action or DOM-dispatched event is used.
    let childPaintTimer;
    try {
      await Promise.race([
        frame.locator('[data-cy="TestController-radio1-Aufg1"]').evaluate(
          () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))
        ),
        new Promise((_, reject) => {
          childPaintTimer = setTimeout(() => reject(
            new Error("Original Player did not render before native radio input.")
          ), 2_000);
        })
      ]);
    } finally { clearTimeout(childPaintTimer); }
    await frame
      .locator('[data-cy="TestController-radio1-Aufg1"]')
      .check();
  };
  const completeOriginalControllerUnit = async frame => {
    await checkOriginalControllerRadio(frame);
    await frame.locator("#next-page").click();
    await frame
      .getByText("Presentation complete", { exact: true })
      .waitFor({ timeout: 15_000 });
  };
  return { checkOriginalControllerRadio, completeOriginalControllerUnit };
}
