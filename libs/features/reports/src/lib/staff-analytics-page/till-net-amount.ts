import { PriceCents } from '@creativo/domains/foundation/primitives';
import { parseAmountFigure } from '@creativo/ui/selection-and-input';

/** External register counts can be negative after service refunds. */
export function netAmount(raw: string): PriceCents | null {
  const clean = raw.trim();
  const negative = /^[-−]/.test(clean);
  const amount = parseAmountFigure(negative ? clean.slice(1) : clean);
  if (amount === null) return null;
  const parsed = PriceCents.signed(negative ? -amount : amount);
  return parsed.ok ? parsed.value : null;
}
