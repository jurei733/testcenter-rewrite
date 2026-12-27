import {
  ChangeDetectorRef, Component, DestroyRef, ElementRef, EventEmitter, Output, ViewChild, inject
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  FormControl, FormGroup, FormGroupDirective, ReactiveFormsModule, Validators
} from '@angular/forms';
import { CdkTextareaAutosize } from '@angular/cdk/text-field';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import { MatFormField, MatInput, MatLabel } from '@angular/material/input';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { NativeOwnedSnackBar as MatSnackBar } from '../../../native-owned-overlays';
import { MatTooltip } from '@angular/material/tooltip';
import { EMPTY, finalize, switchMap } from 'rxjs';
import { MainDataService } from '../../../shared/services/maindata/maindata.service';
import { MessageService } from '../../../shared/services/message.service';
import { AppError } from '../../../app.interfaces';
import { TestControllerService } from '../../services/test-controller.service';
import { BackendService } from '../../services/backend.service';
import { UserAgentService } from '../../../shared/shared.module';
import { isUnitReview, type Review } from '../../interfaces/test-controller.interfaces';

@Component({
  selector: 'tc-review-form',
  imports: [
    ReactiveFormsModule,
    MatFormField,
    MatButton,
    MatRadioGroup,
    MatInput,
    MatRadioButton,
    CdkTextareaAutosize,
    MatLabel,
    MatTooltip,
    MatCheckbox
  ],
  templateUrl: './review-form.component.html',
  styleUrl: './review-form.component.css'
})
export class ReviewFormComponent {
  @Output() delete = new EventEmitter<void>();
  @Output() close = new EventEmitter<void>();
  @ViewChild(FormGroupDirective) private formDir!: FormGroupDirective;
  @ViewChild('fields') private fields!: ElementRef<HTMLDivElement>;
  @ViewChild('reviewer') private reviewer!: ElementRef<HTMLInputElement>;
  private readonly destroyRef = inject(DestroyRef);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private deletingReview = false;
  private draftVersion = 0;

  reviewForm: FormGroup;
  isEditMode = false;
  editedReview?: Review;
  isUnitTarget?: boolean;

  bookletname?: string;
  unitTitle?: string;
  unitAlias?: string;

  REVIEW_FORM_DEFAULTS = {
    target: 'unit',
    targetLabel: '',
    priority: 0,
    entry: '',
    reviewer: undefined
  };

  constructor(private tcs: TestControllerService, private mainDataService: MainDataService,
              private backendService: BackendService, private snackBar: MatSnackBar,
              private messageService: MessageService) {
    const authData = this.mainDataService.getAuthData();
    if (!authData) {
      throw new AppError({ description: '', label: 'Nicht Angemeldet!' }); // TODO necessary?!
    }
    this.bookletname = this.tcs.booklet?.metadata.label;
    this.updateUnitRefs();
    this.reviewForm = new FormGroup({
      target: new FormControl(this.REVIEW_FORM_DEFAULTS.target, Validators.required),
      targetLabel: new FormControl(this.REVIEW_FORM_DEFAULTS.targetLabel),
      priority: new FormControl(this.REVIEW_FORM_DEFAULTS.priority),
      tech: new FormControl(),
      content: new FormControl(),
      design: new FormControl(),
      entry: new FormControl(this.REVIEW_FORM_DEFAULTS.entry, Validators.required),
      reviewer: new FormControl(this.REVIEW_FORM_DEFAULTS.reviewer)
    });
  }

  showFirstField(): void {
    // Keep scrolling local to the form. The drawer and the Player behind
    // it must stay in place when focus returns to the reviewer.
    this.fields.nativeElement.scrollTop = 0;
  }

  focusReviewer(): void {
    this.showFirstField();
    this.reviewer.nativeElement.focus({preventScroll: true});
  }

  updateUnitRefs(): void {
    this.unitTitle = this.tcs.currentUnit?.label;
    this.unitAlias = this.tcs.currentUnit?.alias;
  }

  private updateFormData(existingReview: Review): void {
    this.reviewForm.patchValue({
      target: isUnitReview(existingReview) ? (existingReview.pagelabel ? 'task' : 'unit') : 'booklet',
      reviewer: existingReview.reviewer,
      targetLabel: isUnitReview(existingReview) ? existingReview.pagelabel : this.REVIEW_FORM_DEFAULTS.targetLabel,
      priority: existingReview.priority,
      tech: existingReview.categories.includes('tech'),
      content: existingReview.categories.includes('content'),
      design: existingReview.categories.includes('design'),
      entry: existingReview.entry
    });
  }

  private resetDraft(values: Record<string, unknown> = {}): void {
    // The browser checks a radio immediately. If the author saves or starts
    // another comment before the next render, Angular still remembers it
    // as unchecked and can skip clearing the native input on reset.
    this.changeDetector.detectChanges();
    this.formDir.resetForm({...this.REVIEW_FORM_DEFAULTS, ...values});
  }

  newReview(): void {
    this.draftVersion++;
    this.showFirstField();
    this.updateUnitRefs();
    this.isEditMode = false;
    this.editedReview = undefined;
    this.resetDraft();
  }

  editReview(review: Review) {
    this.draftVersion++;
    this.updateFormData(review);
    this.isEditMode = true;
    this.isUnitTarget = isUnitReview(review);
    this.editedReview = review;
  }

  saveReview(): void {
    if (this.reviewForm.invalid || !this.reviewForm.dirty) return;
    const result = this.reviewForm.value;
    const { testId, currentUnit } = this.tcs;
    const editing = this.editedReview;
    const unitAlias = result.target === 'unit' || result.target === 'task' ? this.unitAlias as string : null;
    const pageLabel = result.target === 'task' ? result.targetLabel : null;
    const categories = this.getSelectedCategories();
    const request = editing
      ? this.backendService.updateReview(
        testId, unitAlias, editing.id, result.priority, categories, result.entry, result.reviewer || null, pageLabel
      )
      : this.backendService.saveReview(
        testId, unitAlias, result.target === 'task' ? Number(currentUnit?.state.CURRENT_PAGE_ID) || null : null,
        pageLabel, result.priority, categories, result.entry, result.reviewer || null,
        UserAgentService.outputWithOs(), currentUnit?.id || ''
      );

    // The drawer can reopen while the previous request is still in flight.
    // Its receipt must never clear the next comment or change its target.
    const version = ++this.draftVersion;
    if (!editing) {
      this.resetDraft({
        reviewer: result.reviewer,
        target: result.target,
        targetLabel: result.targetLabel
      });
    }
    request.subscribe({
      next: () => {
        this.snackBar.open(editing ? 'Kommentar geändert' : 'Kommentar gespeichert', '', {
          duration: 5000,
          panelClass: ['snackbar-comment-saved']
        });
      },
      error: () => {
        if (!this.mainDataService.http.isCurrent || this.tcs.testId !== testId) return;
        const restore = !editing && !this.destroyRef.destroyed && this.draftVersion === version &&
          this.tcs.currentUnit === currentUnit && this.reviewForm.pristine;
        if (restore) {
          this.formDir.resetForm(result);
          this.reviewForm.markAsDirty();
        }
        // A lost receipt need not mean a lost write. Keep the current editor
        // intact and let the author check the list before submitting again.
        this.messageService.showInfoDialog({
          title: 'Speicherung nicht bestätigt',
          content: restore
            ? 'Der Kommentar steht wieder im Eingabefeld. Bitte prüfen Sie vor dem erneuten Speichern die Kommentarübersicht.'
            : `Bitte prüfen Sie in der Kommentarübersicht, ob dieser Text gespeichert wurde. „${result.entry}“`
        });
      }
    });
    this.close.emit();
  }

  getSelectedCategories(): string { // TODO wtf is this a string
    let selectedCategories = '';
    if (this.reviewForm.get('tech')?.value === true) {
      selectedCategories = ' tech';
    }
    if (this.reviewForm.get('design')?.value === true) {
      selectedCategories += ' design';
    }
    if (this.reviewForm.get('content')?.value === true) {
      selectedCategories += ' content';
    }
    return selectedCategories.trim();
  }

  protected deleteReview(): void {
    const review = this.editedReview;
    if (!review || this.deletingReview) return;
    const { testId, currentUnit } = this.tcs;
    const unitAlias = isUnitReview(review) ? this.unitAlias || null : null;
    const ownsEditor = () => this.mainDataService.http.isCurrent && this.tcs.testMode.canReview &&
      this.editedReview === review && this.tcs.testId === testId && this.tcs.currentUnit === currentUnit;
    this.deletingReview = true;
    this.messageService.showConfirmDialog({
      title: 'Kommentar löschen?',
      content: 'Diesen Kommentar endgültig löschen?',
      cancelText: 'Kommentar behalten',
      confirmText: 'Kommentar löschen'
    }).pipe(
      switchMap(accepted => accepted === true && ownsEditor() ?
        this.backendService.deleteReview(testId, unitAlias, review.id) : EMPTY),
      takeUntilDestroyed(this.destroyRef),
      finalize(() => { this.deletingReview = false; })
    ).subscribe(() => {
      if (!ownsEditor()) return;
      this.snackBar.open('Kommentar gelöscht', '', {
        duration: 5000,
        panelClass: ['snackbar-comment-deleted']
      });
      this.newReview();
      this.delete.emit();
    });
  }
}
