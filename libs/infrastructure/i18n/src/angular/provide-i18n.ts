import { EnvironmentProviders } from '@angular/core';
import {
  provideTransloco,
  provideTranslocoTranspiler,
} from '@jsverse/transloco';
import { Locale, Tag } from '@creativo/domains/foundation/primitives';
import { DEFAULT_LOCALE } from '../format/intl-locale';
import { SinglePassTranspiler } from './single-pass-transpiler';
import { TranslationHttpLoader } from './translation-loader';

/**
 * `assets/i18n/{lang}.json` must be reachable at runtime — each consuming
 * app's build config needs an assets glob copying this lib's
 * `src/assets/i18n` into its own `assets/i18n` output. The languages are
 * the `Locale` dictionary's, in its order (`bg`, `en`); the default and
 * the fallback are both `DEFAULT_LOCALE`, and an untrusted language reads
 * through the one rule, `localeFor(raw)` (`intl-locale.ts`).
 */
export function provideI18n(): EnvironmentProviders[] {
  return [
    ...provideTransloco({
      config: {
        availableLangs: [...Tag.values(Locale)],
        defaultLang: DEFAULT_LOCALE,
        fallbackLang: DEFAULT_LOCALE,
        reRenderOnLangChange: true,
        prodMode: true,
        // translateCodedError() owns the missing-key fallback (the raw errorCode) —
        // suppress Transloco's own console warning to avoid double-reporting.
        missingHandler: { logMissingKey: false },
      },
      loader: TranslationHttpLoader,
    }),
    // After provideTransloco, which provides the default: the last one wins.
    provideTranslocoTranspiler(SinglePassTranspiler),
  ];
}
