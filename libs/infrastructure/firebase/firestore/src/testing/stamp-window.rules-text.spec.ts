import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  blockOf,
  occurrences,
  rulesCode,
} from '@creativo/domains/contracts/testing';

/*
 * The stamp window of `firestore.rules` as TEXT (audit hardening WS-3.4,
 * DEP-15, RU-18). The emulator suite proves the window's behaviour against
 * the emulator's own clock, which no spec can pin; this pure spec pins what
 * that suite cannot: the helper's exact body, the one `300000` (±300 s)
 * literal, its `request.time` read, and its five call sites — the note and
 * article timestamps, the photo reservation and publication, and a push
 * device's subscription — so the window can neither widen nor wander onto a
 * shop-time coordinate (`utcEpochMs`, Law 7.3) unnoticed. The one other
 * `request.time` read is the read-as window (OR-24, `readAsLive`), which
 * compares the clock with the token's `impExp` and with nothing stored.
 */

/** The workspace's own `firestore.rules`, comments removed (`src/lib` is five levels down). */
const CODE = rulesCode(
  readFileSync(resolve(__dirname, '../../../../../../firestore.rules'), 'utf8'),
);

/** Whitespace folded to one space — the rules' own layout is not the pin. */
const folded = (text: string): string => text.replace(/\s+/g, ' ').trim();

describe('firestore.rules — the stamp window (WS-3.4, DEP-15)', () => {
  it('declares stampInWindow once: an integer within 300000 ms of request.time', () => {
    expect(folded(CODE)).toContain(
      'function stampInWindow(ms) { return ms is int && math.abs(ms - request.time.toMillis()) <= 300000; }',
    );
    expect(occurrences(CODE, 'function stampInWindow(')).toBe(1);
  });

  it('holds the 300000 literal inside the helper only, and reads request.time there and in the read-as window alone', () => {
    expect(occurrences(CODE, '300000')).toBe(1);
    expect(occurrences(CODE, 'request.time')).toBe(2);
    expect(folded(CODE)).toContain(
      "function readAsLive() { return !('imp' in request.auth.token) || request.time.toMillis() < request.auth.token.impExp; }",
    );
  });

  it('checks the article, note, reservation, published photo and push device', () => {
    expect(occurrences(CODE, 'stampInWindow(')).toBe(6);
    expect(occurrences(CODE, 'stampInWindow(d.writtenAtUtcMs)')).toBe(1);
    expect(folded(CODE)).toContain('function validArticle(d)');
    const articles = blockOf(CODE, '/articles/{articleId}');
    expect(occurrences(articles, 'validArticle(request.resource.data)')).toBe(
      2,
    );
    expect(
      occurrences(
        CODE,
        'stampInWindow(request.resource.data.subscribedAtUtcMs)',
      ),
    ).toBe(1);
    expect(
      occurrences(CODE, 'stampInWindow(request.resource.data.writtenAtUtcMs)'),
    ).toBe(1);
    expect(
      occurrences(CODE, 'stampInWindow(request.resource.data.takenAtUtcMs)'),
    ).toBe(2);
    expect(CODE).not.toMatch(/stampInWindow\([^)]*utcEpochMs/);
  });

  it('windows a note’s create and update beside its author, and leaves its delete to the book', () => {
    expect(folded(CODE)).toContain(
      'function mayWriteShop() { return notReadAs()',
    );
    const notes = folded(blockOf(CODE, '/appointmentNotes/{appointmentId}'));
    // Security hardening S-DEP-5 (S-RU-8): the id proof and the key list
    // follow the window — the author check and the one stamp stay first,
    // after the read-as refusal (OR-24) that every client write leads with.
    expect(notes).toContain(
      "allow create, update: if worksTheBook() && mayWriteShop() && editsVisit(appointmentId) && request.resource.data.authorUserId == request.auth.uid && stampInWindow(request.resource.data.writtenAtUtcMs) && request.resource.data.keys().hasOnly(['authorUserId', 'text', 'writtenAtUtcMs']) && get(/databases/$(database)/documents/appointments/$(appointmentId)).data.attachmentsClosed == false;",
    );
    expect(notes).toContain('allow read: if worksTheBook();');
    expect(notes).toContain(
      'allow delete: if worksTheBook() && mayWriteShop() && editsVisit(appointmentId);',
    );
    expect(notes).not.toContain('write:');
  });

  it('windows a photo’s create beside its taker, refuses every update, and leaves its delete to the book', () => {
    const photos = folded(blockOf(CODE, '/appointmentPhotos/{photoId}'));
    // Security hardening S-DEP-5 (S-RU-8): the id proofs, the key list and
    // the origin / path pins follow the window — the taker check and the one
    // stamp stay first, after the read-as refusal (OR-24).
    expect(photos).toContain(
      "allow create: if worksTheBook() && mayWriteShop() && editsVisit(request.resource.data.appointmentId) && request.resource.data.takenByUserId == request.auth.uid && stampInWindow(request.resource.data.takenAtUtcMs) && photoId.matches('^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') && request.resource.data.keys().hasOnly(['appointmentId', 'barberId', 'clientCustomerId', 'clientLabel', 'height', 'label', 'path', 'photoOrigin', 'takenAtUtcMs', 'takenByUserId', 'url', 'width']) && request.resource.data.appointmentId is string && request.resource.data.photoOrigin in ['SHOT', 'LIBRARY'] && (request.resource.data.photoOrigin != 'SHOT' || request.resource.data.path == 'appointmentPhotos/' + request.resource.data.appointmentId + '/' + photoId) && !existsAfter(/databases/$(database)/documents/appointmentPhotoUploads/$(photoId)) && get(/databases/$(database)/documents/appointments/$(request.resource.data.appointmentId)).data.attachmentsClosed == false;",
    );
    expect(photos).toContain('allow read: if worksTheBook();');
    expect(photos).toContain('allow update: if false;');
    expect(photos).toContain(
      'allow delete: if worksTheBook() && mayWriteShop() && editsVisit(resource.data.appointmentId);',
    );
    expect(photos).not.toContain('write:');
  });
});
