import { CallAnswer } from '@creativo/domains/contracts/components';
import type { PipelineError } from '@creativo/domains/contracts/errors';
import {
  Result,
  StoredFields,
  Tag,
} from '@creativo/domains/foundation/primitives';
import { CompanionAction, type CompanionCall } from './companion-call.data';
import { CompanionSettings, CompanionStyle } from './companion-settings.data';

export type CompanionAnswer = CompanionCall.Answer;

/** The shared web decoder validates the exact wire shape. Only the editor
 * and the server need the separate incoming command checks. */
function isAnswer(raw: unknown): raw is CompanionAnswer {
  const row = CallAnswer.read(raw);
  if (!row) return false;
  const action = CallAnswer.tag(row, 'companionAction', CompanionAction);
  if (!action) return false;
  const count = Object.keys(row).length;
  if (action === CompanionAction.Current) {
    const style = StoredFields.field(row, 'companionStyle');
    return count === 2 && (style === null || Tag.has(CompanionStyle, style));
  }
  return (
    count === CompanionSettings.fields.length + 1 &&
    CompanionSettings.is(row) &&
    (action !== CompanionAction.Publish || row.version > 0)
  );
}

export const CompanionAnswer = {
  decode(raw: unknown): Result<CompanionAnswer, PipelineError> {
    return isAnswer(raw) ? Result.ok(raw) : CallAnswer.unusable();
  },
} as const;
