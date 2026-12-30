import { describe, expect, it, vi } from 'vitest';
import { AppointmentId } from '@creativo/domains/foundation/primitives';
import { openTestCheckout, takeDepositReturn } from './deposit-return';

const visit = AppointmentId.of('test-visit');
const hosted = 'https://checkout.stripe.com/c/pay/cs_test_example#test';
function tab() {
  const values = new Map<string, string>();
  const assign = vi.fn();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, value),
  };
  const doc = document.implementation.createHTMLDocument();
  Object.defineProperty(doc, 'defaultView', {
    value: { location: { assign }, sessionStorage: storage },
  });
  return { doc, assign, values, storage };
}

describe('deposit checkout navigation', () => {
  it('keeps only the appointment reference in the current tab and consumes it once', () => {
    const { doc, assign, values } = tab();
    expect(openTestCheckout(doc, visit, hosted)).toBe(true);
    expect(assign).toHaveBeenCalledWith(hosted);
    expect([...values.values()]).toEqual([visit]);
    expect(takeDepositReturn(tab().doc)).toBeNull();
    expect(takeDepositReturn(doc)).toBe(visit);
    expect(takeDepositReturn(doc)).toBeNull();
    expect(values.size).toBe(0);
  });

  it.each([
    'http://checkout.stripe.com/c/pay/one',
    'https://checkout.stripe.com.invalid/checkout',
    'https://checkout.stripe.com:9090/c/pay/test',
    'https://person@checkout.stripe.com/c/pay/test',
    'https://checkout.stripe.com@not-stripe.invalid/',
    'blob:https://checkout.stripe.com/c/pay/test',
    'javascript:void(0)',
    '/local',
  ])('refuses an unsafe or untrusted destination %s', (url) => {
    const { doc, assign, values } = tab();
    expect(openTestCheckout(doc, visit, url)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(values.size).toBe(0);
  });

  it('never sends a visit or checkout identifier in the local return route', () => {
    const { doc, assign, values } = tab();
    expect(openTestCheckout(doc, visit, null)).toBe(true);
    expect(assign).toHaveBeenCalledWith('/account/appointments?deposit=return');
    values.set('creativo.deposit.return', 'unexpected/path');
    expect(takeDepositReturn(doc)).toBeNull();
    expect(values.size).toBe(0);
  });

  it('recovers cleanly if session storage or navigation is blocked', () => {
    const { doc, assign, values, storage } = tab();
    vi.spyOn(storage, 'setItem').mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    expect(openTestCheckout(doc, visit, hosted)).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    assign.mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    expect(openTestCheckout(doc, visit, hosted)).toBe(false);
    expect(values.size).toBe(0);
  });
});
