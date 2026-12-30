import { AppointmentId } from '@creativo/domains/foundation/primitives';

// Neither the visit id nor a provider session needs to travel in the return
// URL. A return merely opens one of the signed-in client's loaded visits.
const RETURN_KEY = 'creativo.deposit.return';

export function takeDepositReturn(doc: Document): AppointmentId | null {
  try {
    const storage = doc.defaultView?.sessionStorage;
    const value = storage?.getItem(RETURN_KEY);
    storage?.removeItem(RETURN_KEY);
    const id = value && AppointmentId.parse(value);
    return id && id.ok ? id.value : null;
  } catch {
    return null;
  }
}

/** A server response cannot redirect to an arbitrary origin. The URL lives
 * only in memory and is never bound to the template. A successful simulation
 * exercises the same one-shot return route entirely on the local origin. */
export function openTestCheckout(
  doc: Document,
  visit: AppointmentId,
  url: string | null,
): boolean {
  const browser = doc.defaultView;
  if (!browser) return false;
  try {
    const target = url === null ? null : new URL(url);
    if (
      target &&
      (target.origin !== 'https://checkout.stripe.com' ||
        target.protocol !== 'https:' ||
        target.username ||
        target.password)
    )
      return false;
    browser.sessionStorage.setItem(RETURN_KEY, visit);
    browser.location.assign(
      target?.href ?? '/account/appointments?deposit=return',
    );
    return true;
  } catch {
    takeDepositReturn(doc);
    return false;
  }
}
