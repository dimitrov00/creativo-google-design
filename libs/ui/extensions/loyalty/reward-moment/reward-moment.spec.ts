import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { UiRewardMoment } from './reward-moment';

describe('UiRewardMoment', () => {
  it('draws its mark with the progress disc, large and complete — one disc and one check stroke in the system', () => {
    const fixture = TestBed.createComponent(UiRewardMoment);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const disc = host.querySelector<HTMLElement>(
      '.ui-reward-moment__burst > .ui-progress-disc',
    );
    expect(disc?.dataset['phase']).toBe('complete');
    expect(disc?.dataset['controlSize']).toBe('large');
    expect(host.querySelector('.ui-reward-moment__badge')).toBeNull();
  });

  it('bursts its confetti from behind the disc', () => {
    const fixture = TestBed.createComponent(UiRewardMoment);
    fixture.detectChanges();
    const burst = (fixture.nativeElement as HTMLElement).querySelector(
      '.ui-reward-moment__burst',
    );
    const confetti = burst?.firstElementChild;
    expect(confetti?.classList.contains('ui-confetti')).toBe(true);
    // Its own part, stacked under the disc by its own sheet — never a
    // selector naming the confetti element.
    expect(confetti?.classList.contains('ui-reward-moment__confetti')).toBe(
      true,
    );
    const css = readFileSync(resolve(__dirname, 'reward-moment.css'), 'utf8');
    expect(css).toMatch(
      /\.ui-reward-moment__confetti\s*\{\s*z-index: -1;\s*\}/,
    );
    expect(css).not.toContain('.ui-confetti');
  });
});
