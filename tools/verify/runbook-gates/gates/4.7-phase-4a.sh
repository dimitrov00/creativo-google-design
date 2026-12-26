FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
# NO `\b` anywhere: git 2.45's ERE on macOS never matches it, so a `\b` gate always says ok.
# Word ends are `-w`, or an explicit class `([^A-Za-z0-9_]|$)`; whitespace is `[[:space:]]`.
# History only: docs/** and the constitution's REMOVED sentences. Phase 4b dropped the two
# deleted trees and tsconfig.base.json/.nxignore (clean since the deletion), so gates 1–2
# run over the whole tree.
LEGACY=(':!docs/**' ':!CLAUDE.md' ':!AGENTS.md')
# A comment line. Provenance and the specs' `dead:` notes name retired words on purpose (4A-13).
COMMENT_LINE='^[[:space:]]*(\*|//|/\*)'
NOT_COMMENT=(--and --not -e "$COMMENT_LINE")
DATES4A='ZonedDateTime|CalendarDay|TimeSlot'
WIRE4A='LegacyWireCode|LEGACY_WIRE_CODE|LEGACY_WIRE_CODE_BY_CODE|WIRE_FIELD_NAME|WIRE_ZONE|LEGACY_FIELD_OF|FIELD_OF_LOCATOR|wallIso|serverCode|startIso|atIso|endIso|arrivedAtIso|amountMinorUnits|priceMinorUnits|wordError'
TOKENS4A='AUTH_GATEWAY|OTP_CLIENT|AUTH_DEPLOYMENT|BOOKING_GATEWAY|WAITLIST_GATEWAY|BOOKING_DRAFT_STORE|KEY_VALUE_STORE|ID_GENERATOR|FEATURE_FLAGS|AVATAR_UPLOADER|MEDIA_READER|REWARD_PROGRESS_READER|CONTACT_CHANGE_PORT|provideFeatureFlags|writeOwnProfile|loadOtp|setClaims'
ZONES4A='TENANT_ZONE|TENANT_ZONE_PORTS|TenantZonePorts|tenantTimeZone|WIRE_ZONE|LOYALTY_SHOP_ZONE|APPOINTMENTS_ZONE|STAFF_ZONE'

# 1. No legacy import or lazy import anywhere else (code, specs, fixtures, tools, mjs, md).
gate '4a · legacy aliases' -E "@creativo/(application|domain)/" -- "${LEGACY[@]}"
# Library tsconfigs reference the legacy libs RELATIVELY with no `libs/` segment
# ("../../../application/shared/tsconfig.lib.json") — 27 lines in 9 files on e9d1ca4, 3 of them apps.
gate '4a · legacy project references' -E '"path": "(\.\./)+(libs/)?(application|domain)/[a-z-]+/tsconfig' -- \
  'apps/**/tsconfig*.json' 'libs/**/tsconfig*.json'
# 2. No date classes / Luxon / dinero anywhere (the money spec's dinero cross-check went in 4b).
gate '4a · luxon/dinero' -E "from '(luxon|dinero\.js)'" -- "${LEGACY[@]}"
gate '4a · ZonedDateTime/CalendarDay/TimeSlot' -wE -e "$DATES4A" "${NOT_COMMENT[@]}" -- \
  'apps/**/*.ts' 'libs/features/**' 'libs/infrastructure/**' 'libs/ui/**' 'tools/**' \
  ':!**/*.md'
# Stores read time and ids through CLOCK_PORTS / ID_PORTS only (their prose included).
gate '4a · wall clock in stores' -E "Date\.now\(\)|Math\.random\(\)|crypto\.randomUUID\(" -- \
  'libs/features/**/*.store.ts'
# The files P4–P7 rewrite: no device-clock read (`new Date()` with no argument, `Date.now()`)
# outside comments, except 4A-13's named UI-only shapes (nonces, draft/guest ids, photo file
# names; grid-gesture.ts's animation frames). `new Date(ms)` for Intl formatting is not a read.
gate '4a · wall clock in rewritten features' -E -e 'new Date\(\)|Date\.now\(\)' \
  --and --not -e '^[[:space:]]*(\*|//)' \
  --and --not -e 'nonce: Date\.now\(\)|Date\.now\(\)\.toString\(36\)|photo-\$\{Date\.now\(\)\}' -- \
  'libs/features/staff/dashboard/src/**/*.ts' 'libs/features/staff/client-card/src/**/*.ts' \
  'libs/features/admin/loyalty/src/**/*.ts' 'libs/features/client/booking/src/**/*.ts' \
  'libs/features/client/appointments/src/**/*.ts' ':!**/*.spec.ts' ':!**/testing/**' \
  ':!libs/features/staff/dashboard/src/lib/time-grid/grid-gesture.ts'
# The staff day's private zone engines are deleted, not re-sourced (P6, Law 7).
gate '4a · private zone engines' -wE "shopInstantIso|shopWallClockUtc|shopMinuteOfDay|shopMinuteAfter|shopClock" -- \
  libs/features
gate '4a · attempt ids' -E "attemptId: crypto\.randomUUID|attempt_\\$\{Date\.now" -- 'libs/features/**/*.ts'
# 3. Every error dictionary in its home (Law 7.5): the `@creativo/domains/<owner>/errors` tier since the owner's
# ruling of 2026-10-23 (`libs/domains/src/*/errors/*.error.ts`), and `PrimitiveErrorCode` in
# `primitives/primitive.error.ts` below it (4a wrote "in primitives"). `MoveRefusal`/`MoveRefusalReason`
# (components, the shell's view state, no errorCode) are not dictionaries of this law; the
# system-tier unions `StaffEditGuardRefusal` and `MoveError` stay by name (4A-6).
gate '4a · dictionaries outside their home' -E "export const [A-Za-z]*(ErrorCode|RefusalCode) = \{" -- \
  'libs/domains/src' ':!libs/domains/src/*/errors/**' ':!libs/domains/src/foundation/primitives/primitive.error.ts'
gate '4a · moved error structs outside the error tier' -wE "export (const|type) (CarriedSeatRefusal|CancellationRefusal|MoveCarriedSeatUnplaceable|StaffEditError|StaffEditInvalidCommand|StaffEditForbidden|StaffEditStale|StaffEditBeforeArrival|StaffEditOverlaps)" -- \
  'libs/domains/src' ':!libs/domains/src/*/errors/**'
# 4. The retired wire and legacy tokens.
# `dayKey` is NOT here: it is a stored capacity-entry field and a DOM attribute; the waitlist
# wire's `dayKey` is covered by the waitlist wire spec. libs/features/shared/visits stays out:
# its fixtures and specs name a seat by a `startIso` TEST INPUT (an ISO wall time they read in
# the fixture zone, never a wire field) — the visit shim that spoke the legacy words is deleted
# (UI residue cleanup, §4.9 gate 1).
# The visit editor's VM money fields ARE renamed in 4a (P6), so the editor is NOT excluded.
gate '4a · legacy wire' -wE -e "$WIRE4A" "${NOT_COMMENT[@]}" -- \
  apps/functions/src libs/infrastructure libs/features tools/verify libs/domains/src \
  ':!libs/features/shared/visits/**' \
  ':!apps/functions/src/wire/booking.wire.spec.ts'   # proves the flipped tip decoder ignores a legacy `amountMinorUnits` and titles the deleted `LEGACY_FIELD_OF` (§4.2's booking-core.spec.ts precedent)
gate '4a · legacy tokens' -wE -e "$TOKENS4A" "${NOT_COMMENT[@]}" -- \
  apps libs/features libs/infrastructure libs/ui libs/domains/src tools ':!**/*.md'
# `CLOCK` alone is a prose word ("THE WALL CLOCK"): gate only its token uses.
gate '4a · legacy CLOCK token' -E "(inject\(|provide: |\{ |, )CLOCK([^A-Za-z0-9_]|$)" -- \
  apps libs/features libs/infrastructure libs/ui tools ':!**/*.md' ':!**/*.css'
gate '4a · legacy principal' -E "kind === 'active'|kind !== 'active'|kind === 'anonymous'|\.uid\.value|roleFromPrimitive|principalHasRole" -- \
  apps libs/features libs/infrastructure
# The class-form lazy row, without -w: under -w `adapter: (` before `(m)` never matches.
gate '4a · class form (lazy rows)' -E "adapter: \(" -- apps libs/infrastructure libs/features
gate '4a · class form' -wE "LazyAdapterHost|SystemClock|CryptoIdGenerator|FirebaseAuthGateway|CallableOtpClient|CallableBookingGateway|CallableWaitlistGateway|SessionStorageDraftStore|LocalStorageKeyValueStore|FirebaseStorageAvatarUploader|StorageMediaReader|InMemoryAvatars" -- \
  apps libs/infrastructure libs/features
# No class outside Angular, no Error subclass (4A-14). tools/verify's own script classes are out of scope.
# `Error` as a whole word (pass F): Angular's own `ErrorHandler` is a framework class the
# web's `ReportingErrorHandler` extends (OR-34), not an Error subclass.
gate '4a · non-Angular classes' -E "class (LoadedScope|LazyAdapterScope|LazyPortLoadError)|extends Error([^A-Za-z0-9_]|\$)" -- \
  apps libs/infrastructure libs/features ':!**/*.md'
# 5. The zone lives on the location only (4A-11, F-4): no zone literal, no tenant-zone name.
gate '4a · zone literals' -F "'Europe/Sofia'" -- 'libs/features/**/*.ts' 'libs/infrastructure/**/*.ts' \
  'apps/web/src/**/*.ts' 'apps/functions/src/**/*.ts' \
  ':!**/*.spec.ts' ':!**/testing/**' \
  ':!libs/features/marketing/landing/src/lib/content/landing-content.ts' \
  ':!apps/functions/src/lib/cron-zone.ts'    # the deploy-time cron option, OQ-2
# Product code and its specs; the seed tools' and e2e helpers' own local constants (they build
# the seeded locations) are out of scope. The visit shim's exemption went with the shim (UI
# residue cleanup, 2026-10-23): no file of the UI layer is excluded from either zone gate.
gate '4a · tenant zone names' -wE -e "$ZONES4A" "${NOT_COMMENT[@]}" -- \
  apps/functions/src apps/web/src libs/domains/src libs/features libs/infrastructure \
  ':!**/*.md' \
  ':!apps/functions/src/main.spec.ts'   # asserts `tenantTimeZone` is ABSENT from the bound bundle (the same precedent)
# The tools and e2e helpers keep their own zone CONSTANTS (they build the seeded locations), but
# never bind the retired PORT: a pipeline that read `tenantTimeZone` takes LocationLoadPorts &
# DefaultLocationPorts now (4A-11), and the seed runs `projectClientStats` itself (integrator, §8.1).
gate '4a · no tenant-zone port bound by the tools' -wE "TENANT_ZONE_PORTS|TenantZonePorts|tenantTimeZone" -- \
  tools apps/web/e2e ':!**/*.md'
# 6. Law 9. The lint rule's own doc and spec strings name `Pick<SchedulingPorts, …>` on purpose.
gate '4a · no sliced ports' -E "(Pick|Omit)<[A-Za-z]*Ports([^A-Za-z0-9_]|$)" -- apps libs tools \
  ':!tools/lint-rules/no-sliced-ports.mjs' ':!tools/lint-rules/no-sliced-ports.spec.mjs'
gate '4a · one home for the moved types' -wE "export (type|const) (EditCommandInput|StaffDiscountRequest|AddedSeatSubject|BookSeatRequest|RescheduleSeatRequest|RequestedSubjectInput|RequestedSeatInput|CommitSeatRequest|CommitSubject|CommitSubjectRole|MoveCartSeatInput|MoveSubjectRole|WaitlistAskInput|WaitlistAskDayInput|ProfileEdits|BackfillPageResult|EditCommand|ResizeEdge|RequestedSubjectRole|MoveRider|ChairTime)" -- \
  libs/domains/src/*/pipelines libs/domains/src/*/systems
# 7. The nested voucher fixture is gone.
gate '4a · nested vouchers' -wE "balanceMinorUnits|currencyCode|issuedAt" -- libs/domains/src/*/testing tools/seed
# 8. The project graph: no edge from a project outside the legacy libs into one inside.
#    Superseded by §4.8 gate 8 since Phase 4b (no legacy project is left, so this is trivially ok).
GRAPH4A="${TMPDIR:-/tmp}/phase-4a-graph.json"
if pnpm nx graph --file="$GRAPH4A" >/dev/null 2>&1 && node -e '
  const { nodes, dependencies } = require(process.argv[1]).graph;
  const legacy = new Set(Object.keys(nodes).filter((n) => /^libs\/(application|domain)\//.test(nodes[n].data.root)));
  const bad = Object.entries(dependencies).filter(([source]) => !legacy.has(source))
    .flatMap(([source, deps]) => deps.filter((d) => legacy.has(d.target)).map((d) => `${source} -> ${d.target}`));
  for (const edge of bad) console.log(`nx graph: ${edge}`);
  process.exit(bad.length ? 1 : 0);
' "$GRAPH4A"; then echo 'ok    4a · no graph edge into the legacy libs'; else echo 'FAIL  4a · no graph edge into the legacy libs'; FAILED=1; fi
review '4a · retired names in comments (provenance and dead: notes — 4b sweeps them, 4A-13)' \
  -wE -e "$DATES4A|$WIRE4A|$TOKENS4A|$ZONES4A" --and -e "$COMMENT_LINE" -- apps libs tools "${LEGACY[@]}" ':!**/*.md'
[ "$FAILED" = 0 ] && echo 'phase-4a gate: PASS' || echo 'phase-4a gate: FAIL'
