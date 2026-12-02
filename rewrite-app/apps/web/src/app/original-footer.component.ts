import { Component, inject, input } from "@angular/core";
import { MatButton } from "@angular/material/button";
import { RouterLink } from "@angular/router";
import { AppShellFacade } from "./app-shell.facade";
import { parseJsonDocument, readStringValue } from "./rewrite-app-shell.readers";

// Adapted from IQB Testcenter 19's footer. See ORIGINAL-UI-LICENSE.txt.
@Component({
  selector: "app-original-footer",
  standalone: true,
  imports: [MatButton, RouterLink],
  template: `
    @let displayedVersion = version;
    <footer id="originalApplicationFooter" [class.compact-short-version]="compactShortVersion() && displayedVersion === 'Rewrite'">
      <div class="version-label">Version {{ displayedVersion }}</div>
      <nav aria-label="Öffentliche Informationen" class="all-buttons">
        <a matButton id="applicationAccessibilityNoticeLink" [routerLink]="noticePrefix() + '/accessibility'">Barrierefreiheit</a>
        <a matButton id="applicationPrivacyNoticeLink" [routerLink]="noticePrefix() + '/privacy'">Datenschutz</a>
        <a matButton id="applicationLegalNoticeLink" [routerLink]="noticePrefix() + '/legal-notice'">Impressum</a>
      </nav>
    </footer>
  `,
  styles: [`
    :host { display: block; flex: 0 0 auto; }
    footer { padding: 16px; box-sizing: content-box; color: var(--mat-sys-on-surface); background: var(--theme-gray-05, #F4F2F2);
      display: flex; flex-flow: row wrap; justify-content: space-between; row-gap: 12px;
      font-family: 'Nunito Sans', sans-serif; font-size: 16px; }
    /* Keep the compact row when the version and links fit side by side. */
    .all-buttons { display: flex; flex-direction: row; justify-content: space-around;
      align-items: center; height: 24px; }

    @media (390px <= width <= 600px) {
      footer.compact-short-version {
        height: 24px;
        flex-wrap: nowrap;
      }

      footer.compact-short-version .version-label {
        align-self: center;
        min-block-size: 100%;
      }
    }

    @media (width < 390px) {
      footer {
        flex-direction: column;
        flex-wrap: nowrap;
        gap: 4px;
        padding: 8px 12px 12px;
      }

      .version-label {
        overflow-wrap: anywhere;
      }

      .all-buttons {
        height: auto;
        justify-content: flex-start;
        flex-wrap: wrap;
      }

      .all-buttons a {
        min-width: 0;
        padding-inline: 8px;
      }
    }
  `],
  styleUrl: "./original-login-theme.scss"
})
export class OriginalFooterComponent {
  readonly app = inject(AppShellFacade);
  readonly noticePrefix = input<'' | '/native-info'>('');
  readonly compactShortVersion = input(false);

  get version(): string {
    const build = readStringValue(parseJsonDocument(this.app.ops.runtimeHealthView),
      ["manifest", "build", "commitSha"]);
    // Do not advertise the reference application's release as this build's version.
    return build ? `Rewrite (${build.slice(0, 12)})` : "Rewrite";
  }
}
