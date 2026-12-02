export function frontendBuildReference(): string | undefined {
  const entry = document.querySelector('script[type="module"][src^="main-"]')?.getAttribute("src");
  return /^(main-[A-Z0-9]{8})\.js$/.exec(entry ?? "")?.[1];
}
