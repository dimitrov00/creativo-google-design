cd "$(git rev-parse --show-toplevel)" || echo 'ERROR run this inside the repository'

# Every file that touches a stored body. libs/application and libs/domain were
# deleted in Phase 4b; libs/ecs-core has its own Law-6 lint, but its pipelines
# are new code that must not learn an old name (flip 1).
STORE=(apps/functions/src libs/infrastructure tools/seed tools/seed-dev-catalog.mjs
       apps/web/e2e apps/web/src/testing tools/verify firestore.rules
       libs/ecs-core/src/pipelines)
# Stores and components: review, not gate (see above).
REVIEW=(libs/features apps/web/src/app)
# Not Firestore: the sessionStorage booking draft (blueprint §4.2) and prose.
NOT_FS=(':(exclude)libs/infrastructure/web-storage/**' ':(exclude)*.md')
# Exclude the gate scripts themselves (which spell the banned patterns they guard).
ALLOW=(':(exclude)tools/verify/runbook-gates/gates/**')
# The frozen callable wire (flip-1 plan F1-3) kept today's wire spellings until
# Phase 4's callableClient. Phase 4a flipped the wire (phase-4a plan 4A-4): the
# list is EMPTY, so the wire, money and status gates run over the former wire
# files too (§4.6's retired rows). Never re-add an entry.
WIRE_FILES=()

# Today's spellings each flip removes, and the legacy mappers that read them.
W1=(-e timeSlot -e weeklyPattern -e byVariant -e tipMinorUnits -e balanceAfterMinorUnits
    -e initialValueMinorUnits -e balanceMinorUnits -e lifetimeSpendMinor -e writtenAtIso
    -e takenAtIso -e sampledAtIso -e createdAtIso -e sentAtIso -e readAtIso -e usedAtIso
    -e expiredAtIso -e revokedAtIso -e scheduledForIso -e dayKeys -e firstVisitAt
    -e firstVisitAtMs -e issuedToUserId -e clientUserId -e grantedAt -e issuedAt -e bookedAt
    -e arrivedAt -e appliedAt -e reversedAt -e voidedAt -e finishedAt -e deepLink -e ownerId)
# Wire spellings: gone from documents, kept on the frozen wire only (WIRE_FILES).
WW=(-e startIso -e endIso -e atIso -e arrivedAtIso -e dayKey -e amountMinorUnits)
M1=(-e appointmentFromDocument -e appointmentToDocument -e placementFromDocument
    -e inferredPlacementFromDocument -e subjectUserIdsFromDocument -e stoodSeatPairsFromDocument
    -e seatOutcomeFromDocument -e seatOutcomeToDocument -e seatTipFromDocument
    -e arrivedAtFromDocument -e bookedAtFromDocument -e contactFromDocument
    -e discountsFromDocument -e voucherRedemptionsFromDocument -e catalogTermsFromDocument
    -e exceptionFromDocument -e exceptionToDocument -e waitlistFromDocument -e waitlistToDocument
    -e giftVoucherFromDocument -e giftVoucherToDocument -e clientStatsFromDocument
    -e clientStatsToDocument -e clientMoneyFromDocument -e clientMoneyToDocument
    -e policyJobFromDocument -e policyJobToDocument -e notificationToDocument
    -e auditEntryToDocument -e couponValueFromDocument -e couponValueToDocument
    -e couponFromPersistence -e couponToPersistence -e couponValueToPersistence
    -e busyContributionsOf -e persistedChairTimesOf -e toShop -e toService -e toSchedule
    -e auditEntryIdFor -e planAuditEntries -e loadAudience -e toEcsAppointment)
K1=(-e "['hours']" -e "hours:" -e "['timezone']" -e "timezone:" -e "['days']"
    -e "FieldPath('days'" -e "['busy']" -e "'status.kind'" -e "'state.kind'"
    -e "'timeSlot." -e "['readAtIso']" -e "['zone']" -e "['cover']" -e "['avatar']"
    -e "['geo']" -e "['composition']")
L1=(-e priceMinorUnits -e catalogPriceMinorUnits -e currencyCode)
# Flip 2 (flip-2 plan §6). Its scope adds the ports tier and the test support.
STORE2=("${STORE[@]}" libs/ecs-core/src/ports libs/ecs-core/src/testing)
# Legacy mappers, shims and classes that read or wrote the old bodies (whole words).
W2=(-e accountStatusFromDocument -e accountStatusToDocument -e registeredToPersistence
    -e storedStatusOf -e StoredAccountStatus -e UserRecordSnapshot -e ProvisionedUser
    -e otpDestinationFromRaw -e otpDestinationValue -e OtpDestination
    -e expiresAtIso -e consumedAtIso -e startedAtIso -e endedAtIso
    -e FirestoreUserRepository -e FirestoreOtpRepository -e FirebaseAuthTokenAdapter
    -e NodeOtpCrypto -e FixedCodeOtpCrypto -e ConsoleLogOtpSender
    -e FirestoreProfileAdapter -e FirestoreUserSearchAdapter -e FirestoreImpersonationAdapter
    -e AuthStateService -e SessionClaims -e userDocRef -e usersCollection
    -e impersonationSessionDocRef -e impersonationSessionsCollection)
# The users / impersonation status maps (exact strings) — never `status: { kind`
# alone, which matches flip 1's symbolic seed plans.
S2=(-e "status: { kind: 'active'" -e "status: { kind: 'blocked'" -e "status: { kind: 'absent'"
    -e "status: { kind: 'frozen'" -e "kind: 'ended'" -e "kind: 'unreadable'" -e "kind: 'stored'"
    -e "untilIso")
# Removed otp / user / session document keys (exact strings), identity files only.
K2=(-e "['expiresAt']" -e "['consumedAt']" -e "['createdAt']" -e "['startedAt']" -e "['endedAt']"
    -e "'consumedAt'" -e "'createdAt'" -e "expiresAt:" -e "consumedAt:" -e "createdAt:"
    -e "startedAt:" -e "endedAt:" -e "'status.kind'" -e "['status']" -e "'status'"
    -e "['destinationType']" -e "['purpose']" -e "['scope']" -e "['registration']")
# Tokens and doubles flip 2 rebinds (whole words: PROFILE_PORTS is not PROFILE_PORT).
T2=(-e PROFILE_PORT -e USER_SEARCH_PORT -e IMPERSONATION_PORT -e ProfilePort
    -e UserSearchPort -e ImpersonationPort -e UserSearchResult -e InMemoryProfilePort
    -e HeldProfilePort -e UpdateProfileUseCase)
# Stale pointers to the files flip 2 deletes (exact strings; W2 names classes, not paths).
F2=(-e firestore-user-repository -e firestore-otp-repository -e firebase-auth-token-adapter
    -e node-otp-crypto -e fixed-code-otp-crypto -e console-otp-sender.ts -e 'lib/otp/'
    -e otp-repository.port -e user-repository.port -e auth-token.port
    -e profile.adapter -e user-search.adapter -e auth-state.service)
# The flip-2 web directories: legacy ids and form value objects (flip-2 plan §3.5).
WEB_P34=(libs/features/client/account-state libs/features/client/profile libs/features/client/onboarding
         libs/features/client/booking libs/features/client/account libs/features/client/appointments
         libs/features/shared/shell libs/features/staff/client-card libs/features/staff/dashboard)
# Law 9 — every code file of the monorepo (the lint rule's own fixtures excluded).
CODE=(apps libs tools ':(exclude)*.md' ':(exclude)tools/lint-rules/**')
# A Pick/Omit whose sliced type names a *Ports type (one line; the lint rule catches the rest).
SLICE='(^|[^A-Za-z0-9_])(Pick|Omit)<[[:space:]]*(readonly[[:space:]]+)?[A-Za-z0-9_.]*Ports([^A-Za-z0-9_]|$)'
# A type name that does NOT end in `Ports` (ERE has no negative suffix; one alternative per letter).
NOT_PORTS='[A-Z]([A-Za-z0-9_]*[A-Za-rt-z0-9_]|[A-Za-z0-9_]*[A-Za-su-z0-9_]s|[A-Za-z0-9_]*[A-Za-qs-z0-9_]ts|[A-Za-z0-9_]*[A-Za-np-z0-9_]rts|[A-Za-z0-9_]*[A-OQ-Za-z0-9_]orts)'
# Bundles and aliases flip 2 retires (whole words; OtpCryptoPorts is not CryptoPorts).
R9=(-e AccountReadPorts -e AuthClaimsPorts -e CryptoPorts)
# Flip 3 (flip-3 plan §6; §4.3 restates them in its own block).
W3=(-e lastQualifiedAt -e publishedAt -e withdrawnAt -e announcedAt -e earnedAt
    -e redeemedAt -e retiredAt -e brokenAt)
M3=(-e loyaltyAccountFromDocument -e badgeProgressFromDocument -e seasonProgressFromDocument
    -e ledgerEntryFromDocument -e activityEntryFromDocument -e badgeCategoryFromDocument
    -e badgeSeriesFromDocument -e seasonFromDocument -e tierDefinitionFromDocument
    -e rewardCatalogItemFromDocument -e loyaltyCatalogFromDocuments -e streakScheduleFromDocument
    -e streakScheduleToDocument -e streakDefinitionVersionFromDocument
    -e streakDefinitionVersionToDocument -e streakDefinitionToDocument -e streakStateToDocument
    -e clientJournalEntryId -e streakDefinitionVersionId -e traceStreak -e projectStreak
    -e ledgerRefOf -e ACTIVITY_EFFECT_KINDS -e LOYALTY_CATALOG_COLLECTIONS)
# A streak MAP read is §4.3's regex K3m: the index scan `account.streaks[i]` is Law 3's loop.
K3=(-e "'effect.kind'" -e "['updatedAt']" -e "['createdAt']" -e "publicLabel"
    -e "visibility == 'client'" -e "visibility: 'client'" -e "'visibility'" -e "streaks.cadence"
    -e "Object.keys(account.streaks" -e "Object.values(account.streaks" -e "Object.entries(account.streaks"
    -e "streakSchedules")
# Flip 4 (flip-4 plan §6; §4.4 restates them in its own block). W4z and K4 are
# scoped to the flip's own files there (FLIPPED4): other files spell them for other reasons.
W4=(-e startDateIso)
W4z=(-e timezone)
K4=(-e "['timezone']" -e "timezone:" -e "&& { applyUrl" -e "&& { locationId"
    -e "(startsLabel &&" -e "['status']" -e "'status'" -e "position.status" -e ".status ==="
    -e "startDate.toISO" -e ".startDate." -e "localized.get(" -e ".get(this.transloco" -e ".id.value"
    -e "{{ course.enrollmentStatus }}" -e "{{ position.positionStatus }}" -e "{{ position.status }}")

FAILED=0
gate() {   # gate <label> <git-grep flags…> -- <pathspecs…>: passes when nothing matches
  local label=$1; shift
  git grep --untracked -nI "$@" "${ALLOW[@]}"
  case $? in
    0) echo "FAIL  $label"; FAILED=1 ;;
    1) echo "ok    $label" ;;
    *) echo "ERROR $label"; FAILED=1 ;;
  esac
}
review() { # the same search, informational
  local label=$1; shift
  echo "----  review: $label"
  git grep --untracked -nI "$@" "${ALLOW[@]}" || echo "      (none)"
}
index_gate() { # index_gate <label> <groups,comma,separated> <removed-name regex>
  local label=$1
  if node -e '
    const groups = new Set(process.argv[1].split(","));
    const removed = new RegExp(process.argv[2]);
    const law6 = /[.]|^(kind|type|status)$/; // Law 6: root keys, domain-prefixed tags
    const { indexes = [], fieldOverrides = [] } =
      require(process.cwd() + "/firestore.indexes.json");
    // An override with `indexes: []` only switches indexing off, so it may name
    // a key that is still stored but no longer queried (flip 1: subjectUserIds).
    const paths = [
      ...indexes.filter((i) => groups.has(i.collectionGroup))
        .flatMap((i) => i.fields.map((f) => [i.collectionGroup, f.fieldPath])),
      ...fieldOverrides.filter((o) => groups.has(o.collectionGroup) && o.indexes.length > 0)
        .map((o) => [o.collectionGroup, o.fieldPath]),
    ];
    const bad = paths.filter(([, p]) => removed.test(p) || law6.test(p));
    for (const [g, p] of bad) console.log(`firestore.indexes.json: ${g} -> ${p}`);
    process.exit(bad.length ? 1 : 0);
  ' "$2" "$3"; then echo "ok    $label"; else echo "FAIL  $label"; FAILED=1; fi
}
