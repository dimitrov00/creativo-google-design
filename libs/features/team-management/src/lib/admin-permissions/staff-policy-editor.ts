import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  PendingTasks,
  afterNextRender,
  afterRenderEffect,
  computed,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoDirective } from '@jsverse/transloco';
import { Tag, type UserId } from '@creativo/domains/foundation/primitives';
import {
  type StaffLevel,
  StaffPolicy,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  type StaffCapability,
} from '@creativo/domains/team/primitives';
import {
  type PolicyDraft,
  StaffPolicyEditSystem,
  StaffPolicySystem,
  TeamRosterSystem,
} from '@creativo/domains/team/systems';
import {
  AccountStateService,
  StaffAccessService,
} from '@creativo/features/session';
import {
  READ_AS_SESSION_PORTS,
  STAFF_PERMISSIONS_PORTS,
  TEAM_ADMIN_PORTS,
} from '@creativo/infrastructure/ports';
import { UiAvatar } from '@creativo/ui/content';
import {
  UiLabel,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
  UiSectionHeader,
  UiStack,
} from '@creativo/ui/layout-and-organization';
import {
  UiCheckList,
  UiChoiceMenu,
  UiTextField,
} from '@creativo/ui/selection-and-input';
import {
  UiForegroundStyleDirective,
  UiHeaderProminenceDirective,
  UiIcon,
  UiTextDirective,
  UiVisuallyHiddenDirective,
} from '@creativo/ui/foundations';
import { UiButton, UiMenuItem } from '@creativo/ui/menus-and-actions';
import {
  UiModalSheet,
  UiNotice,
  UiSheetActionBar,
  UiSheetHeadline,
  UiSheetLeading,
  UiToast,
} from '@creativo/ui/presentation';
import { PermissionsStore } from '../permissions.store';
import { LevelMembers } from '../admin-permission-level/level-members';
import { TeamStore } from '../team.store';
import { TeamWording } from '../team-wording.service';
import { injectTeamPortraits } from './team-portraits';
import {
  policyChoiceVm,
  policyPersonVm,
  policyReviewRulesVm,
} from './staff-policy.presenter';

@Component({
  selector: 'lib-staff-policy-editor',
  templateUrl: './staff-policy-editor.html',
  imports: [
    LevelMembers,
    TranslocoDirective,
    UiAvatar,
    UiLabel,
    UiListGroup,
    UiListRow,
    UiStack,
    UiSectionHeader,
    UiSectionFooter,
    UiHeaderProminenceDirective,
    UiForegroundStyleDirective,
    UiVisuallyHiddenDirective,
    UiChoiceMenu,
    UiCheckList,
    UiTextField,
    UiTextDirective,
    UiButton,
    UiMenuItem,
    UiIcon,
    UiModalSheet,
    UiSheetLeading,
    UiSheetHeadline,
    UiSheetActionBar,
    UiNotice,
    UiToast,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StaffPolicyEditor {
  private readonly base = inject(PermissionsStore);
  protected readonly pendingDefaults = computed(
    () => this.base.dirty() || this.base.saving(),
  );
  readonly uiLevel = input<StaffLevel | null>(null);
  protected readonly viewer = inject(AccountStateService).userId;
  protected readonly editable = computed(
    () => this.session() === null && this.access.editsPermissions(),
  );
  protected readonly fixed = computed(() => {
    const words = this.wording.words();
    if (!words) return [];
    return TeamRosterSystem.membershipOf(
      this.team.members() ?? [],
      null,
      this.viewer(),
    ).fixed.flatMap((member) =>
      member.memberUserId
        ? [
            policyPersonVm(
              member.memberUserId,
              member,
              this.wording.locale(),
              this.portraits(),
              words,
              '',
            ),
          ]
        : [],
    );
  });

  private readonly injector = inject(Injector);
  private readonly createRole = viewChild('createRole', {
    read: ElementRef<HTMLButtonElement>,
  });
  private readonly sheet = viewChild(UiModalSheet);
  private readonly heading = viewChild('heading', {
    read: ElementRef<HTMLElement>,
  });
  private readonly team = inject(TeamStore);
  protected readonly teamReadFailed = this.team.refusal;
  private readonly portraits = injectTeamPortraits();
  private readonly access = inject(StaffAccessService);
  private readonly wording = inject(TeamWording);
  private readonly actions = inject(TEAM_ADMIN_PORTS);
  private readonly session = toSignal(
    inject(READ_AS_SESSION_PORTS).observeReadAs(),
  );
  private readonly ports = inject(STAFF_PERMISSIONS_PORTS, { optional: true });
  private readonly live = this.ports
    ? toSignal(this.ports.observeStaffDirectory())
    : null;
  protected readonly draft = signal<PolicyDraft | null>(null);
  protected readonly saving = signal(false);
  protected readonly closing = signal(false);
  protected readonly failed = signal(false);
  protected readonly saved = signal(false);
  protected readonly preview = signal(false);
  protected readonly deleting = signal(false);
  protected readonly menu = signal<StaffCapability | null>(null);

  protected readonly directory = computed(() => {
    const result = this.live?.();
    if (!this.editable() || !result?.ok) return null;
    return result.value === null
      ? StaffPolicy.empty
      : StaffPolicy.read(result.value);
  });
  protected readonly unavailable = computed(
    () =>
      this.session() === null &&
      ((this.live?.() !== undefined && !this.directory()) ||
        !!this.team.refusal()),
  );
  private readonly roster = computed(() =>
    StaffPolicyEditSystem.roster(this.team.members() ?? []),
  );
  protected readonly assigned = computed(() =>
    StaffPolicySystem.members(this.directory() ?? StaffPolicy.empty),
  );

  protected readonly people = computed(() => {
    const result = new Map<UserId, ReturnType<typeof policyPersonVm>>();
    const words = this.wording.words();
    if (!words) return result;
    const roster = this.roster();
    const ids = new Set([...roster.keys(), ...this.assigned()]);
    for (const id of ids) {
      const member = roster.get(id);
      const missing = words.policyMissing + ' ' + (result.size + 1);
      result.set(
        id,
        policyPersonVm(
          id,
          member,
          this.wording.locale(),
          this.portraits(),
          words,
          missing,
        ),
      );
    }
    return result;
  });

  protected readonly groups = computed(() => {
    return (this.directory()?.policies ?? []).flatMap((entry, index) => {
      if (entry.groupName === null) return [];
      return [
        {
          index,
          name: entry.groupName,
          count: entry.memberUserIds.length
            ? this.wording.words()?.applies(entry.memberUserIds.length)
            : null,
        },
      ];
    });
  });
  private personalIndex(id: UserId): number {
    return (
      this.directory()?.policies.findIndex(
        (entry) => entry.groupName === null && entry.memberUserIds.includes(id),
      ) ?? -1
    );
  }
  protected readonly individuals = computed(() => {
    const result = [];
    for (const person of this.people().values()) {
      const index = this.personalIndex(person.id);
      if (index >= 0 || this.roster().has(person.id))
        result.push({ person, index });
    }
    return result;
  });
  protected readonly options = computed(() => {
    const draft = this.draft();
    if (!draft) return [];
    const ids = draft.cleanup
      ? this.assigned()
      : new Set([...this.roster().keys(), ...draft.entry.memberUserIds]);
    return [...ids].flatMap((id) => this.people().get(id) ?? []);
  });

  protected readonly existing = computed(() => {
    const edit = this.draft();
    return edit?.original.policies[edit.index] ?? null;
  });
  private readonly reviewing = computed(() => {
    const edit = this.draft();
    const existing = this.existing();
    return edit && existing && this.deleting()
      ? { ...edit, entry: existing }
      : edit;
  });
  protected readonly removed = computed(() => {
    const edit = this.reviewing();
    return (
      this.existing()?.memberUserIds.filter(
        (id) => !edit?.entry.memberUserIds.includes(id),
      ) ?? []
    );
  });
  protected readonly rows = computed(() => {
    const edit = this.reviewing();
    const words = this.wording.words();
    if (!edit || edit.cleanup || !words) return [];
    return StaffPolicyEditSystem.choices(
      edit,
      this.roster(),
      this.access.permissions(),
    ).map((section) => ({
      title: words.capabilityGroups.get(section.capabilityGroup),
      key: section.capabilityGroup,
      rows: section.rows.map((row) =>
        policyChoiceVm(row, this.people(), words),
      ),
    }));
  });
  // Keep the first controls in the sheet's initial tab order. Append the
  // remaining sections between paints without replacing anything in focus.
  private readonly pending = inject(PendingTasks);
  private readonly sectionCount = signal(1);
  protected readonly visibleSections = computed(() =>
    this.rows().slice(0, this.sectionCount()),
  );

  constructor() {
    afterRenderEffect((cleanup) => {
      if (!this.draft() || this.closing() || this.preview()) return;
      const count = this.sectionCount();
      if (count >= this.rows().length) return;
      if (typeof requestAnimationFrame === 'undefined') {
        this.sectionCount.set(Infinity);
        return;
      }
      const done = this.pending.add();
      let frame: number | null = requestAnimationFrame(() => {
        frame = null;
        if (!this.closing() && this.draft()) this.sectionCount.set(count + 1);
        done();
      });
      cleanup(() => {
        if (frame !== null) {
          cancelAnimationFrame(frame);
          done();
        }
      });
    });
  }

  protected readonly grants = computed(() => {
    const before = this.existing()?.grants ?? [];
    return this.rows().flatMap((section) =>
      section.rows.filter(
        (row) =>
          row.selected !== null ||
          before.some((rule) => rule.staffCapability === row.key),
      ),
    );
  });
  protected readonly effectiveRules = computed(() =>
    policyReviewRulesVm(
      this.preview() && !this.deleting() ? this.grants() : [],
    ),
  );
  protected readonly stale = computed(
    () =>
      this.draft()?.original.policyRevision !==
      this.directory()?.policyRevision,
  );
  protected readonly clearingPersonal = computed(() => {
    const draft = this.draft();
    return (
      this.existing()?.groupName === null && draft?.entry.grants.length === 0
    );
  });
  protected readonly next = computed(() => {
    const draft = this.draft();
    if (!draft || this.stale() || this.unavailable()) return null;
    return StaffPolicyEditSystem.plan(
      draft,
      this.roster(),
      this.deleting() || this.clearingPersonal(),
    );
  });
  protected readonly nameIssue = computed(() => {
    const edit = this.draft();
    if (
      !edit ||
      edit.entry.groupName === null ||
      edit.cleanup ||
      this.preview()
    )
      return null;
    if (!edit.entry.groupName.trim())
      return edit.entry.grants.length ? 'admin.policy.needsName' : null;
    return StaffPolicyEditSystem.validName(edit)
      ? null
      : 'admin.policy.nameHelp';
  });
  protected readonly issue = computed(() => {
    const edit = this.draft();
    if (this.clearingPersonal()) return 'admin.policy.noOverrides';
    if (!edit?.entry.grants.length) return 'admin.policy.needsGrant';
    if (this.grants().some((row) => !row.compatible))
      return 'admin.policy.conflict';
    if (StaffPolicyEditSystem.exceedsLimits(edit)) return 'admin.policy.limit';
    return 'admin.policy.current';
  });
  protected readonly title = computed(() => {
    const edit = this.draft();
    if (edit?.cleanup) return 'admin.policy.cleanup';
    if (this.deleting())
      return edit?.entry.groupName === null
        ? 'admin.policy.deletePerson'
        : 'admin.policy.deleteRole';
    if (this.preview()) return 'admin.policy.review';
    if (edit?.entry.groupName === null) return 'admin.policy.people';
    return this.existing() ? 'admin.policy.edit' : 'admin.policy.create';
  });

  protected openPerson(id: UserId): void {
    if (id === this.viewer() || !this.roster().has(id)) return;
    this.begin(this.personalIndex(id), id);
  }

  protected begin(index = -1, person?: UserId, cleanup = false): void {
    const original = this.directory();
    if (
      !original ||
      this.draft() ||
      this.unavailable() ||
      this.pendingDefaults()
    )
      return;
    const entry = (index >= 0 ? original.policies.at(index) : null) ?? {
      groupName: person ? null : '',
      memberUserIds: person ? [person] : [],
      grants: [],
    };
    this.sectionCount.set(1);
    this.draft.set({
      original,
      index: index < 0 ? original.policies.length : index,
      entry,
      cleanup,
    });
    this.failed.set(false);
    this.saved.set(false);
    this.preview.set(false);
    this.deleting.set(false);
    this.menu.set(null);
  }

  protected name(event: Event): void {
    if (event.target instanceof HTMLInputElement)
      this.change({ groupName: event.target.value });
  }
  protected select(ids: readonly string[]): void {
    this.change({
      memberUserIds: this.options()
        .filter((person) => ids.includes(person.id))
        .map((person) => person.id),
    });
  }
  protected choose(
    staffCapability: StaffCapability,
    accessScope: string,
  ): void {
    const grants = (this.draft()?.entry.grants ?? []).filter(
      (rule) => rule.staffCapability !== staffCapability,
    );
    if (Tag.has(AccessScope, accessScope))
      grants.push({ staffCapability, accessScope });
    else if (accessScope !== 'inherit') return;
    this.change({ grants });
    this.menu.set(null);
  }
  private change(fields: Partial<StaffPolicy.Entry>): void {
    const draft = this.draft();
    if (!draft || this.saving() || this.preview()) return;
    this.draft.set({ ...draft, entry: { ...draft.entry, ...fields } });
  }
  protected step(preview: boolean, deleting = false): void {
    if (
      this.saving() ||
      this.closing() ||
      (preview && !deleting && !this.next())
    )
      return;
    this.menu.set(null);
    this.failed.set(false);
    this.deleting.set(deleting || (preview && this.clearingPersonal()));
    this.preview.set(preview);
    this.sheet()?.scrollToTop();
    afterNextRender(
      () => this.heading()?.nativeElement.focus({ preventScroll: true }),
      { injector: this.injector },
    );
  }
  protected onSheetFocus({ target }: FocusEvent): void {
    // When Tab wraps to the pinned close button, restore the beginning of
    // the form. Escape from a picker keeps its position and row focus.
    if (
      target instanceof HTMLElement &&
      target.matches('button[uiRole="close"]:focus-visible')
    ) {
      this.sheet()?.scrollToTop();
    }
  }
  protected dismiss(): void {
    // An early Escape can arrive before focus reaches the opening menu.
    if (this.menu() !== null) {
      this.menu.set(null);
      return;
    }
    if (!this.saving() && !this.closing()) this.closing.set(true);
  }
  protected closed(): void {
    const triggerGone =
      this.saved() &&
      ((this.deleting() && this.existing()?.groupName !== null) ||
        (this.draft()?.cleanup && !this.assigned().length));
    this.draft.set(null);
    this.closing.set(false);
    if (triggerGone) {
      afterNextRender(() => this.createRole()?.nativeElement.focus(), {
        injector: this.injector,
      });
    }
  }
  protected async save(): Promise<void> {
    const staffPolicy = this.next();
    if (
      !staffPolicy ||
      !this.preview() ||
      this.saving() ||
      this.closing() ||
      !this.editable()
    )
      return;
    this.saving.set(true);
    this.failed.set(false);
    try {
      const answer = await this.actions.setStaffPermissions({
        changes: [],
        staffPolicy,
      });
      if (!answer.ok) this.failed.set(true);
      else {
        this.saved.set(true);
        this.closing.set(true);
      }
    } catch {
      this.failed.set(true);
    } finally {
      this.saving.set(false);
    }
  }
}
