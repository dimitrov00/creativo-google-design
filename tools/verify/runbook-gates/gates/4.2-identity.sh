FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
IDENTITY=(':(glob)apps/functions/src/**/*otp*' ':(glob)apps/functions/src/**/*user*'
          ':(glob)apps/functions/src/**/*registration*' ':(glob)apps/functions/src/**/*impersonation*'
          ':(glob)apps/functions/src/**/*identity*' ':(glob)apps/functions/src/**/*tenant*'
          ':(glob)libs/infrastructure/**/*otp*' ':(glob)libs/infrastructure/**/*impersonation*'
          ':(glob)libs/infrastructure/**/*profile*' ':(glob)libs/infrastructure/**/*user*'
          ':(glob)libs/infrastructure/**/*accounts*' ':(glob)libs/infrastructure/**/*governance*'
          ':(glob)libs/domains/src/*/pipelines/*otp*' ':(glob)libs/domains/src/*/pipelines/*registration*'
          ':(glob)libs/domains/src/*/pipelines/*profile*' ':(glob)tools/seed/fixtures/users*')
# 1. Flip 1's gates (§4.1), their flip-2 exclusions dropped, booking-core.spec.ts excluded (delta 10).
gate 'flip 1 · removed fields' -wF "${W1[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" \
  ':(exclude)apps/web/e2e/booking-core.spec.ts'
gate 'flip 1 · wire-only spellings' -wF "${WW[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" "${WIRE_FILES[@]}" \
  ':(exclude)libs/infrastructure/ports/src/providers/lazy-port.forms.spec.ts' \
  ':(exclude)apps/web/e2e/booking-core.spec.ts' \
  ':(exclude)apps/functions/src/wire/booking.wire.spec.ts' \
  ':(exclude)apps/functions/src/wire/waitlist.wire.spec.ts' \
  ':(exclude)libs/domains/src/booking/pipelines/save-visit-edit.pipeline.spec.ts'   # 4a: each proves its flipped decoder reads no legacy `amountMinorUnits` / `dayKey`; pass F (OR-4): `dayKey` is the staff sheet's draft day (`StaffEditDraft`), never stored
gate 'flip 1 · legacy mappers' -wF "${M1[@]}" -- "${STORE[@]}" "${NOT_FS[@]}"
gate 'flip 1 · removed document keys' -F "${K1[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" \
  ':(exclude)libs/infrastructure/firebase/firestore/src/event-repository.adapter*'
gate "flip 1 · coupons' enabled" -wF -e enabled -- \
  ':(glob)apps/functions/src/**/*coupon*' ':(glob)apps/functions/src/**/*grant*' \
  ':(glob)libs/infrastructure/**/*coupon*' ':(glob)libs/infrastructure/**/*grant*' \
  libs/domains/src/*/pipelines tools/seed/promotions.mjs tools/seed/fixtures \
  apps/web/e2e/support/seed-firestore.ts \
  ':(exclude)tools/seed/fixtures/loyalty.fixtures.ts'   # flip 3: RewardCatalogItem.enabled is the reward's own field, no coupon's
gate 'flip 1 · Law 6 money names' -wF "${L1[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" "${WIRE_FILES[@]}"
gate 'flip 1 · Law 6 status keys' -F -e "'status'" -e "['status']" \
  -- "${STORE[@]}" "${NOT_FS[@]}" "${WIRE_FILES[@]}" \
  ':(exclude)libs/infrastructure/firebase/firestore/src/position-repository.adapter*' \
  ':(exclude)libs/infrastructure/firebase/firestore/src/loyalty-activity-reader.adapter*' \
  ':(exclude)apps/web/e2e/booking-core.spec.ts' \
  ':(exclude)apps/functions/src/edge.spec.ts'   # 4a: its throw-site scanner's comment spells the HttpsError status argument `'status'`, no document key
index_gate 'flip 1 · indexes' \
  appointments,appointmentNotes,appointmentPhotos,barberBusy,capacity,scheduleExceptions,barberSchedules,barberLeadTimeSamples,waitlistRequests,services,serviceCategories,barbers,locations,notifications,coupons,couponGrants,giftVouchers,auditLog,clientStats,restricted,backfillJobs,customers \
  'Iso$|^timeSlot|^at$|^(dayKey|dayKeys|enabled|state|userId|issuedToUserId|clientUserId|subjectUserIds)$'
# 2. Flip 2.
gate 'flip 2 · legacy mappers and classes' -wF "${W2[@]}" -- "${STORE2[@]}" "${REVIEW[@]}" "${NOT_FS[@]}"
gate 'flip 2 · status maps'                -F  "${S2[@]}" -- "${STORE2[@]}" "${NOT_FS[@]}"
gate 'flip 2 · otp, user and session keys' -F  "${K2[@]}" -- "${IDENTITY[@]}" "${NOT_FS[@]}"
gate 'flip 2 · rebound tokens'             -wF "${T2[@]}" -- libs/features apps/web/src libs/infrastructure "${NOT_FS[@]}"
gate 'flip 2 · stale pointers to deleted files' -F "${F2[@]}" -- "${STORE2[@]}" "${NOT_FS[@]}" \
  ':(exclude)tools/verify/bundle/initial-bundle.spec.mjs'
gate 'flip 2 · P3/P4 legacy ids and form value objects' -E -e 'UserId\.create\(' -e 'User\.reconstitute\(' \
  -e 'as UserId([^A-Za-z0-9_]|$)' -e 'FirstName\.create\(' -e 'LastName\.create\(' -e 'BirthDate\.create\(' \
  -- "${WEB_P34[@]}" "${NOT_FS[@]}"
gate 'flip 2 · libs/domain/models has no importer' -F -e '@creativo/domain/models' \
  -- apps libs tools "${NOT_FS[@]}"
gate 'flip 2 · no project reference to libs/domain/models' -F -e 'domain/models/tsconfig' \
  -- '*.json'
gate 'flip 2 · functions off the identity legacy libs' -F \
  -e '@creativo/application/identity' -e '@creativo/domain/identity' -e '@creativo/domain/models' \
  -e 'libs/application/identity/' -e 'libs/domain/identity/' -e 'libs/domain/models/' \
  -- apps/functions "${NOT_FS[@]}"
index_gate 'flip 2 · indexes' users,otps,impersonationSessions,customers \
  '^(consumedAt|createdAt|expiresAt|startedAt|endedAt|registration|scope|destinationType|purpose)$'
# 3. Law 9 (port composition).
gate 'flip 2 · Law 9 no Pick/Omit of a *Ports type'   -E -e "$SLICE" -- "${CODE[@]}"
gate 'flip 2 · Law 9 ports tier holds no Pick/Omit'   -E -e '(^|[^A-Za-z0-9_])(Pick|Omit)<' -- libs/domains/src/*/ports
gate 'flip 2 · Law 9 no bundle record outside ports'  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? = \{' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 2 · Law 9 inline member in a *Ports intersection' -E \
  -e 'Ports(<[^>]*>)? = [^;]*&[[:space:]]*\{' -e 'Ports(<[^>]*>)? =[[:space:]]*$' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 2 · Law 9 pipeline XPorts hold no record' -E -e 'export type [A-Za-z0-9_]+Ports = [^;]*\{' \
  -- libs/domains/src/*/pipelines
gate 'flip 2 · Law 9 adapters return bundles'         -E \
  -e '\): (Pick<|SendOtp([^A-Za-z0-9_]|$)|OtpCrypto([^A-Za-z0-9_]|$)|AuthClaimsPorts|CryptoPorts)' \
  -- apps/functions/src/adapters libs/infrastructure
gate 'flip 2 · Law 9 adapter factories return *Ports' -E \
  -e "^export const [a-zA-Z]+ = (<[^>]*>)?\\([^)]*\\): ${NOT_PORTS}([^A-Za-z0-9_]|\$)" \
  -- 'apps/functions/src/adapters/*.adapter.ts' 'libs/infrastructure/**/*.adapter.ts' \
  ':(exclude)apps/functions/src/adapters/firestore-tx.adapter.ts'
gate 'flip 2 · Law 9 no port function type outside ports' -E \
  -e '^export type [A-Z][A-Za-z0-9_]* =[[:space:]]*(<[^>]*>)?\([^)]*\)[[:space:]]*=>' \
  -- libs/domains/src/*/pipelines apps/functions/src libs/infrastructure
gate 'flip 2 · Law 9 retired bundles'                 -wF "${R9[@]}" -- "${CODE[@]}"
gate 'flip 2 · Law 9 retired local record (functions)' -wF -e Primitives -- apps/functions/src
review 'flip 2 · Law 9 *Ports aliases outside ports/pipelines (expect only intersections: FirestorePorts, EdgePorts, ServerPorts)' \
  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? =' -- "${CODE[@]}" \
  ':(exclude)libs/domains/src/*/ports/**' ':(exclude)libs/domains/src/*/pipelines/**'
review 'flip 2 · stores and components' -F -e '.status.kind' -e 'fullName()' -e '.firstName.value' \
  -e '.lastName.value' -e '.phone.value' -e '.email?.value' -e 'toISODate()' -e 'profileCompletion(' \
  -- "${REVIEW[@]}"
[ "$FAILED" = 0 ] && echo 'flip 2 gate: PASS' || echo 'flip 2 gate: FAIL'
