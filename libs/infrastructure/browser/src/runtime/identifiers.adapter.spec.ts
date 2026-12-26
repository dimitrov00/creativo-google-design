import { describe, expect, it } from 'vitest';
import { ClientOperationId } from '@creativo/domains/foundation/primitives';
import { browserIdPorts } from './identifiers.adapter';

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('browserIdPorts — ID_PORTS', () => {
  it('draws a fresh v4 UUID on every call', () => {
    const ids = browserIdPorts();

    const first = ids.nextId();
    const second = ids.nextId();

    expect(first).toMatch(UUID_V4);
    expect(second).toMatch(UUID_V4);
    expect(first).not.toBe(second);
  });

  // `crypto-id-generator.adapter.spec.ts`' one case («a non-empty, unique id
  // on each call») is the case above — dead with the class (4A-14).

  it('draws ids the wire takes as client operation ids (4A-12)', () => {
    expect(ClientOperationId.is(browserIdPorts().nextId())).toBe(true);
  });
});
