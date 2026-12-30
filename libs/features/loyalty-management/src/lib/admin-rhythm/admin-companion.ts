import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PipelineErrorCode } from '@creativo/domains/contracts/errors';
import { Callables } from '@creativo/domains/contracts/ports';
import { Tag } from '@creativo/domains/foundation/primitives';
import {
  CompanionAction,
  type CompanionCall,
  CompanionSettings,
  CompanionMode,
  CompanionStyle,
} from '@creativo/domains/loyalty/components';
import { GATEWAY_PORTS } from '@creativo/infrastructure/ports';
import {
  UiForegroundStyleDirective,
  UiIcon,
  UiTextDirective,
} from '@creativo/ui/foundations';
import {
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import { type UiCompanionLook, UiPassCompanion } from '@creativo/ui/loyalty';
import { UiButton } from '@creativo/ui/menus-and-actions';
import {
  UiAlert,
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
} from '@creativo/ui/presentation';
import { UiChoiceMenu, UiUnitField } from '@creativo/ui/selection-and-input';
import { AdminCompanionStage } from './admin-companion-stage';

const looks = {
  sleeping: CompanionStyle.Sleeping,
  awake: CompanionStyle.Awake,
  styled: CompanionStyle.Styled,
  dapper: CompanionStyle.Dapper,
  golden: CompanionStyle.Golden,
} as const satisfies Record<UiCompanionLook, CompanionStyle>;
const thresholds = ['awake', 'styled', 'dapper', 'golden'] as const;
type Threshold = (typeof thresholds)[number];

@Component({
  selector: 'lib-admin-companion',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './admin-companion.html',
  styleUrl: './admin-companion.css',
  imports: [
    AdminCompanionStage,
    TranslocoDirective,
    UiAlert,
    UiButton,
    UiChoiceMenu,
    UiForegroundStyleDirective,
    UiIcon,
    UiListGroup,
    UiListRow,
    UiModalSheet,
    UiNotice,
    UiPassCompanion,
    UiSectionFooter,
    UiSectionHeader,
    UiSheetActionBar,
    UiSheetHeadline,
    UiStack,
    UiTextDirective,
    UiUnitField,
  ],
})
export class AdminCompanion {
  private readonly call = inject(GATEWAY_PORTS).callableClient(
    Callables.ManageCompanion,
  );
  protected readonly mode = CompanionMode;
  protected readonly styles = looks;
  protected readonly looks = ['sleeping', ...thresholds] as const;
  protected readonly thresholds = thresholds;
  protected readonly open = signal(false);
  protected readonly closing = signal(false);
  protected readonly asking = signal(false);
  protected readonly saved = signal(false);
  protected readonly conflict = signal(false);
  protected readonly failed = signal(false);
  protected readonly reading = signal(false);
  readonly pending = signal(false);
  protected readonly busy = computed(() => this.pending() || this.reading());
  private readonly published = signal<CompanionCall.Settings | null>(null);
  protected readonly draft = signal<CompanionCall.Settings | null>(null);
  private readId = 0;

  protected readonly thresholdsChanged = computed(() => {
    const draft = this.draft();
    const saved = this.published();
    return (
      draft?.awake !== saved?.awake ||
      draft?.styled !== saved?.styled ||
      draft?.dapper !== saved?.dapper ||
      draft?.golden !== saved?.golden
    );
  });
  // A discarded draft stops blocking navigation immediately. Keep its rows
  // intact until the sheet is gone, including while the alert returns focus.
  readonly dirty = computed(() => !this.closing() && this.modified());
  protected readonly modified = computed(() => {
    const draft = this.draft();
    const saved = this.published();
    return (
      this.thresholdsChanged() ||
      draft?.companionMode !== saved?.companionMode ||
      draft?.fixedStyle !== saved?.fixedStyle
    );
  });
  protected readonly proposal = computed(() => {
    const draft = this.draft();
    if (!draft) return null;
    const input: CompanionCall.Publish = {
      ...draft,
      companionAction: CompanionAction.Publish,
    };
    return CompanionSettings.is(input) &&
      input.version < Number.MAX_SAFE_INTEGER
      ? input
      : null;
  });

  protected async inspect(): Promise<void> {
    if (this.busy() || this.closing()) return;
    const id = ++this.readId;
    this.open.set(true);
    this.reading.set(true);
    this.saved.set(false);
    this.failed.set(false);
    try {
      const result = await this.call({
        companionAction: CompanionAction.Inspect,
      });
      if (id !== this.readId) return;
      if (
        !result.ok ||
        result.value.companionAction !== CompanionAction.Inspect
      ) {
        this.failed.set(true);
        return;
      }
      this.published.set(result.value);
      this.draft.set(result.value);
      this.conflict.set(false);
    } catch {
      if (id === this.readId) this.failed.set(true);
    } finally {
      if (id === this.readId) this.reading.set(false);
    }
  }

  protected chooseMode(value: string): void {
    if (Tag.has(CompanionMode, value)) this.change({ companionMode: value });
  }

  protected change(patch: Partial<CompanionCall.Settings>): void {
    const draft = this.draft();
    if (!draft || this.busy() || this.closing()) return;
    this.draft.set({ ...draft, ...patch });
  }

  protected entry(value: number): string {
    return Number.isFinite(value) ? String(value) : '';
  }

  protected edit(field: Threshold, raw: string): void {
    this.change({ [field]: raw === '' ? Number.NaN : Number(raw) });
  }

  protected async save(): Promise<void> {
    const input = this.proposal();
    if (
      !input ||
      !this.dirty() ||
      this.busy() ||
      this.conflict() ||
      this.closing()
    )
      return;
    this.pending.set(true);
    this.failed.set(false);
    try {
      const result = await this.call(input);
      if (!result.ok) {
        this.conflict.set(
          result.error.errorCode === PipelineErrorCode.CatalogChanged,
        );
        this.failed.set(!this.conflict());
      } else if (result.value.companionAction !== CompanionAction.Publish) {
        this.failed.set(true);
      } else {
        this.published.set(result.value);
        this.draft.set(result.value);
        this.saved.set(true);
        this.closing.set(true);
      }
    } catch {
      this.failed.set(true);
    } finally {
      this.pending.set(false);
    }
  }

  protected requestClose(): void {
    if (this.pending() || this.closing() || this.asking()) return;
    if (this.dirty()) this.asking.set(true);
    else this.discard();
  }

  discard(): void {
    if (this.pending()) return;
    ++this.readId;
    this.reading.set(false);
    this.asking.set(false);
    this.closing.set(true);
  }

  protected finishClose(): void {
    this.open.set(false);
    this.closing.set(false);
    this.draft.set(null);
    this.published.set(null);
    this.conflict.set(false);
    this.failed.set(false);
  }
}
