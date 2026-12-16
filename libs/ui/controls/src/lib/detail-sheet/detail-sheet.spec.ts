import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { UiDetailSheet, UiDetailSheetActions } from './detail-sheet';

/*
 * THE SECTIONS SLOT TAKES THE GUTTER ITSELF (2026-12-16): what a consumer
 * projects as `[sheet-sections]` stands on the sheet's gutters with no class
 * of the sheet's stamped on it, and the media stays edge to edge.
 */

@Component({
  imports: [UiDetailSheet, UiDetailSheetActions],
  template: `
    <ui-detail-sheet
      uiSheetId="sheet"
      uiTitle="Пълна грижа"
      uiCloseLabel="Затвори"
    >
      <div sheet-media data-testid="media">Снимка</div>
      <section sheet-sections data-testid="variants">Варианти</section>
      <section sheet-sections data-testid="members">Включва</section>
      <button sheet-actions type="button" uiPrimaryAction>Запази час</button>
    </ui-detail-sheet>
  `,
})
class Host {}

/** The sheet's own stylesheet, comments out and whitespace as one space. */
const css = readFileSync(resolve(__dirname, 'detail-sheet.css'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\s+/g, ' ');

/** The declarations of the rule whose selector list is exactly `selectors`. */
function rule(selectors: string): string {
  const at = css.indexOf(`${selectors} {`);
  if (at < 0) throw new Error(`no rule «${selectors}» in detail-sheet.css`);
  const open = at + selectors.length + 2;
  return css.slice(open, css.indexOf('}', open)).trim();
}

describe('UiDetailSheet — the sections slot', () => {
  it('stands every projected section on the sheet’s gutter, as the story blocks', () => {
    const gutter = rule(
      '.ui-detail-sheet__story, .ui-detail-sheet__body > [sheet-sections]',
    );
    expect(gutter).toContain('padding-inline: var(--modal-sheet-safe);');
    expect(gutter).toContain('min-inline-size: 0;');
  });

  it('projects each section as a direct child of the body, where the slot’s rule finds it, and the media with no gutter', async () => {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    const body = root.querySelector('.ui-detail-sheet__body');
    expect(body).not.toBeNull();
    const sections = Array.from(
      body?.querySelectorAll(':scope > [sheet-sections]') ?? [],
    ).map((section) => section.getAttribute('data-testid'));
    expect(sections).toEqual(['variants', 'members']);
    // No class of the sheet's is needed on them, and the media runs full
    // bleed: it is not a section.
    for (const testId of ['variants', 'members', 'media']) {
      const block = root.querySelector(`[data-testid="${testId}"]`);
      expect(block?.classList.contains('ui-detail-sheet__story')).toBe(false);
    }
    expect(
      root
        .querySelector('[data-testid="media"]')
        ?.matches('.ui-detail-sheet__body > [sheet-sections]'),
    ).toBe(false);
  });
});
