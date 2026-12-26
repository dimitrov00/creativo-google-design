import type { IdentityError } from './identity.error';
import type { RepositoryError } from '@creativo/domains/contracts/errors';

/**
 * The accounts context's error codes — the codes of the legacy accounts
 * domain's `*.errors.ts` and of the accounts use cases
 * (`update-profile.errors.ts`, the avatar upload checks; all deleted in
 * Phase 4b), collapsed from `DomainError` subclasses into one dictionary of
 * flat structs discriminated by `errorCode` (Law 7.5), SCREAMING_SNAKE with
 * the `ACCOUNTS_` prefix (flatten-spec §4.2). Every non-`errorCode` field is
 * an i18n parameter, so each one is an i18n-safe scalar (infrastructure Q5).
 *
 * The last four are the web's own failure words (Phase 4b, 4B-4): the
 * successors of the dotted i18n keys the profile, onboarding and account
 * pages read. No system or pipeline raises them — a surface names one when a
 * write or a read it made failed for a reason no refusal explains — so they
 * stay outside the {@link AccountsError} union, and their edge rows are
 * inert.
 *
 * Not here: the birth-date age window (one `BirthDate` now, its refusals are
 * the `IDENTITY_BIRTH_DATE_*` codes of `identity.error.ts`),
 * contact change (§9 D12(b): not shipped) and storage/repository failures
 * (`repository.error.ts`, `media.error.ts`).
 */
export const AccountsErrorCode = {
  /** A block reason outside the `BlockReason` dictionary. */
  BlockReasonInvalid: 'ACCOUNTS_BLOCK_REASON_INVALID',
  /** A role outside the `Role` dictionary. */
  UserRoleInvalid: 'ACCOUNTS_USER_ROLE_INVALID',
  /** A registered user holds no role — a roleless user can do nothing. */
  UserRolesEmpty: 'ACCOUNTS_USER_ROLES_EMPTY',
  /** Shorter than `minLength` after trimming. */
  FirstNameTooShort: 'ACCOUNTS_FIRST_NAME_TOO_SHORT',
  /** Shorter than `minLength` after trimming. */
  LastNameTooShort: 'ACCOUNTS_LAST_NAME_TOO_SHORT',
  /** Not an e-mail address (`Email.parse` refused it). */
  EmailInvalid: 'ACCOUNTS_EMAIL_INVALID',
  /** No `users/{uid}` document to edit. */
  UpdateProfileNotFound: 'ACCOUNTS_UPDATE_PROFILE_NOT_FOUND',
  /** The edited profile failed a field rule. */
  UpdateProfileValidationFailed: 'ACCOUNTS_UPDATE_PROFILE_VALIDATION_FAILED',
  /** `updateProfile` called without a signed-in session (identity flip (2), F2-4). */
  UpdateProfileUnauthenticated: 'ACCOUNTS_UPDATE_PROFILE_UNAUTHENTICATED',
  /** The picked avatar file is not an image. */
  UploadAvatarNotAnImage: 'ACCOUNTS_UPLOAD_AVATAR_NOT_AN_IMAGE',
  /** The picked avatar file is over `maxBytes`. */
  UploadAvatarTooLarge: 'ACCOUNTS_UPLOAD_AVATAR_TOO_LARGE',
  /**
   * The avatar upload failed for a reason the picked file does not explain
   * (a Storage failure) — the profile and onboarding pages word it
   * (`avatar-refusal.ts`); no pipeline raises it (succeeds a retired dotted
   * i18n key — `docs/architecture/flips/phase-4b-delete.md` §2 row 1).
   */
  UploadAvatarUploadFailed: 'ACCOUNTS_UPLOAD_AVATAR_UPLOAD_FAILED',
  /**
   * The account is a barber's, so its photo is the barber's ONE photo
   * (`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`), and
   * the owner's permissions do not let this barber set it — the profile
   * page words it (`avatar-refusal.ts`); no pipeline raises it.
   */
  UploadAvatarShopManaged: 'ACCOUNTS_UPLOAD_AVATAR_SHOP_MANAGED',
  /**
   * The avatar removal failed — the profile page words it
   * (`avatar-refusal.ts`); no pipeline raises it (succeeds a retired dotted
   * i18n key — `docs/architecture/flips/phase-4b-delete.md` §2 row 2).
   */
  RemoveAvatarRemoveFailed: 'ACCOUNTS_REMOVE_AVATAR_REMOVE_FAILED',
  /**
   * An owner's profile write failed for any reason but a refusal of the edit
   * (a store, transport or session failure) — the profile and onboarding
   * pages word it (`own-profile.ts`); no pipeline raises it (succeeds a
   * retired dotted i18n key — `docs/architecture/flips/phase-4b-delete.md`
   * §2 row 3).
   */
  UpdateProfileRepositoryFailure: 'ACCOUNTS_UPDATE_PROFILE_REPOSITORY_FAILURE',
  /**
   * The account page could not read the client's upcoming visits — its error
   * state words it (`client-account.ts`); no pipeline raises it (succeeds a
   * retired dotted i18n key — `docs/architecture/flips/phase-4b-delete.md`
   * §2 row 6).
   */
  RepositoryFailure: 'ACCOUNTS_REPOSITORY_FAILURE',
} as const;
export type AccountsErrorCode =
  (typeof AccountsErrorCode)[keyof typeof AccountsErrorCode];

export type AccountsError =
  | AccountsError.BlockReasonInvalid
  | AccountsError.UserRoleInvalid
  | AccountsError.UserRolesEmpty
  | AccountsError.FirstNameTooShort
  | AccountsError.LastNameTooShort
  | AccountsError.EmailInvalid
  | AccountsError.UpdateProfileNotFound
  | AccountsError.UpdateProfileValidationFailed
  | AccountsError.UpdateProfileUnauthenticated
  | AccountsError.UploadAvatarNotAnImage
  | AccountsError.UploadAvatarTooLarge;

export const AccountsError = {
  blockReasonInvalid(attempted: string): AccountsError.BlockReasonInvalid {
    return { errorCode: AccountsErrorCode.BlockReasonInvalid, attempted };
  },
  userRoleInvalid(attempted: string): AccountsError.UserRoleInvalid {
    return { errorCode: AccountsErrorCode.UserRoleInvalid, attempted };
  },
  userRolesEmpty(): AccountsError.UserRolesEmpty {
    return { errorCode: AccountsErrorCode.UserRolesEmpty };
  },
  firstNameTooShort(
    attempted: string,
    minLength: number,
  ): AccountsError.FirstNameTooShort {
    return {
      errorCode: AccountsErrorCode.FirstNameTooShort,
      attempted,
      minLength,
    };
  },
  lastNameTooShort(
    attempted: string,
    minLength: number,
  ): AccountsError.LastNameTooShort {
    return {
      errorCode: AccountsErrorCode.LastNameTooShort,
      attempted,
      minLength,
    };
  },
  emailInvalid(attempted: string): AccountsError.EmailInvalid {
    return { errorCode: AccountsErrorCode.EmailInvalid, attempted };
  },
  updateProfileNotFound(): AccountsError.UpdateProfileNotFound {
    return { errorCode: AccountsErrorCode.UpdateProfileNotFound };
  },
  updateProfileValidationFailed(): AccountsError.UpdateProfileValidationFailed {
    return { errorCode: AccountsErrorCode.UpdateProfileValidationFailed };
  },
  updateProfileUnauthenticated(): AccountsError.UpdateProfileUnauthenticated {
    return { errorCode: AccountsErrorCode.UpdateProfileUnauthenticated };
  },
  uploadAvatarNotAnImage(): AccountsError.UploadAvatarNotAnImage {
    return { errorCode: AccountsErrorCode.UploadAvatarNotAnImage };
  },
  uploadAvatarTooLarge(maxBytes: number): AccountsError.UploadAvatarTooLarge {
    return { errorCode: AccountsErrorCode.UploadAvatarTooLarge, maxBytes };
  },
  uploadAvatarShopManaged(): AccountsError.UploadAvatarShopManaged {
    return { errorCode: AccountsErrorCode.UploadAvatarShopManaged };
  },
  uploadAvatarUploadFailed(): AccountsError.UploadAvatarUploadFailed {
    return { errorCode: AccountsErrorCode.UploadAvatarUploadFailed };
  },
  removeAvatarRemoveFailed(): AccountsError.RemoveAvatarRemoveFailed {
    return { errorCode: AccountsErrorCode.RemoveAvatarRemoveFailed };
  },
  updateProfileRepositoryFailure(): AccountsError.UpdateProfileRepositoryFailure {
    return { errorCode: AccountsErrorCode.UpdateProfileRepositoryFailure };
  },
  repositoryFailure(): AccountsError.RepositoryFailure {
    return { errorCode: AccountsErrorCode.RepositoryFailure };
  },

  /** Narrows an error to one code — `AccountsError.is(e, AccountsErrorCode.EmailInvalid)`. */
  is<C extends AccountsErrorCode>(
    error: AccountsError,
    errorCode: C,
  ): error is Extract<AccountsError, { readonly errorCode: C }> {
    return error.errorCode === errorCode;
  },
} as const;

export namespace AccountsError {
  export type BlockReasonInvalid = {
    readonly errorCode: typeof AccountsErrorCode.BlockReasonInvalid;
    readonly attempted: string;
  };
  export type UserRoleInvalid = {
    readonly errorCode: typeof AccountsErrorCode.UserRoleInvalid;
    readonly attempted: string;
  };
  export type UserRolesEmpty = {
    readonly errorCode: typeof AccountsErrorCode.UserRolesEmpty;
  };
  export type FirstNameTooShort = {
    readonly errorCode: typeof AccountsErrorCode.FirstNameTooShort;
    readonly attempted: string;
    readonly minLength: number;
  };
  export type LastNameTooShort = {
    readonly errorCode: typeof AccountsErrorCode.LastNameTooShort;
    readonly attempted: string;
    readonly minLength: number;
  };
  export type EmailInvalid = {
    readonly errorCode: typeof AccountsErrorCode.EmailInvalid;
    readonly attempted: string;
  };
  export type UpdateProfileNotFound = {
    readonly errorCode: typeof AccountsErrorCode.UpdateProfileNotFound;
  };
  export type UpdateProfileValidationFailed = {
    readonly errorCode: typeof AccountsErrorCode.UpdateProfileValidationFailed;
  };
  export type UpdateProfileUnauthenticated = {
    readonly errorCode: typeof AccountsErrorCode.UpdateProfileUnauthenticated;
  };
  export type UploadAvatarNotAnImage = {
    readonly errorCode: typeof AccountsErrorCode.UploadAvatarNotAnImage;
  };
  export type UploadAvatarTooLarge = {
    readonly errorCode: typeof AccountsErrorCode.UploadAvatarTooLarge;
    readonly maxBytes: number;
  };
  export type UploadAvatarUploadFailed = {
    readonly errorCode: typeof AccountsErrorCode.UploadAvatarUploadFailed;
  };
  export type UploadAvatarShopManaged = {
    readonly errorCode: typeof AccountsErrorCode.UploadAvatarShopManaged;
  };
  export type RemoveAvatarRemoveFailed = {
    readonly errorCode: typeof AccountsErrorCode.RemoveAvatarRemoveFailed;
  };
  export type UpdateProfileRepositoryFailure = {
    readonly errorCode: typeof AccountsErrorCode.UpdateProfileRepositoryFailure;
  };
  export type RepositoryFailure = {
    readonly errorCode: typeof AccountsErrorCode.RepositoryFailure;
  };
  /**
   * What a failed owner's own-profile save answers (`saveOwnProfile`, pass D
   * §2.11 — W1-A moves the pipeline onto it): the edit's own refusal as the
   * server named it (`NOT_FOUND`, `VALIDATION_FAILED`), or the ONE
   * failed-write copy for every other failure (a store, transport or session
   * failure).
   */
  export type OwnProfileSave =
    | UpdateProfileNotFound
    | UpdateProfileValidationFailed
    | UpdateProfileRepositoryFailure;
  /**
   * What a person reads for a refused upload of their own photo
   * (`avatarUploadRefusal`, pass E E-7): the picked file's own refusal (not
   * an image, over `maxBytes`), the ONE upload-failed copy for every
   * Storage failure, or — for a barber's account — that the shop manages
   * the photo.
   */
  export type AvatarRefusal =
    | UploadAvatarNotAnImage
    | UploadAvatarTooLarge
    | UploadAvatarUploadFailed
    | UploadAvatarShopManaged;
}

/**
 * What `updateProfile` answers with: an accounts refusal or the store's
 * failure — homed here in pass D (E-20; Law 7.5: never in a pipeline file).
 */
export type UpdateProfileError = AccountsError | RepositoryError;

/**
 * What a surface's upload of a person's own photo answers (the profile page,
 * onboarding's avatar step — pass E E-7): the upload's refusal
 * ({@link AccountsError.AvatarRefusal}) or no signed-in account to upload for
 * (`IDENTITY_IDENTIFIER_MISSING`, the web's own failure word).
 */
export type AvatarUploadError =
  AccountsError.AvatarRefusal | IdentityError.IdentifierMissing;
