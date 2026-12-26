/**
 * What the notice channels can refuse — the ONLY source of these strings,
 * SCREAMING_SNAKE and prefixed `NOTICE_` (Law 7.5). The device switch on
 * `/account/notifications` words them as `errors.<errorCode>`
 * (`docs/designs/notifications.md` §5).
 */
export const NoticeErrorCode = {
  /**
   * The device answered a subscription the server could not use — not an
   * `https` endpoint, or keys of the wrong size (`field` names which).
   */
  PushDeviceInvalid: 'NOTICE_PUSH_DEVICE_INVALID',
  /** The browser refused permission to show notifications. */
  PushBlocked: 'NOTICE_PUSH_BLOCKED',
  /** The browser could not subscribe (no push service, a broken worker, offline). */
  PushFailed: 'NOTICE_PUSH_FAILED',
} as const;
export type NoticeErrorCode =
  (typeof NoticeErrorCode)[keyof typeof NoticeErrorCode];

/** A refusal of a notice channel — a plain struct the UI translates by `errorCode`. */
export type NoticeError =
  | NoticeError.PushDeviceInvalid
  | NoticeError.PushBlocked
  | NoticeError.PushFailed;

export const NoticeError = {
  pushDeviceInvalid(field: string): NoticeError.PushDeviceInvalid {
    return { errorCode: NoticeErrorCode.PushDeviceInvalid, field };
  },
  pushBlocked(): NoticeError.PushBlocked {
    return { errorCode: NoticeErrorCode.PushBlocked };
  },
  pushFailed(): NoticeError.PushFailed {
    return { errorCode: NoticeErrorCode.PushFailed };
  },
} as const;

export namespace NoticeError {
  export type PushDeviceInvalid = {
    readonly errorCode: typeof NoticeErrorCode.PushDeviceInvalid;
    readonly field: string;
  };
  export type PushBlocked = {
    readonly errorCode: typeof NoticeErrorCode.PushBlocked;
  };
  export type PushFailed = {
    readonly errorCode: typeof NoticeErrorCode.PushFailed;
  };
}
