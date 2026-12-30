import type {
  BarberId,
  Locale,
  UserId,
} from '@creativo/domains/foundation/primitives';
import { Role } from '@creativo/domains/identity/components';
import {
  StaffPermissions,
  type TeamMember,
} from '@creativo/domains/team/components';
import {
  AccessScope,
  type StaffCapability,
} from '@creativo/domains/team/primitives';
import type { PolicyChoice } from '@creativo/domains/team/systems';
import type { UiChoiceOption } from '@creativo/ui/selection-and-input';
import { rolesLine } from '../team.format';
import { memberFaceVm } from '../team.presenter';
import type { TeamWords } from '../team.words';

export function policyPersonVm(
  id: UserId,
  member: TeamMember | undefined,
  locale: Locale,
  portraits: ReadonlyMap<BarberId, string | null>,
  words: TeamWords,
  missing: string,
) {
  const face = member ? memberFaceVm(member, locale, portraits) : null;
  const label = member?.memberAccountName || face?.name || missing;
  return {
    id,
    name: label,
    label,
    avatarSrc: face?.avatarSrc ?? null,
    line: member ? rolesLine(member.memberRoles, words.roles) : '',
    testId: 'policy-person-' + id,
  };
}

export function policyScope(
  capability: StaffCapability,
  scope: AccessScope,
  words: TeamWords,
): string {
  return scope === AccessScope.All &&
    !StaffPermissions.offers(Role.Barber, capability, AccessScope.Own)
    ? words.policyYes
    : (words.scopes.get(scope) ?? '');
}

/** Show a scope once. A separate command changes whether a matching
 * value follows future changes or is saved as a fixed rule. */
export function policyChoiceVm(
  row: PolicyChoice,
  people: ReadonlyMap<UserId, ReturnType<typeof policyPersonVm>>,
  words: TeamWords,
) {
  const key = row.staffCapability;
  const label = words.capabilities.get(key) ?? '';
  const scope = (value: AccessScope) => policyScope(key, value, words);
  const follows =
    row.inherited !== null
      ? scope(row.inherited)
      : row.byLevel.length
        ? words.policyUnchanged
        : words.policyMixed;
  const inherited = row.inherited;
  const fixedDefault = row.selected !== null && row.selected === inherited;
  const defaultLabel = words.policyDefaultValue;
  const fixedLabel = words.policyFixed;
  const options: UiChoiceOption[] = [];
  if (inherited === null) {
    // Mixed access and unassigned roles have no single scope to annotate.
    options.push({
      id: 'inherit',
      label: follows,
      testId: 'inherit-' + key,
      description: row.byLevel.length
        ? row.byLevel
            .map(
              (item) => words.roles.get(item.level) + ' · ' + scope(item.scope),
            )
            .join('  /  ')
        : defaultLabel,
    });
  }
  for (const value of row.options) {
    const isDefault = value === inherited;
    options.push({
      id: isDefault && !fixedDefault ? 'inherit' : value,
      label: scope(value),
      testId: 'policy-' + key + '-' + value,
      ...(isDefault ? { description: defaultLabel } : {}),
    });
  }
  if (inherited !== null && !row.options.includes(inherited)) {
    // A role can inherit a value that the current members cannot be assigned.
    options.push({
      id: 'inherit',
      label: follows,
      description: defaultLabel,
      testId: 'inherit-' + key,
    });
  }
  if (!row.compatible && row.selected !== null && !fixedDefault) {
    options.push({
      id: row.selected,
      label: scope(row.selected),
      disabled: true,
    });
  }
  const action = fixedDefault
    ? { id: 'inherit', label: words.policyFollow }
    : row.selected === null &&
        inherited !== null &&
        row.options.includes(inherited)
      ? { id: inherited, label: words.policyPin }
      : null;
  const hint =
    row.selected === null
      ? null
      : fixedDefault
        ? fixedLabel
        : defaultLabel + ' · ' + follows;
  const exceptions = [];
  const breakdown = [];
  for (const value of row.members) {
    const person = people.get(value.id);
    if (!person) continue;
    if (row.inherited === null) {
      breakdown.push({ person, scope: scope(value.inherited) });
    }
    if (
      row.compatible &&
      row.selected !== null &&
      value.effective !== row.selected
    ) {
      exceptions.push({ person, scope: scope(value.effective) });
    }
  }
  return {
    key,
    label,
    follows,
    options,
    action,
    hint,
    compatible: row.compatible,
    chosen:
      fixedDefault && !row.compatible ? 'inherit' : (row.selected ?? 'inherit'),
    breakdown,
    selected: row.selected === null ? null : scope(row.selected),
    exceptions,
  };
}

/** Render each member once. Only the access differences already identified
 * by the choice rows need an explanation under that person's name. */
export function policyReviewRulesVm(
  grants: readonly ReturnType<typeof policyChoiceVm>[],
) {
  const result = new Map<
    UserId,
    {
      readonly key: StaffCapability;
      readonly label: string;
      readonly scope: string;
    }[]
  >();
  for (const grant of grants) {
    const details =
      grant.selected === null ? grant.breakdown : grant.exceptions;
    for (const { person, scope } of details) {
      const line = { key: grant.key, label: grant.label, scope };
      const existing = result.get(person.id);
      if (existing) existing.push(line);
      else result.set(person.id, [line]);
    }
  }
  return result;
}
