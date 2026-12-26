import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiFrameDirective } from '@creativo/ui/foundations';
import { UiEmptyState } from './empty-state';

@Component({
  imports: [UiEmptyState],
  template: `
    <ui-empty-state uiTitle="Nothing open right now.">
      <p>New roles post here the moment a chair opens up.</p>
      <button uiActions type="button">Ask on Instagram</button>
    </ui-empty-state>
  `,
})
class Host {}

@Component({
  imports: [UiEmptyState, UiFrameDirective],
  template: `
    <ui-empty-state>
      <p>Only the shop can move this visit.</p>
      <div uiActions uiFrame uiFrameMaxWidth="infinity" data-testid="actions">
        <button type="button">Call the shop</button>
      </div>
    </ui-empty-state>
  `,
})
class FullWidthHost {}

describe('UiEmptyState', () => {
  it('sets the title, then the copy, then the action, in that order', async () => {
    await TestBed.configureTestingModule({
      imports: [Host],
    }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    const host = (fixture.nativeElement as HTMLElement).querySelector(
      '.ui-empty-state',
    );
    if (host === null) throw new Error('no ui-empty-state');

    const children = Array.from(host.children).map((child) => child.tagName);
    expect(children).toEqual(['P', 'P', 'BUTTON']);
    expect(host.firstElementChild?.classList).toContain(
      'ui-empty-state__title',
    );
  });

  it('takes the full width only where the screen says so: a frame on the action (≙ `.frame(maxWidth: .infinity)`)', async () => {
    // The hug is a class rule; the frame writes its size inline, so the
    // screen's explicit full width always wins over it.
    await TestBed.configureTestingModule({
      imports: [FullWidthHost],
    }).compileComponents();
    const fixture = TestBed.createComponent(FullWidthHost);
    fixture.detectChanges();
    const actions = (fixture.nativeElement as HTMLElement).querySelector(
      '[data-testid="actions"]',
    );
    if (!(actions instanceof HTMLElement)) throw new Error('no actions');
    expect(actions.parentElement?.classList).toContain('ui-empty-state');
    expect(actions.style.inlineSize).toBe('100%');
    expect(actions.style.maxInlineSize).toBe('');
  });
});

/*
 * THE ACTION HUGS, read from the stylesheet (jsdom lays nothing out): the
 * column stretches the copy, never the action (≙ ContentUnavailableView).
 */
describe('empty-state.css', () => {
  const css = readFileSync(resolve(__dirname, 'empty-state.css'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ');

  it('sizes the action to its label, a compact step under the copy, at zero specificity', () => {
    expect(css).toContain(
      '.ui-empty-state > :where([uiActions]) { align-self: flex-start; margin-block-start: var(--sys-space-compact); }',
    );
  });
});
