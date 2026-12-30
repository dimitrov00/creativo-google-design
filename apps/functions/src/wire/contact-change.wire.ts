import { Email } from '@creativo/domains/foundation/components';
import {
  OtpId,
  Result,
  StoredFields,
} from '@creativo/domains/foundation/primitives';
import { OtpCode } from '@creativo/domains/identity/components';
import {
  AccountsError,
  IdentityError,
} from '@creativo/domains/identity/errors';
import { callerRevision, callerUserId } from '../lib/booking/caller-roles';
import { operationIdOf, type WireRequest } from './wire-read';

function ownerOf(request: WireRequest) {
  const userId = callerUserId(request);
  if (!userId) return Result.err(AccountsError.updateProfileUnauthenticated());
  const sessionRevision = callerRevision(request).callerSessionRevision ?? null;
  return Result.ok({ userId, sessionRevision });
}

export function decodeContactRequest(request: WireRequest) {
  const owner = ownerOf(request);
  if (!owner.ok) return owner;
  const raw = StoredFields.field(request.data, 'replacementEmail');
  const replacementEmail = typeof raw === 'string' ? Email.parse(raw) : null;
  if (!replacementEmail)
    return Result.err(IdentityError.invalidInput('invalid email'));
  return Result.ok({ ...owner.value, replacementEmail });
}

export function decodeContactConfirmation(request: WireRequest) {
  const owner = ownerOf(request);
  if (!owner.ok) return owner;
  const field = (key: string) => {
    const raw = StoredFields.field(request.data, key);
    return typeof raw === 'string' ? raw : '';
  };
  const currentId = OtpId.parse(field('currentId'));
  const replacementId = OtpId.parse(field('replacementId'));
  const currentCode = OtpCode.parse(field('currentCode'));
  const replacementCode = OtpCode.parse(field('replacementCode'));
  if (
    !currentId.ok ||
    !replacementId.ok ||
    currentId.value === replacementId.value ||
    !currentCode.ok ||
    !replacementCode.ok
  ) {
    return Result.err(IdentityError.invalidInput('invalid proof pair'));
  }
  return Result.ok({
    ...owner.value,
    currentId: currentId.value,
    replacementId: replacementId.value,
    currentCode: currentCode.value,
    replacementCode: replacementCode.value,
    operationId: operationIdOf(request.data, 'operationId'),
  });
}
