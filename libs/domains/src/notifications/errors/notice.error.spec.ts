import { NoticeError, NoticeErrorCode } from './notice.error';

describe('NoticeError', () => {
  it('builds each refusal as a flat struct', () => {
    expect(NoticeError.pushDeviceInvalid('pushAuth')).toEqual({
      errorCode: 'NOTICE_PUSH_DEVICE_INVALID',
      field: 'pushAuth',
    });
    expect(NoticeError.pushBlocked()).toEqual({
      errorCode: NoticeErrorCode.PushBlocked,
    });
    expect(NoticeError.pushFailed()).toEqual({
      errorCode: NoticeErrorCode.PushFailed,
    });
  });

  it('prefixes every code with its domain', () => {
    for (const code of Object.values(NoticeErrorCode)) {
      expect(code.startsWith('NOTICE_')).toBe(true);
    }
  });
});
