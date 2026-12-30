import {
  type EnvironmentProviders,
  ErrorHandler,
  InjectionToken,
  type Provider,
  inject,
} from '@angular/core';
import {
  APPOINTMENT_NOTE_PORTS,
  APPOINTMENT_PHOTO_PORTS,
  APPOINTMENT_READ_PORTS,
  AUDIT_READ_PORTS,
  BARBER_AHEAD_PORTS,
  CATALOG_PORTS,
  CLOCK_PORTS,
  CLIENT_STATS_READ_PORTS,
  CUSTOMER_PORTS,
  CUSTOMER_LIST_PORTS,
  CUSTOMER_SEARCH_PORTS,
  LOCATION_LOAD_PORTS,
  PROFILE_PORTS,
  SCHEDULING_READ_PORTS,
  STAFF_PERMISSIONS_PORTS,
  TEAM_BARBER_PORTS,
  CATALOG_EDITOR_READ_PORTS,
  SERVICE_GALLERY_READ_PORTS,
  SERVICE_GALLERY_STAFF_READ_PORTS,
  USER_SEARCH_PORTS,
  WAITLIST_READ_PORTS,
  SCHEDULE_WAITLIST_PORTS,
} from '@creativo/infrastructure/ports';
import {
  LazyMethod,
  provideLazyPort,
} from '@creativo/infrastructure/ports/providers';
import { errorHandlerLogPorts } from '@creativo/infrastructure/diagnostics';
import { FIREBASE_FIRESTORE } from '@creativo/infrastructure/firebase/firestore';
import type {
  AppointmentPhotoPorts,
  AppointmentPhotoRecordPorts,
} from '@creativo/domains/customers/ports';
import type { PhotoUploadPorts } from '@creativo/domains/contracts/ports';
import {
  dataUnavailable,
  firebaseData,
  photoBytesUnavailable,
} from './firebase-data.scope';

// Upload errors use MediaError. Record operations, including the coordinated
// delete, keep RepositoryError even when a session's lazy load fails.
const APPOINTMENT_PHOTO_DOCUMENTS =
  new InjectionToken<AppointmentPhotoRecordPorts>(
    'APPOINTMENT_PHOTO_PORTS · documents',
  );
const APPOINTMENT_PHOTO_BYTES = new InjectionToken<PhotoUploadPorts>(
  'APPOINTMENT_PHOTO_PORTS · bytes',
);

/** Lazy Firestore & photo ports for scheduling, staff operations, profiles, and audit reads. */
export function provideSchedulingAndOperationsPorts(): (
  Provider | EnvironmentProviders
)[] {
  return [
    provideLazyPort(SCHEDULING_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.schedulingReadPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        observeBusyDay: LazyMethod.Observable,
        observeExceptions: LazyMethod.Observable,
        observeSchedule: LazyMethod.Observable,
        observeLocation: LazyMethod.Observable,
        observeResourceDay: LazyMethod.Observable,
        observeLocationClosure: LazyMethod.Observable,
        observePolicy: LazyMethod.Observable,
        observeCapacityMonth: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(STAFF_PERMISSIONS_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.staffPermissionsStreamPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeStaffPermissions: LazyMethod.Observable,
        observeStaffDirectory: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(APPOINTMENT_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.appointmentReadPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        loadAppointment: LazyMethod.Promise,
        observeAppointment: LazyMethod.Observable,
        observeBarberDay: LazyMethod.Observable,
        observeUpcoming: LazyMethod.Observable,
        observeHistory: LazyMethod.Observable,
        pageClientHistory: LazyMethod.Promise,
        searchAppointmentWindow: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(SCHEDULE_WAITLIST_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.scheduleWaitlistPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { observeScheduleWaitlist: LazyMethod.Observable },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(WAITLIST_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.waitlistReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        loadWaitlistRequest: LazyMethod.Promise,
        observeMyWaitlistRequests: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CLIENT_STATS_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.clientStatsReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        loadClientStats: LazyMethod.Promise,
        listClientStats: LazyMethod.Promise,
        loadClientMoney: LazyMethod.Promise,
        pageClientStats: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(AUDIT_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.auditReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        pageAuditByTargetCustomer: LazyMethod.Promise,
        pageAuditByTargetUser: LazyMethod.Promise,
        pageAuditByResource: LazyMethod.Promise,
        pageAuditByActorUser: LazyMethod.Promise,
        pageAuditByActorAdmin: LazyMethod.Promise,
        auditRowsForOperation: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CATALOG_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.catalogReadPorts(
          inj.get(FIREBASE_FIRESTORE),
          inj.get(CLOCK_PORTS),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        observeServices: LazyMethod.Observable,
        observeBarbers: LazyMethod.Observable,
        observeCategories: LazyMethod.Observable,
        observeLocations: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(BARBER_AHEAD_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.barberAheadPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        loadBusyDaysFrom: LazyMethod.Promise,
        loadBarberDay: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CATALOG_EDITOR_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.catalogEditorReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeEveryService: LazyMethod.Observable,
        observeServiceDrafts: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(SERVICE_GALLERY_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.serviceGalleryReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observePublishedServicePhotos: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(SERVICE_GALLERY_STAFF_READ_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.serviceGalleryStaffReadPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeServiceGallery: LazyMethod.Observable,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(TEAM_BARBER_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.teamBarberPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeTeamBarbers: LazyMethod.Observable,
        loadBarbers: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(APPOINTMENT_NOTE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.appointmentNotePorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        observeAppointmentNote: LazyMethod.Observable,
        saveAppointmentNote: LazyMethod.Promise,
        updateAppointmentNote: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(APPOINTMENT_PHOTO_DOCUMENTS, firebaseData, {
      factory: (m) => (inj) =>
        m.photos.bindAppointmentPhotos(
          m.firestore.appointmentPhotoDocumentPorts(
            inj.get(FIREBASE_FIRESTORE),
          ),
          m.storage.appointmentPhotoObjectPorts(
            inj.get(m.storage.FIREBASE_STORAGE),
          ),
        ),
      methods: {
        observeAppointmentPhotos: LazyMethod.Observable,
        beginPhotoUpload: LazyMethod.Promise,
        saveAppointmentPhoto: LazyMethod.Promise,
        deleteAppointmentPhoto: LazyMethod.Promise,
        listClientPhotos: LazyMethod.Promise,
        countPhotosByAppointment: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(APPOINTMENT_PHOTO_BYTES, firebaseData, {
      factory: (m) => (inj) =>
        m.storage.appointmentPhotoObjectPorts(
          inj.get(m.storage.FIREBASE_STORAGE),
        ),
      methods: { uploadPhotoBytes: LazyMethod.Promise },
      onLoadError: photoBytesUnavailable,
    }),
    {
      provide: APPOINTMENT_PHOTO_PORTS,
      useFactory: (): AppointmentPhotoPorts => ({
        ...inject(APPOINTMENT_PHOTO_DOCUMENTS),
        ...inject(APPOINTMENT_PHOTO_BYTES),
      }),
    },
    provideLazyPort(CUSTOMER_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.customerPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: {
        loadCustomerForUser: LazyMethod.Promise,
        loadCustomer: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(PROFILE_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.profilePorts(inj.get(FIREBASE_FIRESTORE)),
      methods: {
        observeProfile: LazyMethod.Observable,
        loadProfile: LazyMethod.Promise,
      },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(USER_SEARCH_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.userSearchPorts(inj.get(FIREBASE_FIRESTORE)),
      methods: { searchUsers: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CUSTOMER_SEARCH_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.customerSearchPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: { searchCustomers: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(CUSTOMER_LIST_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.customerListPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: { pageCustomers: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
    provideLazyPort(LOCATION_LOAD_PORTS, firebaseData, {
      factory: (m) => (inj) =>
        m.firestore.locationLoadPorts(
          inj.get(FIREBASE_FIRESTORE),
          m.firestore.guardedReads(errorHandlerLogPorts(inj.get(ErrorHandler))),
        ),
      methods: { loadLocation: LazyMethod.Promise },
      onLoadError: dataUnavailable,
    }),
  ];
}
