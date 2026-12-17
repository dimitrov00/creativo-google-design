import {
  createECDH,
  createHash,
  createHmac,
  createCipheriv,
  createPrivateKey,
  randomBytes,
  sign,
} from 'node:crypto';

/**
 * The two halves of Web Push on `node:crypto`, and nothing else
 * (`docs/designs/notifications.md` §4):
 *
 * - **RFC 8291** — the message is encrypted to the browser's subscription
 *   (its P-256 key `p256dh` and its 16-byte `auth` secret) with the
 *   `aes128gcm` content coding of RFC 8188: an ephemeral ECDH key pair, two
 *   HKDF steps, one record. The push service carries bytes it cannot read.
 * - **RFC 8292 (VAPID)** — the request is signed by the server's own P-256
 *   key: an ES256 JWT whose audience is the push service's origin, sent as
 *   `Authorization: vapid t=<jwt>, k=<public key>`. A subscription made
 *   with this public key accepts only requests signed by its private key.
 *
 * The sender adapter (`web-push-sender.adapter.ts`) does the HTTP. Every
 * random value can be handed in, so the spec runs RFC 8291's own example
 * (Appendix A) byte for byte.
 */

/** RFC 8188's record size field; one record holds the whole message. */
const RECORD_SIZE = 4096;

/** A P-256 private key: the 32-byte scalar. */
const P256_PRIVATE_BYTES = 32;

/** A P-256 public key, uncompressed: `0x04 ‖ x ‖ y`. */
const P256_PUBLIC_BYTES = 65;

/** The padding delimiter of the last (and only) record (RFC 8188 §2). */
const LAST_RECORD = 0x02;

export function base64UrlDecode(text: string): Buffer {
  return Buffer.from(text, 'base64url');
}

export function base64UrlEncode(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

/** HKDF-Extract (RFC 5869): `HMAC(salt, ikm)`. */
function extract(salt: Uint8Array, ikm: Uint8Array): Buffer {
  return createHmac('sha256', salt).update(ikm).digest();
}

/** HKDF-Expand for one block (`length ≤ 32`): `HMAC(prk, info ‖ 0x01)`. */
function expand(prk: Uint8Array, info: Uint8Array, length: number): Buffer {
  return createHmac('sha256', prk)
    .update(info)
    .update(Buffer.of(0x01))
    .digest()
    .subarray(0, length);
}

/** The random parts of one message — fresh per message unless a spec pins them. */
export type WebPushRandom = {
  /** The sender's ephemeral P-256 private key, 32 bytes. */
  readonly ephemeralPrivateKey: Uint8Array;
  /** The content coding's salt, 16 bytes. */
  readonly salt: Uint8Array;
};

export function freshRandom(): WebPushRandom {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return { ephemeralPrivateKey: ecdh.getPrivateKey(), salt: randomBytes(16) };
}

/**
 * The `aes128gcm` body that carries `plaintext` to one subscription
 * (RFC 8291 §3.4, RFC 8188 §2): `salt ‖ rs ‖ idlen ‖ keyid ‖ ciphertext`,
 * where `keyid` is the ephemeral public key. `uaPublic` is the
 * subscription's `p256dh`, `authSecret` its `auth`.
 */
export function encryptWebPush(
  plaintext: Uint8Array,
  uaPublic: Uint8Array,
  authSecret: Uint8Array,
  random: WebPushRandom = freshRandom(),
): Buffer {
  if (uaPublic.length !== P256_PUBLIC_BYTES || uaPublic[0] !== 0x04) {
    throw new Error('a push subscription key is no uncompressed P-256 point');
  }
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(random.ephemeralPrivateKey);
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);

  // RFC 8291 §3.3: the input keying material, bound to both public keys.
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'latin1'),
    uaPublic,
    asPublic,
  ]);
  const ikm = expand(extract(authSecret, ecdhSecret), keyInfo, 32);

  // RFC 8188 §2.2–2.3: the content key and the nonce.
  const prk = extract(random.salt, ikm);
  const cek = expand(
    prk,
    Buffer.from('Content-Encoding: aes128gcm\0', 'latin1'),
    16,
  );
  const nonce = expand(
    prk,
    Buffer.from('Content-Encoding: nonce\0', 'latin1'),
    12,
  );

  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const sealed = Buffer.concat([
    cipher.update(plaintext),
    cipher.update(Buffer.of(LAST_RECORD)),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const header = Buffer.alloc(16 + 4 + 1);
  Buffer.from(random.salt).copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, sealed]);
}

/** The server's VAPID key pair, as `web-push generate-vapid-keys` prints it (base64url). */
export type VapidKeys = {
  /** The 65-byte uncompressed public key — the web's `vapidPublicKey`. */
  readonly publicKey: string;
  /** The 32-byte private scalar. */
  readonly privateKey: string;
};

/**
 * The key pair of a VAPID private key (base64url, the 32-byte scalar): the
 * public half is derived, so the server is configured with one value and
 * can never hold a mismatched pair. Throws on a value that is no P-256
 * private key.
 */
export function vapidKeysOf(privateKey: string): VapidKeys {
  const scalar = base64UrlDecode(privateKey);
  if (scalar.length !== P256_PRIVATE_BYTES) {
    throw new Error('the VAPID private key is no 32-byte P-256 scalar');
  }
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(scalar);
  return { publicKey: base64UrlEncode(ecdh.getPublicKey()), privateKey };
}

/** How long a VAPID token is good for — RFC 8292 §2 allows at most 24 hours. */
export const VAPID_TOKEN_SECONDS = 12 * 60 * 60;

/**
 * The `Authorization` header that signs one request to `endpoint`'s push
 * service (RFC 8292 §2–3): `vapid t=<ES256 JWT>, k=<public key>`, the
 * token's audience the endpoint's origin, its subject the operator's
 * contact (`mailto:` or `https:`).
 */
export function vapidAuthorization(
  endpoint: string,
  keys: VapidKeys,
  subject: string,
  nowSeconds: number,
): string {
  const publicKey = base64UrlDecode(keys.publicKey);
  if (publicKey.length !== P256_PUBLIC_BYTES || publicKey[0] !== 0x04) {
    throw new Error('the VAPID public key is no uncompressed P-256 point');
  }
  const key = createPrivateKey({
    format: 'jwk',
    key: {
      kty: 'EC',
      crv: 'P-256',
      d: keys.privateKey,
      x: base64UrlEncode(publicKey.subarray(1, 33)),
      y: base64UrlEncode(publicKey.subarray(33, 65)),
    },
  });
  const header = base64UrlEncode(
    Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })),
  );
  const claims = base64UrlEncode(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: nowSeconds + VAPID_TOKEN_SECONDS,
        sub: subject,
      }),
    ),
  );
  const signingInput = `${header}.${claims}`;
  const signature = sign('sha256', Buffer.from(signingInput), {
    key,
    dsaEncoding: 'ieee-p1363',
  });
  return `vapid t=${signingInput}.${base64UrlEncode(signature)}, k=${keys.publicKey}`;
}

/**
 * A push `Topic` for `key` (RFC 8030 §5.4): at most 32 characters of the
 * URL-safe alphabet. A newer message with the same topic replaces one the
 * push service still holds for an offline device.
 */
export function pushTopicOf(key: string): string {
  return createHash('sha256').update(key).digest('base64url').slice(0, 32);
}
