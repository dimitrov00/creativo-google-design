import {
  ErrorHandler,
  type EnvironmentProviders,
  type Provider,
} from '@angular/core';
import { errorHandlerLogPorts } from '@creativo/infrastructure/diagnostics';
import {
  AVATAR_PORTS,
  CLIENT_JOURNAL_PORTS,
  CLOCK_PORTS,
  COUPON_VOUCHER_PORTS,
  COURSE_BODY_READ_PORTS,
  COURSE_READ_PORTS,
  DEFAULT_LOCATION_PORTS,
  GATEWAY_PORTS,
  INBOX_PORTS,
  INVITED_FRIENDS_PORTS,
  LOYALTY_ACCOUNT_READ_PORTS,
  LOYALTY_CATALOG_READ_PORTS,
  MEDIA_RESOLVE_PORTS,
  POSITION_BODY_READ_PORTS,
  POSITION_READ_PORTS,
  PROGRAM_IMAGE_RESOLVE_PORTS,
  PROGRAMS_PORTS,
  ARTICLE_PORTS,
  PUSH_DEVICE_PORTS,
  SHOP_EVENT_BODY_READ_PORTS,
  SHOP_EVENT_READ_PORTS,
  STAGED_UPLOAD_PORTS,
  STREAK_DEFINITION_PORTS,
  STREAK_PUBLISH_PORTS,
} from '@creativo/infrastructure/ports';
import {
  LOYALTY_CATALOG_MEMO,
  LazyMethod,
  provideLazyPort,
} from '@creativo/infrastructure/ports/providers';
import { FIREBASE_FIRESTORE } from '@creativo/infrastructure/firebase/firestore';
import {
  avatarsUnavailable,
  dataUnavailable,
  firebaseData,
  mediaUnavailable,
  stagingUnavailable,
} from './firebase-data.scope';

/** Lazy Firestore & Storage ports for loyalty, coupons, inbox, programs, and media. */
export function provideEngagementAndStoragePorts(): (
  Provider | EnvironmentProviders
)[] {
  return [
    provideLazyPort(COUPON_VOUCHER_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.couponVoucherPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        findCouponByCode: LazyMethod.Promise,
        listOpenCoupons: LazyMethod.Promise,
        loadCouponGrants: LazyMethod.Promise,
        listUsableCouponGrants: LazyMethod.Promise,
        findGiftVoucherByCode: LazyMethod.Promise,
        listGiftVouchersForHolder: LazyMethod.Promise,
        loadCoupons: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(INBOX_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.inboxPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeInbox: LazyMethod.Observable,
        markNotificationsRead: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(INVITED_FRIENDS_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.invitedFriendsPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { observeInvitedFriends: LazyMethod.Observable },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(PUSH_DEVICE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.pushDevicePorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        savePushDevice: LazyMethod.Promise,
        forgetPushDevice: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(LOYALTY_ACCOUNT_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.loyaltyAccountReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        loadLoyaltyAccount: LazyMethod.Promise,
        listBadgeProgress: LazyMethod.Promise,
        listSeasonProgress: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(LOYALTY_CATALOG_READ_PORTS, firebaseData, {
      factory: (m) => (inj) => {
        const db = inj.get(FIREBASE_FIRESTORE);
        return m.firestore.loyaltyCatalogReadPorts(
          db,
          inj.get(LOYALTY_CATALOG_MEMO),
          m.loyalty.shopToday({
            ...inj.get(CLOCK_PORTS),
            ...m.firestore.locationLoadPorts(
              db,
              m.firestore.guardedReads(
                errorHandlerLogPorts(inj.get(ErrorHandler)),
              ),
            ),
            ...inj.get(DEFAULT_LOCATION_PORTS),
          }),
        );
      },
      methods: { loadLoyaltyCatalog: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CLIENT_JOURNAL_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.clientJournalPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { pageClientJournal: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(STREAK_DEFINITION_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.streakDefinitionPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeStreakDefinitionHead: LazyMethod.Observable,
        listStreakDefinitionVersions: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(STREAK_PUBLISH_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.loyalty.streakPublishPorts(
          inj.get(GATEWAY_PORTS),
          inj.get(LOYALTY_CATALOG_MEMO),
        ),
      methods: {
        publishStreakRule: LazyMethod.Promise,
        withdrawStreakRule: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(ARTICLE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.articlePorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        observeArticles: LazyMethod.Observable,
        saveArticle: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(PROGRAMS_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.programsPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observePositions: LazyMethod.Observable,
        loadPosition: LazyMethod.Promise,
        savePosition: LazyMethod.Promise,
        loadPositionBody: LazyMethod.Promise,
        savePositionBody: LazyMethod.Promise,
        clearPositionBody: LazyMethod.Promise,
        observeCourses: LazyMethod.Observable,
        loadCourse: LazyMethod.Promise,
        saveCourse: LazyMethod.Promise,
        loadCourseBody: LazyMethod.Promise,
        saveCourseBody: LazyMethod.Promise,
        clearCourseBody: LazyMethod.Promise,
        observeEvents: LazyMethod.Observable,
        loadEvent: LazyMethod.Promise,
        saveEvent: LazyMethod.Promise,
        loadEventBody: LazyMethod.Promise,
        saveEventBody: LazyMethod.Promise,
        clearEventBody: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(POSITION_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.positionReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { observePositions: LazyMethod.Observable },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(POSITION_BODY_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.positionBodyReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { loadPositionBody: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(COURSE_BODY_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.courseBodyReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { loadCourseBody: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(SHOP_EVENT_BODY_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.shopEventBodyReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { loadEventBody: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(COURSE_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.courseReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { observeCourses: LazyMethod.Observable },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(SHOP_EVENT_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.shopEventReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { observeEvents: LazyMethod.Observable },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(AVATAR_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.storage.avatarPorts(inj.get(m.storage.FIREBASE_STORAGE)),
      methods: {
        uploadAvatar: LazyMethod.Promise,
        findAvatar: LazyMethod.Promise,
        removeAvatar: LazyMethod.Promise,
      },
      onLoadError: avatarsUnavailable,
    }),
    provideLazyPort(STAGED_UPLOAD_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.storage.stagedUploadPorts(inj.get(m.storage.FIREBASE_STORAGE)),
      methods: { stageUpload: LazyMethod.Promise },
      onLoadError: stagingUnavailable,
    }),
    provideLazyPort(MEDIA_RESOLVE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.storage.mediaResolvePorts(inj.get(m.storage.FIREBASE_STORAGE)),
      methods: { resolveMedia: LazyMethod.Promise },
      onLoadError: mediaUnavailable,
    }),
    provideLazyPort(PROGRAM_IMAGE_RESOLVE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.storage.programImageResolvePorts(inj.get(m.storage.FIREBASE_STORAGE)),
      methods: { resolveProgramImage: LazyMethod.Promise },
      onLoadError: mediaUnavailable,
    }),
  ];
}
