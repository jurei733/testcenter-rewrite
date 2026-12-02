import {
  BUG_REPORT_MAX_REPORT_LENGTH, buildBugReportText, redactBugReportText
} from '@testcenter-rewrite-app/contracts';
import type { AppError } from './app.interfaces';

const paths = /(?:https?:\/\/|file:\/\/|(?<![\w<])(?:[a-z]:[\\/]|\/))[^\s<>"'()]+/gi;
const bundleLocation = /^\/app\/((?:main|chunk|polyfills)-[A-Z0-9]{8}\.js:\d+:\d+)$/;

export function redactRunDiagnostic(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  if (value.length > BUG_REPORT_MAX_REPORT_LENGTH) return '[Diagnosetext zu lang]';
  const withoutPrivatePaths = value.replace(paths, path => {
    // Keep coordinates in the installed frontend for stack diagnosis.
    if (path.startsWith(window.location.origin + '/app/')) {
      const bundle = bundleLocation.exec(new URL(path).pathname);
      if (bundle) return bundle[1];
    }
    return '[Pfad entfernt]';
  });
  return redactBugReportText(withoutPrivatePaths).slice(0, limit);
}

export function nativeRunReportUrl(): string {
  const { origin, pathname } = window.location;
  const child = pathname.split('/')[4];
  const route = '/app/native-test/[test]' + (child === 'u' ? '/u/[unit]' : child === 'status' ? '/status' : '');
  return origin + route;
}

export function buildNativeRunBugReport(
  error: Pick<AppError, 'label' | 'description' | 'stack'>,
  errorId: string, receivedAt: number, url: string, previousErrors: string[]
): string {
  const entry = document.querySelector('script[type="module"][src^="main-"]')?.getAttribute('src');
  const buildRef = /^(main-[A-Z0-9]{8})\.js$/.exec(entry ?? '')?.[1];
  return buildBugReportText({
    errorId,
    label: error.label,
    message: error.description,
    timestamp: new Date(receivedAt).toISOString(),
    url,
    userAgent: navigator.userAgent.slice(0, 512),
    buildRef,
    stack: error.stack,
    previousErrors
  });
}
