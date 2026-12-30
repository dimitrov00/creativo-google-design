import type { UiCompanionLook } from '@creativo/ui/loyalty';

export interface Look {
  readonly look: UiCompanionLook;
  readonly name: string;
}

export const FIRST_LOOK: Look = { look: 'sleeping', name: 'Sleepy' };

export const LOOKS: readonly Look[] = [
  FIRST_LOOK,
  { look: 'awake', name: 'Bedhead' },
  { look: 'styled', name: 'Fresh cut' },
  { look: 'dapper', name: 'Moustache' },
  { look: 'golden', name: 'Crowned' },
];
