import { ChangeDetectionStrategy, Component, computed, input, linkedSignal, output } from "@angular/core";
import { MatButton } from "@angular/material/button";
import type { PublicAdminUser, UpdateAdminUserRequest } from "@testcenter-rewrite-app/contracts";
import { checkAccountTexts, sameAccountTexts } from "./admin-account-texts";

export type ProfileChanges = Pick<UpdateAdminUserRequest, "displayName" | "customTexts">;

@Component({
  selector: "app-native-delegated-profile",
  imports: [MatButton],
  templateUrl: "./native-delegated-profile.component.html",
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    details { margin-block: 0.75rem; }
    summary { cursor: pointer; }
    form, label, .entry { display: grid; gap: 0.5rem; min-width: 0; }
    form { margin-block: 0.75rem; }
    h4, p { margin: 0; }
    input, textarea { box-sizing: border-box; width: 100%; padding: 0.5rem; font: inherit; }
    .entry { border-top: 1px solid var(--mat-sys-outline-variant); padding-block-start: 0.5rem; }
    .entry label + label { gap: 0.25rem; }
    .buttons { display: flex; flex-wrap: wrap; gap: 0.5rem; }
    button { justify-self: start; max-width: 100%; white-space: normal; }
    .error { color: var(--mat-sys-error); }
  `
})
export class NativeDelegatedProfileComponent {
  readonly account = input.required<PublicAdminUser>();
  readonly busy = input.required<boolean>();
  readonly submitted = output<ProfileChanges>();
  readonly displayName = linkedSignal(() => this.account().displayName);
  private nextId = 0;
  readonly rows = linkedSignal(() => Object.entries(this.account().customTexts)
    .map(([key, text]) => ({ id: this.nextId++, key, text })));
  readonly validation = computed(() => checkAccountTexts(this.rows().map(row => [row.key, row.text])));
  readonly changes = computed<ProfileChanges | null>(() => {
    const name = this.displayName().trim();
    const values = this.validation().texts;
    if (!name || !values) return null;
    const patch: ProfileChanges = {};
    if (name !== this.account().displayName) patch.displayName = name;
    if (!sameAccountTexts(values, this.account().customTexts)) patch.customTexts = values;
    return Object.keys(patch).length ? patch : null;
  });

  add(): void {
    if (this.busy() || this.rows().length >= 250) return;
    this.rows.update(rows => [...rows, { id: this.nextId++, key: "", text: "" }]);
  }

  edit(id: number, field: "key" | "text", value: string): void {
    this.rows.update(rows => rows.map(row => row.id === id ? { ...row, [field]: value } : row));
  }

  remove(id: number): void {
    this.rows.update(rows => rows.filter(row => row.id !== id));
  }

  save(event: SubmitEvent): void {
    event.preventDefault();
    const changes = this.changes();
    if (!this.busy() && changes) this.submitted.emit(changes);
  }
}
