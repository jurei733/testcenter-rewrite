import type { RecordCollectionItem } from "./record-collection";
import type { SummaryCard } from "./rewrite-app-shell.types";
import type { ShellWorkspaceState, ShellRuntimeState } from "./rewrite-app-shell.state";
import { parseJsonDocument } from "./rewrite-app-shell.readers";
import { buildParticipantEntryUrl } from "./participant-session-links";

export type RuntimeEntryLink = {
  loginKey: string;
  groupKey: string;
  bookletKey: string;
  displayName?: string;
  url: string;
};

type EntrySource = {
  loginKey: string;
  groupKey: string;
  bookletKey?: string | null;
  displayName?: string | null;
};

export function runtimeEntryUrl(
  tenantKey: string,
  workspaceKey: string,
  link: Omit<RuntimeEntryLink, "url">
): string {
  return buildParticipantEntryUrl({
    tenantKey,
    workspaceKey: workspaceKey || "demo-workspace",
    loginKey: link.loginKey,
    groupKey: link.groupKey,
    bookletKey: link.bookletKey
  });
}

export function createRuntimeEntryLink(
  tenantKey: string,
  workspaceKey: string,
  entry: EntrySource
): RuntimeEntryLink {
  const link = {
    loginKey: entry.loginKey,
    groupKey: entry.groupKey,
    bookletKey: entry.bookletKey ?? "",
    displayName: entry.displayName ?? ""
  };
  return { ...link, url: runtimeEntryUrl(tenantKey, workspaceKey, link) };
}

export function parseEntryLinks(view: string): RuntimeEntryLink[] {
  const payload = parseJsonDocument<{ links: RuntimeEntryLink[] }>(view);
  return Array.isArray(payload?.links) ? payload.links : [];
}

export function entryLinkItems(
  links: RuntimeEntryLink[],
  runtime: Pick<ShellRuntimeState, "loginKey">
): RecordCollectionItem[] {
  return links.map(link => ({
    headline: link.displayName || link.loginKey,
    subline: link.displayName ? link.loginKey : link.url,
    badges: [link.groupKey, link.bookletKey || "default booklet"],
    rows: [
      { label: "Login", value: link.loginKey },
      { label: "Group", value: link.groupKey },
      { label: "Booklet", value: link.bookletKey || "active release default" },
      { label: "Display Name", value: link.displayName || "none" },
      { label: "URL", value: link.url, href: link.url }
    ],
    selected: runtime.loginKey.trim() === link.loginKey,
    actionLabel: "Use Entry Link",
    actionPayload: {
      loginKey: link.loginKey,
      groupKey: link.groupKey,
      bookletKey: link.bookletKey,
      displayName: link.displayName ?? ""
    },
    actions: [
      {
        label: "Open Participant Entry",
        payload: {
          loginKey: link.loginKey,
          groupKey: link.groupKey,
          bookletKey: link.bookletKey,
          displayName: link.displayName ?? "",
          url: link.url
        }
      }
    ]
  }));

}

export function entryLinkCards(
  links: RuntimeEntryLink[],
  workspace: Pick<ShellWorkspaceState, "tenantKey" | "workspaceKey">
): SummaryCard[] {
  const explicitBookletCount = links.filter(link => link.bookletKey.trim()).length;
  const defaultBookletCount = Math.max(links.length - explicitBookletCount, 0);
  const tenantKey = workspace.tenantKey.trim();
  const workspaceKey = workspace.workspaceKey.trim();

  return [
    {
      label: "Entry Links",
      headline: String(links.length),
      detail:
        links.length > 0
          ? "Participant start links are generated for this workspace."
          : "Generate links from roster rows or saved roster entries."
    },
    {
      label: "Scope",
      headline: workspaceKey || "No workspace",
      detail: tenantKey || "No tenant selected"
    },
    {
      label: "Booklets",
      headline: `${explicitBookletCount} explicit`,
      detail:
        defaultBookletCount > 0
          ? `${defaultBookletCount} use the active release default.`
          : "Every link carries an explicit booklet key."
    },
    {
      label: "CSV",
      headline: links.length > 0 ? "Ready" : "Not ready",
      detail:
        links.length > 0
          ? "Preview and download contain the current link set."
          : "CSV export will be populated after link generation."
    }
  ];

}

export function createEntryLinksCsv(links: RuntimeEntryLink[]): string {
  const rows = [
    ["loginKey", "groupKey", "bookletKey", "url", "displayName"],
    ...links.map(link => [
      link.loginKey,
      link.groupKey,
      link.bookletKey,
      link.url,
      link.displayName ?? ""
    ])
  ];
  return rows.map(row => row.map(escapeCsvValue).join(",")).join("\n");
}

function escapeCsvValue(value: string): string {
  return `"${value.replace(/"/g, "\"\"")}"`;
}
