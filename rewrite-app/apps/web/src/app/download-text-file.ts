export function downloadTextFile(input: {
  filename: string;
  mediaType: string;
  text: string;
  signal?: AbortSignal;
}): void {
  const blob = new Blob([input.text], { type: input.mediaType });
  downloadBlobFile({
    filename: input.filename,
    blob,
    signal: input.signal
  });
}

export function downloadBlobFile(input: {
  filename: string;
  blob: Blob;
  signal?: AbortSignal;
}): void {
  if (input.signal?.aborted) return;
  const url = URL.createObjectURL(input.blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = input.filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  // Keep both the anchor and its object URL alive while the browser processes
  // the synthetic navigation. Under load Chromium can defer the blob download
  // beyond the current task, so immediate removal still cancels it.
  const cleanup = () => {
    link.remove();
    URL.revokeObjectURL(url);
    clearTimeout(timer);
    input.signal?.removeEventListener("abort", cleanup);
  };
  const timer = setTimeout(cleanup, 60_000);
  input.signal?.addEventListener("abort", cleanup, { once: true });
  link.click();
}

export function downloadDataUrlFile(input: {
  filename: string;
  dataUrl: string;
}): boolean {
  const match = input.dataUrl.match(/^data:([^,]*?)(;base64)?,([\s\S]*)$/);
  if (!match) {
    return false;
  }

  const mediaType = match[1] || "application/octet-stream";
  const isBase64 = Boolean(match[2]);
  const payload = match[3] ?? "";
  const bytes = isBase64
    ? Uint8Array.from(atob(payload.replace(/\s+/g, "")), character =>
        character.charCodeAt(0)
      )
    : new TextEncoder().encode(decodeURIComponent(payload));

  downloadBlobFile({
    filename: input.filename,
    blob: new Blob([bytes], { type: mediaType })
  });
  return true;
}
