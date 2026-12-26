import type { StaffBlockFailure } from '@creativo/domains/scheduling/errors';
import {
  type TranslateCode,
  wordServerRefusal,
} from '@creativo/infrastructure/i18n';

/**
 * Why a block, a day's breaks or the hours did not save, as one line: the
 * server's own refusal when the catalogue has copy for it — «Можеш да
 * променяш само своето работно време.» for a barber touching a
 * colleague's days — else the surface's `generic` line. A failure no call
 * made (a chair with no shop to file at) is the generic line too.
 */
export function blockFailureSentence(
  failure: StaffBlockFailure,
  wordCode: TranslateCode,
  generic: string,
): string {
  return 'serverErrorCode' in failure
    ? (wordServerRefusal(failure, wordCode) ?? generic)
    : generic;
}
