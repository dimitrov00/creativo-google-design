import { CallAnswer } from '@creativo/domains/contracts/components';

export const CompanionMode = {
  Automatic: 'AUTOMATIC',
  Fixed: 'FIXED',
  Off: 'OFF',
} as const;
export type CompanionMode = (typeof CompanionMode)[keyof typeof CompanionMode];

export const CompanionStyle = {
  Sleeping: 'SLEEPING',
  Awake: 'AWAKE',
  Styled: 'STYLED',
  Dapper: 'DAPPER',
  Golden: 'GOLDEN',
} as const;
export type CompanionStyle =
  (typeof CompanionStyle)[keyof typeof CompanionStyle];

export type CompanionSettings = {
  readonly version: number;
  readonly companionMode: CompanionMode;
  readonly fixedStyle: CompanionStyle;
  readonly awake: number;
  readonly styled: number;
  readonly dapper: number;
  readonly golden: number;
};

const thresholds = ['awake', 'styled', 'dapper', 'golden'] as const;

export const CompanionSettings = {
  fields: ['version', 'companionMode', 'fixedStyle', ...thresholds],
  is(raw: unknown): raw is CompanionSettings {
    const row = CallAnswer.read(raw);
    if (
      !row ||
      CallAnswer.whole(row, 'version', 0) === null ||
      !CallAnswer.tag(row, 'companionMode', CompanionMode) ||
      !CallAnswer.tag(row, 'fixedStyle', CompanionStyle)
    )
      return false;
    let previous = 0;
    for (const field of thresholds) {
      const points = CallAnswer.whole(row, field, previous + 1);
      if (points === null || points > 1_000_000) return false;
      previous = points;
    }
    return true;
  },
} as const;
