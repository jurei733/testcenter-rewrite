import {NativeMonitorSessionService} from '../../../native-session.service';
import {NativeMonitorEntriesView} from '../../../native-monitor-entries.pipe';
import {FormsModule} from '@angular/forms';
import {MatDialogTitle,MatDialogContent,MatDialogActions,MatDialogClose} from '@angular/material/dialog';
import {MatFormField,MatLabel} from '@angular/material/form-field';
import {MatInput} from '@angular/material/input';
import {MatSelect,MatOption,MAT_SELECT_CONFIG} from '@angular/material/select';
import {MatSlideToggle} from '@angular/material/slide-toggle';
import {MatAutocomplete,MatAutocompleteTrigger} from '@angular/material/autocomplete';
import {NativeMonitorIconComponent as MatIcon} from '../../../native-monitor-icon.component';
import {MatButton} from '@angular/material/button';
import {CustomtextPipe,AlertComponent} from '../../../shared/shared.module';
import {
  Component, inject, type OnInit
} from '@angular/core';
import { MAT_DIALOG_DATA } from '@angular/material/dialog';
import {
  isBooklet,
  type TestSessionFilter,
  type TestSessionFilterTarget,
  testSessionFilterTargets,
  testSessionFilterTargetLists,
  testSessionFilterTypeLists,
  testSessionFilterTypes,
  isTestSessionFilter,
  isAdvancedTestSessionFilterTarget,
  isAdvancedTestSessionFilterType,
  type TestSessionFilterSubValueSelect
} from '../../group-monitor.interfaces';
import { superStates } from '../../test-session/super-states';
import { CustomtextService, TestMode } from '../../../shared/shared.module';
import { TestSessionManager } from '../../test-session-manager/test-session-manager.service';

@Component({
  templateUrl: './add-filter-dialog.component.html',
  styleUrls: [
    'add-filter-dialog.component.css'
  ],
  standalone: true,
  providers: [{provide: MAT_SELECT_CONFIG, useFactory: () => ({...inject(MAT_SELECT_CONFIG, {skipSelf: true, optional: true}), overlayPanelClass: 'original-native-monitor-filter-options'})}],
  imports: [FormsModule, MatDialogTitle, MatDialogContent, MatDialogActions, MatDialogClose, MatFormField, MatLabel, MatInput, MatSelect, MatOption, MatSlideToggle, MatAutocomplete, MatAutocompleteTrigger, MatIcon, MatButton, AlertComponent]
})
export class AddFilterDialogComponent implements OnInit {
  private readonly splitIdentity = inject(NativeMonitorSessionService).hasSplitMonitorIdentity;
  readonly entries = new NativeMonitorEntriesView().transform;
  private readonly nativeText = new CustomtextPipe(inject(CustomtextService));
  readonly customtext = this.nativeText.transform.bind(this.nativeText);

  constructor(
    public tsm: TestSessionManager,
    private cts: CustomtextService,
  ) {
    const data=inject<TestSessionFilter>(MAT_DIALOG_DATA);
    if (data && isTestSessionFilter(data)) {
      this.originalId = data.id;
      // XML equality filters have a scalar value. The activity control
      // selects multiple states and must edit a private copy on every open.
      const value = Array.isArray(data.value) ? [...data.value] :
        data.target === 'state' && data.type === 'equal' ? [data.value] : data.value;
      this.filter = { ...data, value };
    }
  }

  filter: TestSessionFilter = {
    id: '',
    label: '',
    target: this.splitIdentity ? 'loginName' : 'personLabel',
    value: '',
    not: false,
    type: 'equal'
  };

  readonly targets = {
    basic: testSessionFilterTargetLists.basic,
    all: this.splitIdentity ? testSessionFilterTargets : [
      'bookletLabel', 'personLabel', ...testSessionFilterTargets.filter(target =>
        !['bookletLabel', 'personLabel', 'loginName', 'code'].includes(target))
    ] as readonly TestSessionFilterTarget[]
  };

  readonly filterTypes = {
    basic: testSessionFilterTypeLists.basic,
    all: testSessionFilterTypes
  };

  readonly superStates = superStates;

  readonly lists: { [key in TestSessionFilterTarget]: string[] } = {
    blockId: [],
    blockLabel: [],
    bookletLabel: [],
    bookletId: [],
    bookletSpecies: [],
    groupName: [],
    loginName: [],
    code: [],
    mode: [],
    personLabel: [],
    state: [],
    testState: [],
    unitLabel: [],
    unitId: [],
    bookletStates: []
  };

  readonly subValueLists:
  Partial<{ [field in TestSessionFilterTarget] : { [value: string] : TestSessionFilterSubValueSelect } }> =
      { bookletStates: {} };

  isValid: boolean = true;
  advancedMode: boolean = false;
  originalId: string | undefined;

  ngOnInit(): void {
    const pushUnique = <T>(arr: T[], item: T): void => {
      if (item && !arr.includes(item)) arr.push(item);
    };
    this.tsm.sessions
      .forEach(session => {
        pushUnique(this.lists.loginName, session.data.loginName ?? '');
        pushUnique(this.lists.code, session.data.code ?? '');
        pushUnique(this.lists.groupName, session.data.groupName);
        pushUnique(this.lists.bookletId, session.data.bookletName || '');
        pushUnique(this.lists.blockId, session.current?.ancestor?.blockId || '');
        pushUnique(this.lists.blockLabel, session.current?.ancestor?.blockId || '');
        pushUnique(this.lists.bookletSpecies, session.booklet.species || '');
        pushUnique(this.lists.unitId, session.current?.unit?.id || '');
        pushUnique(this.lists.unitLabel, session.current?.unit?.label || '');
        if (!isBooklet(session.booklet)) return;
        pushUnique(this.lists.bookletLabel, session.booklet.metadata.label);
        Object.entries(session.booklet.states)
          .forEach(([stateId, state]) => {
            pushUnique(this.lists.bookletStates, stateId);
            if (!this.subValueLists.bookletStates) return;
            this.subValueLists.bookletStates[stateId] = {
              id: stateId,
              label: state.label, //!
              options: { ...state.options }
            };
          });
      });

    this.lists.mode = Object.keys(TestMode.modes).map(mode => mode.toLowerCase());
  }

  targetLabel(target: TestSessionFilterTarget): string {
    if (!this.splitIdentity && target === 'personLabel') return this.cts.getCustomText('gm_col_personLabel', 'Teilnehmer')!;
    return this.cts.getCustomText('gm_filter_target_' + target) || this.cts.getCustomText('gm_col_' + target) || target;
  }

  validate(): void {
    this.isValid = true;
    if (typeof this.filter.value !== 'string') {
      this.isValid = false;
      return;
    }
    if (this.filter.type === 'regex') {
      try {
        // eslint-disable-next-line no-new
        new RegExp(this.filter.value);
      } catch (e) {
        this.isValid = false;
      }
    }
  }

  updateFilterId(): void {
    if (['state'].includes(this.filter.target) && !this.isStringArray(this.filter.value)) {
      this.filter.value = [];
    }
    if (!['bookletStates', 'testState'].includes(this.filter.target)) {
      this.filter.subValue = undefined;
    }
    const newId = [
      this.filter.target,
      this.filter.not ? 'not_' : '',
      this.filter.type,
      ...(this.isStringArray(this.filter.value) ? this.filter.value : [this.filter.value]),
      this.filter.subValue
    ]
      .filter(t => !!t)
      .join('_');
    this.filter.id = this.originalId || newId;

    const label = {
      target: this.targetLabel(this.filter.target),
      type: this.cts.getCustomText(`gm_filter_type_${this.filter.type}`) || this.filter.type,
      not: this.filter.not ? (this.cts.getCustomText('gm_filter_not') ?? 'not') : '',
      value: '',
      subValue: ''
    };
    if (this.isStringArray(this.filter.value)) {
      label.value = this.filter.value.join(', ');
    } else if (this.filter.subValue) {
      label.value = this.subValueLists?.[this.filter.target]?.[this.filter.value]?.label || this.filter.value;
      label.subValue =
        this.subValueLists?.[this.filter.target]?.[this.filter.value]?.options[this.filter.subValue]?.label ||
          this.filter.subValue;
    } else {
      label.value = this.filter.value;
    }
    this.filter.label = (
      this.filter.subValue ?
        [label.target, label.value, label.type, label.not, label.subValue] :
        [label.target, label.type, label.not, label.value]
    )
      .filter(a => !!a)
      .join(' ');
  }

  protected readonly isAdvancedTestSessionFilterTarget = (target: TestSessionFilterTarget) =>
    (this.splitIdentity || target !== 'personLabel') && isAdvancedTestSessionFilterTarget(target);
  protected readonly isAdvancedTestSessionFilterType = isAdvancedTestSessionFilterType;

  // eslint-disable-next-line class-methods-use-this
  protected readonly isStringArray = (s : string | string[]): s is string[] => Array.isArray(s);
}
