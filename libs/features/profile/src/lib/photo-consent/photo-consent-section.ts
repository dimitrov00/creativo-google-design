import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslocoService } from '@jsverse/transloco';
import {
  loadedLanguage,
  translateCodedError,
} from '@creativo/infrastructure/i18n/angular';
import { wordPipelineError } from '@creativo/features/wording';
import { UiSwitch } from '@creativo/ui/selection-and-input';
import {
  UiStack,
  UiListGroup,
  UiListRow,
  UiSectionFooter,
} from '@creativo/ui/layout-and-organization';
import {
  UiForegroundStyleDirective,
  UiTextDirective,
} from '@creativo/ui/foundations';

import { photoConsentVm } from './photo-consent.presenter';
import { PhotoConsentStore } from './photo-consent.store';
import type { PhotoConsentVm } from './photo-consent.vm';

/**
 * The profile's «Снимки» section — the client's own answer to «may the
 * shop show photos of my visits?» as ONE switch (≙ a Toggle in a Form
 * section), its footnote saying what a yes does and that a no takes the
 * photos down, or what went wrong. Consent is requested in person. The
 * client can withdraw it here, but cannot publish from this screen.
 *
 * Not behind the privacy flag: this is the client's own say over their
 * pictures, wherever a photo of them could be shown. Not drawn for an
 * account with no client record to answer for (`PhotoConsentStore`).
 */
@Component({
  selector: 'lib-photo-consent-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    UiForegroundStyleDirective,
    UiListGroup,
    UiListRow,
    UiSectionFooter,
    UiStack,
    UiSwitch,
    UiTextDirective,
  ],
  templateUrl: './photo-consent-section.html',
  providers: [PhotoConsentStore],
})
export class PhotoConsentSection {
  protected readonly store = inject(PhotoConsentStore);
  private readonly transloco = inject(TranslocoService);

  /** The language whose words are loaded — `null` until they are. */
  private readonly lang = toSignal(loadedLanguage(this.transloco), {
    initialValue: null,
  });

  protected readonly receipt = computed(() =>
    this.store.withdrawn() && this.lang()
      ? this.transloco.translate<string>(
          'account.profile.photoConsent.withdrawn',
        )
      : null,
  );

  /** The section — `null` where it is not drawn (`photoConsentVm`). */
  protected readonly section = computed<PhotoConsentVm | null>(() => {
    const lang = this.lang();
    if (lang === null) return null;
    return photoConsentVm({
      state: this.store.state(),
      on: this.store.on(),
      busy: this.store.busy(),
      failure: this.failure(),
      translate: (key) => this.transloco.translate(key, {}, lang),
    });
  });

  /**
   * What went wrong, worded (`errors.<errorCode>`): a refused flip in the
   * SERVER's words when the catalogue has them (`wordPipelineError` —
   * «this client's data has been erased»), else its flow's; an unread
   * record as its read failed. `null` when nothing did.
   */
  private failure(): string | null {
    const refusal = this.store.error();
    if (refusal !== null) {
      return wordPipelineError(
        refusal,
        (code, params) =>
          translateCodedError(this.transloco, { ...params, errorCode: code }),
        refusal.errorCode,
      );
    }
    const unread = this.store.readError();
    return unread === null ? null : translateCodedError(this.transloco, unread);
  }
}
