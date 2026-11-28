export function copyBugReportText(text: string): Promise<void> {
  return navigator.clipboard.writeText(text);
}

export function downloadBugReportText(text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "bug-report.txt";
  link.click();
  URL.revokeObjectURL(url);
}
