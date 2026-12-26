cd "$(git rev-parse --show-toplevel)" || echo 'ERROR run this inside the repository'
STORE=(apps/functions/src libs/infrastructure tools/seed tools/seed-dev-catalog.mjs
       apps/web/e2e apps/web/src/testing tools/verify firestore.rules
       libs/domains/src/*/pipelines libs/domains/src/*/ports libs/domains/src/*/testing)
REVIEW=(libs/features apps/web/src/app)
NOT_FS=(':(exclude)libs/infrastructure/browser/src/storage/**' ':(exclude)*.md')
# The frozen publish wire (F3-3): it still spells the nested draft and today's words.
WIRE3=(':(exclude)apps/functions/src/wire/loyalty.wire.ts' ':(exclude)apps/functions/src/wire/loyalty.wire.spec.ts'
       ':(exclude)libs/infrastructure/firebase/firestore/src/streak-publish-gateway.adapter.ts'
       ':(exclude)libs/infrastructure/firebase/firestore/src/streak-publish-gateway.adapter.spec.ts')
# The flip's directories: no legacy engagement import may survive (F3-14).
FLIPPED=(apps/functions libs/features/customer-record libs/features/loyalty-management
         libs/features/visit-browser apps/web/e2e
         ':(glob)libs/infrastructure/firebase/firestore/src/loyalty/*loyalty*'
         ':(glob)libs/infrastructure/firebase/firestore/src/loyalty/*streak*'
         libs/features/staff-calendar/src/lib/visit-editor/staff-visit-editor.spec.ts)

# Removed document fields (whole words; runbook W3).
W3=(-e lastQualifiedAt -e publishedAt -e withdrawnAt -e announcedAt -e earnedAt
    -e redeemedAt -e retiredAt -e brokenAt)
# Legacy mappers and projector exports that read or wrote the old bodies (whole words).
M3=(-e loyaltyAccountFromDocument -e badgeProgressFromDocument -e seasonProgressFromDocument
    -e ledgerEntryFromDocument -e activityEntryFromDocument -e badgeCategoryFromDocument
    -e badgeSeriesFromDocument -e seasonFromDocument -e tierDefinitionFromDocument
    -e rewardCatalogItemFromDocument -e loyaltyCatalogFromDocuments -e streakScheduleFromDocument
    -e streakScheduleToDocument -e streakDefinitionVersionFromDocument
    -e streakDefinitionVersionToDocument -e streakDefinitionToDocument -e streakStateToDocument
    -e clientJournalEntryId -e streakDefinitionVersionId -e traceStreak -e projectStreak
    -e ledgerRefOf -e ACTIVITY_EFFECT_KINDS -e LOYALTY_CATALOG_COLLECTIONS)
# Removed keys and map reads (exact strings). A streak MAP read is K3m below (regex): an index
# scan `account.streaks[i]` is Law 3's prescribed loop and must pass.
K3=(-e "'effect.kind'" -e "['updatedAt']" -e "['createdAt']" -e "publicLabel"
    -e "visibility == 'client'" -e "visibility: 'client'" -e "'visibility'" -e "streaks.cadence"
    -e "Object.keys(account.streaks" -e "Object.values(account.streaks" -e "Object.entries(account.streaks"
    -e "streakSchedules")
K3m="streaks\\[(['\"\`]|[A-Za-z_.]*[Ii]d\\])"
# Nested document shapes that never ride the wire (exact strings). `subject: { kind` is narrowed
# to the badge subject kinds (the booking seat's `subject: { kind: 'self' | 'guest' }` is flip 1's
# frozen wire), `available: { from` to the reward window (i18n's "Coupon available: {{label}}").
S3=(-e "phase: { kind" -e "phase.kind" -e "source: { kind" -e "actor: { kind" -e "effect: { kind"
    -e "window: { from" -e "qualify: {" -e "subject: { kind: 'service'" -e "subject: { kind: 'barber'"
    -e "subject: { kind: 'location'" -e "art: { path" -e "grants: { kind"
    -e "limits: {" -e "available: { from" -e "pointsExpiry: {" -e "heldBy: {" -e "via: 'rule'"
    -e "tier: { current" -e "override: {")
# i18n interpolation (`"protections": "Automatic protections: {{count}}"`) is no shape.
NOT_I18N=(':(exclude)libs/infrastructure/i18n/src/assets/**')
# Nested draft keys: gone everywhere but the frozen wire (exact strings).
D3=(-e "bookingHold: {" -e "protections: {" -e "clientPause: {" -e "repair: {"
    -e "qualifier: { kind" -e "interval: { kind")
# Tokens, classes and doubles the flip retires (whole words).
T3=(-e LOYALTY_READER -e LOYALTY_ACTIVITY_READER -e LOYALTY_CATALOG_READER
    -e STREAK_DEFINITION_REPOSITORY -e INVITATION_PORT -e LoyaltyReader -e LoyaltyActivityReader
    -e LoyaltyCatalogReader -e StreakDefinitionRepository -e InvitationPort
    -e InMemoryLoyaltyReader -e InMemoryLoyaltyActivityReader -e InMemoryLoyaltyCatalogReader
    -e InMemoryStreakDefinitionRepository -e HeldCatalogReader -e FirestoreLoyaltyReader
    -e FirestoreLoyaltyActivityReader -e FirestoreLoyaltyCatalogReader
    -e FirestoreStreakDefinitionRepository -e FirestoreInvitationAdapter
    -e FirestoreStreakDefinitionStore -e PublishStreakDefinitionUseCase
    -e ObserveStreakDefinitionUseCase -e PreviewStreakDefinitionUseCase
    -e CreateInvitationUseCase -e RedeemInvitationUseCase -e StreakPublishFailedError
    -e StreakPublishRefusedError -e loyaltyFixtures -e LoyaltyAccountFixture -e legacyCallable
    -e rhythmRuleUnavailable -e listLedgerTail -e LedgerEntryRef -e LoyaltyCatalogSession)
# The functions clock (P1) — scoped to apps/functions: the WEB clock (`libs/infrastructure/browser`,
# `SystemClock` bound to `CLOCK` in cfg) is not this flip's and stays (§7.1).
FCLOCK=(-e SystemClock -e FixedClock)
# Stale pointers to the files this flip deletes (exact strings).
F3=(-e invitation.adapter -e loyalty-reader.adapter -e loyalty-activity-reader.adapter
    -e loyalty-catalog-reader.adapter -e streak-definition-repository.adapter
    -e firestore-streak-definition-store -e publish-streak-definition.use-case
    -e 'lib/loyalty/' -e adapters/system-clock -e test-support/fixed-clock -e loyalty-document
    -e 'application/engagement/src/testing/fixtures' -e streak-projector -e SEED_DOMAIN_MODULES)
# Law 9 (copied from flip 2).
CODE=(apps libs tools ':(exclude)*.md' ':(exclude)tools/lint-rules/**')
SLICE='(^|[^A-Za-z0-9_])(Pick|Omit)<[[:space:]]*(readonly[[:space:]]+)?[A-Za-z0-9_.]*Ports([^A-Za-z0-9_]|$)'
NOT_PORTS='[A-Z]([A-Za-z0-9_]*[A-Za-rt-z0-9_]|[A-Za-z0-9_]*[A-Za-su-z0-9_]s|[A-Za-z0-9_]*[A-Za-qs-z0-9_]ts|[A-Za-z0-9_]*[A-Za-np-z0-9_]rts|[A-Za-z0-9_]*[A-OQ-Za-z0-9_]orts)'
R9=(-e AccountReadPorts -e AuthClaimsPorts -e CryptoPorts)

FAILED=0
gate() { local label=$1; shift
  git grep --untracked -nI "$@" "${ALLOW[@]}"
  case $? in 0) echo "FAIL  $label"; FAILED=1 ;; 1) echo "ok    $label" ;; *) echo "ERROR $label"; FAILED=1 ;; esac; }
review() { local label=$1; shift; echo "----  review: $label"; git grep --untracked -nI "$@" "${ALLOW[@]}" || echo "      (none)"; }

gate 'flip 3 · removed fields'            -wF "${W3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}"
gate 'flip 3 · legacy mappers'            -wF "${M3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}"
gate 'flip 3 · removed keys and map reads' -F "${K3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}" "${WIRE3[@]}"
gate 'flip 3 · no streak map read'        -E -e "$K3m" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}" "${WIRE3[@]}"
gate 'flip 3 · nested document shapes'    -F  "${S3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}" "${WIRE3[@]}" "${NOT_I18N[@]}"
gate 'flip 3 · nested draft off the wire' -F  "${D3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}" "${WIRE3[@]}" "${NOT_I18N[@]}"
gate 'flip 3 · retired tokens and classes' -wF "${T3[@]}" -- apps libs tools "${NOT_FS[@]}"
gate 'flip 3 · the functions clock is gone' -wF "${FCLOCK[@]}" -- apps/functions "${NOT_FS[@]}"
gate 'flip 3 · stale pointers to deleted files' -F "${F3[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}" \
  ':(exclude)tools/verify/bundle/initial-bundle.spec.mjs'
gate 'flip 3 · no legacy engagement import in the flipped directories' -F \
  -e '@creativo/application/engagement' -e '@creativo/domain/engagement' -- "${FLIPPED[@]}" "${NOT_FS[@]}"
gate 'flip 3 · functions off the engagement legacy libs' -F \
  -e 'libs/application/engagement/' -e 'libs/domain/engagement/' -e 'libs/application/shared/' -e 'libs/domain/kernel/' \
  -- apps/functions/src ':(glob)apps/functions/tsconfig*.json' "${NOT_FS[@]}"
# Since Phase 4b the barrel this gate grepped is deleted, and `git grep` on a missing positive
# pathspec says ok whatever it holds — the gate is an existence check now (§4.4's precedent).
[ ! -e libs/application/engagement ] && [ ! -e libs/domain/engagement ] \
  && echo 'ok    flip 3 · the legacy loyalty half is gone' || { echo 'FAIL  flip 3 · the legacy loyalty half is gone'; FAILED=1; }
gate 'flip 3 · journal rule on the flat key' -F -e "resource.data.visibility" -- firestore.rules
node -e '
  const groups = new Set(process.argv[1].split(","));
  const removed = /^(at|since|updatedAt|createdAt|publishedAt|withdrawnAt|effectiveFrom|redeemedAt|userId|visibility)$|Iso$|[.]|^(kind|type|status)$/;
  const { indexes = [], fieldOverrides = [] } = require(process.cwd() + "/firestore.indexes.json");
  const bad = [
    ...indexes.filter((i) => groups.has(i.collectionGroup)).flatMap((i) => i.fields.map((f) => [i.collectionGroup, f.fieldPath])),
    ...fieldOverrides.filter((o) => groups.has(o.collectionGroup) && o.indexes.length > 0).map((o) => [o.collectionGroup, o.fieldPath]),
  ].filter(([, p]) => removed.test(p));
  for (const [g, p] of bad) console.log(`firestore.indexes.json: ${g} -> ${p}`);
  const journal = indexes.filter((i) => i.collectionGroup === "clientJournal").map((i) => i.fields.map((f) => f.fieldPath).join(","));
  if (!journal.includes("customerId,journalVisibility,journalEffect,seq")) { console.log("firestore.indexes.json: clientJournal #21 not re-keyed"); process.exit(1); }
  process.exit(bad.length ? 1 : 0);
' invitations,redemptions,loyaltyAccounts,badgeProgress,seasonProgress,clientJournal,streakDefinitions,versions,badgeCategories,badgeSeries,seasons,tierDefinitions,rewardsCatalog \
  && echo 'ok    flip 3 · indexes' || { echo 'FAIL  flip 3 · indexes'; FAILED=1; }
# Law 9 (port composition) — flip 2's block, unchanged.
gate 'flip 3 · Law 9 no Pick/Omit of a *Ports type'   -E -e "$SLICE" -- "${CODE[@]}"
gate 'flip 3 · Law 9 ports tier holds no Pick/Omit'   -E -e '(^|[^A-Za-z0-9_])(Pick|Omit)<' -- libs/domains/src/*/ports
gate 'flip 3 · Law 9 no bundle record outside ports'  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? = \{' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 3 · Law 9 inline member in a *Ports intersection' -E \
  -e 'Ports(<[^>]*>)? = [^;]*&[[:space:]]*\{' -e 'Ports(<[^>]*>)? =[[:space:]]*$' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 3 · Law 9 pipeline XPorts hold no record' -E -e 'export type [A-Za-z0-9_]+Ports = [^;]*\{' \
  -- libs/domains/src/*/pipelines
gate 'flip 3 · Law 9 adapter factories return *Ports' -E \
  -e "^export const [a-zA-Z]+ = (<[^>]*>)?\\([^)]*\\): ${NOT_PORTS}([^A-Za-z0-9_]|\$)" \
  -- 'apps/functions/src/adapters/*.adapter.ts' 'libs/infrastructure/**/*.adapter.ts' \
  ':(exclude)apps/functions/src/adapters/firestore-tx.adapter.ts'
gate 'flip 3 · Law 9 no port function type outside ports' -E \
  -e '^export type [A-Z][A-Za-z0-9_]* =[[:space:]]*(<[^>]*>)?\([^)]*\)[[:space:]]*=>' \
  -- libs/domains/src/*/pipelines apps/functions/src libs/infrastructure
gate 'flip 3 · Law 9 retired bundles'                 -wF "${R9[@]}" -- "${CODE[@]}"
review 'flip 3 · Law 9 *Ports aliases outside ports/pipelines (expect only intersections: FirestorePorts, EdgePorts, ServerPorts)' \
  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? =' -- "${CODE[@]}" \
  ':(exclude)libs/domains/src/*/ports/**' ':(exclude)libs/domains/src/*/pipelines/**'
review 'flip 3 · lowercase loyalty literals in the flipped features (expect only words tables, i18n keys, test ids)' \
  -E -e "'(active|atRisk|inGrace|frozen|broken|kept|protected|repaired|missed|longestRhythm|firstVisit|grandfather|recompute|looser|stricter)'" \
  -- libs/features/customer-record libs/features/loyalty-management libs/features/visit-browser/src/lib/rhythm-rule
[ "$FAILED" = 0 ] && echo 'flip 3 gate: PASS' || echo 'flip 3 gate: FAIL'
