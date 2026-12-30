import { CallAnswer } from '@creativo/domains/contracts/components';
import { CustomerId } from '@creativo/domains/foundation/primitives';
import {
  CompanionSettings,
  type CompanionStyle,
} from './companion-settings.data';

export const CompanionAction = {
  Inspect: 'INSPECT',
  Publish: 'PUBLISH',
  Current: 'CURRENT',
} as const;
export type CompanionAction =
  (typeof CompanionAction)[keyof typeof CompanionAction];

export type CompanionCall =
  CompanionCall.Inspect | CompanionCall.Publish | CompanionCall.Current;

export const CompanionCall = {
  is(raw: unknown): raw is CompanionCall {
    const row = CallAnswer.read(raw);
    if (!row) return false;
    const only = (...keys: string[]) =>
      Object.keys(row).every(
        (key) =>
          key === 'operationId' ||
          key === 'companionAction' ||
          keys.includes(key),
      );
    switch (CallAnswer.tag(row, 'companionAction', CompanionAction)) {
      case CompanionAction.Inspect:
        return only();
      case CompanionAction.Current:
        return (
          only('customerId') &&
          CallAnswer.parsed(row, 'customerId', CustomerId.parse) !== null
        );
      case CompanionAction.Publish:
        return (
          only(...CompanionSettings.fields) &&
          CompanionSettings.is(row) &&
          row.version < Number.MAX_SAFE_INTEGER
        );
      default:
        return false;
    }
  },
} as const;

export namespace CompanionCall {
  export type Inspect = {
    readonly companionAction: typeof CompanionAction.Inspect;
  };
  export type Current = {
    readonly companionAction: typeof CompanionAction.Current;
    readonly customerId: CustomerId;
  };
  /** A publish supplies the version last read. A missing policy has version zero. */
  export type Settings = CompanionSettings;
  export type Publish = Settings & {
    readonly companionAction: typeof CompanionAction.Publish;
  };
  export type Answer = CurrentAnswer | AdminAnswer;
  export type CurrentAnswer = {
    readonly companionAction: typeof CompanionAction.Current;
    readonly companionStyle: CompanionStyle | null;
  };
  export type AdminAnswer = Settings & {
    readonly companionAction:
      typeof CompanionAction.Inspect | typeof CompanionAction.Publish;
  };
}
