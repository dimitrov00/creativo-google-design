import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiTab, UiTabBar } from './tab-bar';

@Component({
  imports: [UiTab, UiTabBar],
  template: `<nav uiTabBar aria-label="Main navigation">
    <a uiTab href="" uiIcon="tab.home" [uiSelected]="current() === 'home'"
      >Home</a
    >
    <a
      uiTab
      href=""
      uiIcon="tab.visits"
      [uiSelected]="current() === 'visits'"
      [uiBadgeCount]="count()"
      >Visits</a
    >
    <a uiTab href="" uiIcon="tab.profile" [uiSelected]="current() === 'profile'"
      >Profile</a
    >
  </nav>`,
})
class HostComponent {
  readonly current = signal<string | null>('home');
  readonly count = signal(0);
}

const CSS = readFileSync(resolve(__dirname, 'tab-bar.css'), 'utf8');

describe('UiTabBar', () => {
  let fixture: ComponentFixture<HostComponent>;
  let bar: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
    }).compileComponents();
    fixture = TestBed.createComponent(HostComponent);
    await fixture.whenStable();
    bar = fixture.nativeElement.querySelector('nav');
  });

  const tabs = (): HTMLElement[] =>
    Array.from(bar.querySelectorAll<HTMLElement>('.ui-tab-bar__tab'));

  it('is a glass capsule with one thumb, one slot per tab', () => {
    expect(bar.classList).toContain('ui-tab-bar');
    expect(bar.getAttribute('data-material')).toBe('regular');
    expect(bar.querySelectorAll('.ui-tab-bar__thumb')).toHaveLength(1);
    expect(bar.style.getPropertyValue('--ui-tab-bar-count')).toBe('3');
  });

  it('stands the thumb under the current tab, and moves it when the place changes', async () => {
    expect(bar.style.getPropertyValue('--ui-tab-bar-index')).toBe('0');
    expect(tabs().map((tab) => tab.hasAttribute('data-selected'))).toEqual([
      true,
      false,
      false,
    ]);

    fixture.componentInstance.current.set('profile');
    await fixture.whenStable();

    expect(bar.style.getPropertyValue('--ui-tab-bar-index')).toBe('2');
    expect(tabs().map((tab) => tab.hasAttribute('data-selected'))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it('hides the thumb on a page that belongs to no tab', async () => {
    fixture.componentInstance.current.set(null);
    await fixture.whenStable();

    expect(bar.hasAttribute('data-empty')).toBe(true);
    expect(bar.style.getPropertyValue('--ui-tab-bar-index')).toBe('0');
  });

  it('draws each tab as a glyph over its word', () => {
    const [home] = tabs();
    expect(home?.querySelector('.ui-tab-bar__glyph ui-icon')).not.toBeNull();
    expect(home?.querySelector('.ui-tab-bar__word')?.textContent?.trim()).toBe(
      'Home',
    );
  });

  it('hangs a count on the glyph only while there is one, hidden from a reader', async () => {
    expect(bar.querySelector('.ui-badge[data-corner]')).toBeNull();

    fixture.componentInstance.count.set(3);
    await fixture.whenStable();

    const badge = bar.querySelector<HTMLElement>(
      '.ui-tab-bar__glyph .ui-badge[data-corner]',
    );
    expect(badge?.textContent?.trim()).toBe('3');
    expect(badge?.getAttribute('aria-hidden')).toBe('true');
    // The button's corner count, standing in the tab bar: the solid accent
    // oval, placed further out by where it stands (badge.css).
    expect(badge?.dataset).toMatchObject({
      uiContext: 'tabBar',
      prominence: 'increased',
      tone: 'accent',
    });
  });

  it('writes the word before its count, so a label that words the count starts with what is drawn', async () => {
    fixture.componentInstance.count.set(3);
    await fixture.whenStable();

    const badge = bar.querySelector('.ui-badge[data-corner]');
    const word = badge
      ?.closest('.ui-tab-bar__tab')
      ?.querySelector('.ui-tab-bar__word');
    expect(word?.textContent?.trim()).toBe('Visits');
    expect(
      badge &&
        word &&
        word.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('inks the current tab’s glyph on its own part, and rings the keyboard’s focus in the house ring', () => {
    expect(CSS).toMatch(
      /\.ui-tab-bar__tab\[data-selected\] \.ui-tab-bar__glyph \{\s*color: var\(--sys-color-accent\);/,
    );
    expect(CSS).not.toMatch(/\.ui-icon\b/);
    expect(CSS).toMatch(
      /\.ui-tab-bar__tab:focus-visible \{\s*outline: var\(--sys-focus-ring-width\) solid var\(--sys-color-ring\);/,
    );
  });

  it('glides the thumb on the segmented control’s spring, and holds it still for reduced motion', () => {
    expect(CSS).toMatch(/translate var\(--sys-motion-spring-snappy\)/);
    expect(CSS).toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\.ui-tab-bar__thumb\s*\{\s*transition: none;/,
    );
  });

  it('films the track at the press rung, so the white thumb stands out from it', () => {
    expect(CSS).toMatch(
      /--ui-tab-bar-track: color-mix\(\s*in srgb,\s*var\(--sys-color-foreground\) var\(--sys-alpha-press\)/,
    );
    expect(CSS).toMatch(
      /\.ui-tab-bar__thumb \{[^}]*background: var\(--sys-color-surface-raised\)/,
    );
  });
});
