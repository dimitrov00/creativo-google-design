import { TestBed } from '@angular/core/testing';
import { TranslocoTestingModule } from '@jsverse/transloco';
import { LocaleThemeToggleComponent } from './locale-theme-toggle';

async function mount(variant: 'overlay' | 'toolbar') {
  await TestBed.configureTestingModule({
    imports: [
      LocaleThemeToggleComponent,
      TranslocoTestingModule.forRoot({
        langs: { bg: { landing: { prefs: { localeCode: 'БГ' } } }, en: {} },
        translocoConfig: { availableLangs: ['bg', 'en'], defaultLang: 'bg' },
        preloadLangs: true,
      }),
    ],
  }).compileComponents();
  const fixture = TestBed.createComponent(LocaleThemeToggleComponent);
  fixture.componentRef.setInput('variant', variant);
  fixture.detectChanges();
  await fixture.whenStable();
  fixture.detectChanges();
  const host = fixture.nativeElement as HTMLElement;
  const locale = host.querySelector<HTMLElement>(
    '[data-testid="landing-locale-toggle"]',
  );
  const theme = host.querySelector<HTMLElement>(
    '[data-testid="landing-theme-toggle"]',
  );
  if (locale === null || theme === null) {
    throw new Error('the pair did not render');
  }
  return { host, locale, theme };
}

/** The look inputs a button of the pair must not write for itself. */
const OWN_LOOK = [
  'uibuttonstyle',
  'uibackdrop',
  'uicontrolsize',
  'uibuttonbordershape',
] as const;

describe('LocaleThemeToggleComponent', () => {
  it('on a solid surface: two gray bordered capsules at the regular size, their look said once on the stack that holds them', async () => {
    const { locale, theme } = await mount('toolbar');
    for (const button of [locale, theme]) {
      expect(button.parentElement?.tagName).toBe('UI-STACK');
      expect(button.getAttribute('data-button-style')).toBe('bordered');
      // Neutral, as the header's chips are: one ink for both glyphs, never
      // an orange globe beside an ink moon.
      expect(button.getAttribute('data-tint')).toBe('neutral');
      expect(button.hasAttribute('uitint')).toBe(false);
      expect(button.getAttribute('data-control-size')).toBe('regular');
      expect(button.getAttribute('data-border-shape')).toBe('capsule');
      expect(button.hasAttribute('data-on-media')).toBe(false);
      for (const input of OWN_LOOK) {
        expect(button.hasAttribute(input)).toBe(false);
      }
    }
    expect(locale.parentElement).toBe(theme.parentElement);
  });

  it('over the hero: glass on the media, at the regular size', async () => {
    const { locale, theme } = await mount('overlay');
    for (const button of [locale, theme]) {
      expect(button.getAttribute('data-button-style')).toBe('glass');
      expect(button.hasAttribute('data-tint')).toBe(false);
      expect(button.hasAttribute('data-on-media')).toBe(true);
      expect(button.getAttribute('data-control-size')).toBe('regular');
    }
  });

  it('gives the globe the button’s own glyph tier: no step and no class of its own', async () => {
    const { locale } = await mount('toolbar');
    const globe = locale.querySelector('ui-icon[data-name="prefs.language"]');
    expect(globe).not.toBeNull();
    expect(globe?.hasAttribute('data-scale')).toBe(false);
    expect(globe?.className).toBe('ui-icon');
    expect(globe?.hasAttribute('data-foreground-style')).toBe(false);
  });
});
