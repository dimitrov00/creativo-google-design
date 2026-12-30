import {
  type Firestore,
  collection,
  limit,
  query,
  where,
} from 'firebase/firestore';
import { GrantStatus } from '@creativo/domains/loyalty/primitives';
import { Result } from '@creativo/domains/foundation/primitives';
import type { RepositoryError } from '@creativo/domains/contracts/errors';
import { CouponStatus } from '@creativo/domains/loyalty/components';
import { Collections } from '@creativo/domains/contracts/entities';
import type {
  Coupon,
  CouponGrant,
  GiftVoucher,
  OfferedCoupon,
} from '@creativo/domains/loyalty/entities';
import type { CouponVoucherPorts } from '@creativo/domains/loyalty/ports';
import { DiscountSystem } from '@creativo/domains/loyalty/redemption';
import { readQuery } from '../internal/observe';
import { readByIds } from '../internal/read-by-ids';

/** The first entity a `limit 1` query answered, or `null`. */
const first = <E>(
  answer: Result<readonly E[], RepositoryError>,
): Result<E | null, RepositoryError> =>
  answer.ok ? Result.ok(answer.value[0] ?? null) : answer;

/**
 * Coupons, grants and gift vouchers, read side (flip 1, plan §3.4) — the
 * successor of the coupon reader, the grant repository's reads, the gift
 * voucher reader and the client vouchers reader. Every query is an
 * equality on root keys (Firestore merges single-field indexes; no
 * composite): `code`, `couponStatus`, `customerId`, `grantStatus`,
 * `issuedToCustomerId` — and two reads by id, `documentId() in`. A grant
 * burn or a voucher balance is never written from here — those are entries
 * of the server's commit plans.
 */
export const couponVoucherPorts = (db: Firestore): CouponVoucherPorts => {
  const coupons = collection(db, Collections.Coupons);
  const grants = collection(db, Collections.CouponGrants);
  const vouchers = collection(db, Collections.GiftVouchers);

  return {
    /** The ENABLED coupon a typed (normalised) code names, `limit 1` — a retired code reads as no code. */
    findCouponByCode: async (code) =>
      first(
        await readQuery<Coupon>(
          query(
            coupons,
            where('code', '==', code),
            where('couponStatus', '==', CouponStatus.Enabled),
            limit(1),
          ),
          Collections.Coupons,
        ),
      ),

    /**
     * Every coupon on offer — the counter's offer list. One equality on
     * `couponStatus`; which of the answered coupons is on offer (`ENABLED`
     * and carrying a code) is `DiscountSystem.isOffered`, the ONE rule the
     * memory double and the staff day's promo list share — an absent code
     * is what "grant-only" looks like in the store, and an inequality on it
     * would ask for an index.
     */
    listOpenCoupons: async (): Promise<
      Result<readonly OfferedCoupon[], RepositoryError>
    > => {
      const open = await readQuery<Coupon>(
        // unbounded-ok: the coupons on offer, which staff write by hand
        query(coupons, where('couponStatus', '==', CouponStatus.Enabled)),
        Collections.Coupons,
      );
      return open.ok
        ? Result.ok(open.value.filter(DiscountSystem.isOffered))
        : open;
    },

    /**
     * Grants by id in one batched get (OR-13) — `documentId() in`, thirty
     * ids a query, and NO status filter: the open visit's saved bill names
     * the grants it burned (`USED`), and each still shows on its card. Read
     * by the book (`worksTheBook`): a list the rules let a client run only
     * when it pins `holderUserId`.
     */
    loadCouponGrants: (ids) =>
      readByIds<CouponGrant>(grants, ids, Collections.CouponGrants),

    /**
     * A client's ACTIVE grants — `customerId ==`, `grantStatus ==` (D29: the
     * client record, never the account). Which are usable at a given instant
     * is `CouponGrantSystem`'s decision.
     */
    listUsableCouponGrants: (customerId, holderUserId) =>
      readQuery<CouponGrant>(
        // unbounded-ok: one client's active grants: a used one leaves the status filter
        query(
          grants,
          where('customerId', '==', customerId),
          where('grantStatus', '==', GrantStatus.Active),
          ...(holderUserId === undefined
            ? []
            : [where('holderUserId', '==', holderUserId)]),
        ),
        Collections.CouponGrants,
      ),

    /** The gift voucher a code names, whatever its state — the sheet says WHY a void one will not take. */
    findGiftVoucherByCode: async (code) =>
      first(
        await readQuery<GiftVoucher>(
          query(vouchers, where('code', '==', code), limit(1)),
          Collections.GiftVouchers,
        ),
      ),

    /**
     * Every voucher issued to a client, whatever its state, in the order
     * read — `issuedToCustomerId ==` (D29). A paper voucher has no holder,
     * so no client's query returns it.
     */
    listGiftVouchersForHolder: (customerId) =>
      readQuery<GiftVoucher>(
        // unbounded-ok: the vouchers one client holds, which staff issue by hand
        query(vouchers, where('issuedToCustomerId', '==', customerId)),
        Collections.GiftVouchers,
      ),

    /**
     * The coupons a client's grants name, by id — `documentId() in`,
     * thirty ids a query, and NO status filter: a held grant whose coupon
     * was disabled since keeps its name, value and exclusivity in the
     * «Отстъпка» menu. An id with no document is simply not answered;
     * no ids, no read.
     */
    loadCoupons: (ids) => readByIds<Coupon>(coupons, ids, Collections.Coupons),
  };
};
