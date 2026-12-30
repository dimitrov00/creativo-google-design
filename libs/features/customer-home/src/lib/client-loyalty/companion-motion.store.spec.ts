import { TestBed } from '@angular/core/testing';
import { CompanionMotionStore } from './companion-motion.store';

describe('CompanionMotionStore', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('keeps the switch usable when the browser blocks storage', () => {
    const blocked = () => {
      throw new DOMException('Storage blocked', 'SecurityError');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    const preference = TestBed.inject(CompanionMotionStore);
    expect(preference.paused()).toBe(false);
    preference.setEnabled(false);
    expect(preference.paused()).toBe(true);
    preference.setEnabled(true);
    expect(preference.paused()).toBe(false);
  });
});
