import { createECDH, createPublicKey, verify } from 'node:crypto';
import {
  base64UrlDecode,
  base64UrlEncode,
  encryptWebPush,
  pushTopicOf,
  vapidAuthorization,
  VAPID_TOKEN_SECONDS,
} from './web-push.crypto';

/*
 * RFC 8291 Appendix A — the worked example, byte for byte: the sender's
 * ephemeral key and salt pinned, the subscription's key and secret as
 * given, the message body the RFC prints.
 */
const RFC_8291 = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  authSecret: 'BTBZMqHH6r4Tts7J_aSIgg',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  body: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

describe('encryptWebPush', () => {
  it('reproduces RFC 8291 Appendix A', () => {
    const body = encryptWebPush(
      Buffer.from(RFC_8291.plaintext, 'utf8'),
      base64UrlDecode(RFC_8291.uaPublic),
      base64UrlDecode(RFC_8291.authSecret),
      {
        ephemeralPrivateKey: base64UrlDecode(RFC_8291.asPrivate),
        salt: base64UrlDecode(RFC_8291.salt),
      },
    );
    expect(base64UrlEncode(body)).toBe(RFC_8291.body);
  });

  it('draws a fresh key and salt for every message', () => {
    const subscription = createECDH('prime256v1');
    subscription.generateKeys();
    const send = () =>
      encryptWebPush(
        Buffer.from('hi'),
        subscription.getPublicKey(),
        Buffer.alloc(16, 7),
      );
    const [a, b] = [send(), send()];
    expect(a.subarray(0, 16).equals(b.subarray(0, 16))).toBe(false);
    expect(a.readUInt32BE(16)).toBe(4096);
    expect(a.readUInt8(20)).toBe(65);
  });

  it('refuses a key that is no uncompressed P-256 point', () => {
    expect(() =>
      encryptWebPush(Buffer.from('hi'), Buffer.alloc(33), Buffer.alloc(16)),
    ).toThrow();
  });
});

describe('vapidAuthorization', () => {
  const server = createECDH('prime256v1');
  server.generateKeys();
  // Node can omit leading zero bytes. VAPID requires the full 32 bytes.
  const keys = {
    publicKey: base64UrlEncode(server.getPublicKey()),
    privateKey: base64UrlEncode(
      Buffer.from(server.getPrivateKey('hex').padStart(64, '0'), 'hex'),
    ),
  };

  it("signs a token for the push service's origin that the public key verifies", () => {
    const header = vapidAuthorization(
      'https://fcm.googleapis.com/fcm/send/abc:def',
      keys,
      'mailto:ops@example.test',
      1_800_000_000,
    );
    const match = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(header);
    expect(match).not.toBeNull();
    const part = (i: number): string => match?.[i] ?? '';
    const [head, claims, signature, k] = [part(1), part(2), part(3), part(4)];
    expect(k).toBe(keys.publicKey);
    expect(JSON.parse(base64UrlDecode(head).toString())).toEqual({
      typ: 'JWT',
      alg: 'ES256',
    });
    expect(JSON.parse(base64UrlDecode(claims).toString())).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_800_000_000 + VAPID_TOKEN_SECONDS,
      sub: 'mailto:ops@example.test',
    });
    const publicKey = server.getPublicKey();
    const jwk = createPublicKey({
      format: 'jwk',
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: base64UrlEncode(publicKey.subarray(1, 33)),
        y: base64UrlEncode(publicKey.subarray(33, 65)),
      },
    });
    expect(
      verify(
        'sha256',
        Buffer.from(`${head}.${claims}`),
        { key: jwk, dsaEncoding: 'ieee-p1363' },
        base64UrlDecode(signature),
      ),
    ).toBe(true);
  });

  it('keeps the token inside the 24 hours RFC 8292 allows', () => {
    expect(VAPID_TOKEN_SECONDS).toBeLessThanOrEqual(24 * 60 * 60);
  });
});

describe('pushTopicOf', () => {
  it('is at most 32 URL-safe characters, the same for the same key', () => {
    const topic = pushTopicOf('appt-1');
    expect(topic).toMatch(/^[A-Za-z0-9_-]{1,32}$/);
    expect(pushTopicOf('appt-1')).toBe(topic);
    expect(pushTopicOf('appt-2')).not.toBe(topic);
  });
});
