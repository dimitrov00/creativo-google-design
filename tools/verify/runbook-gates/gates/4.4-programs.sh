cd "$(git rev-parse --show-toplevel)" || echo 'ERROR run this inside the repository'
STORE=(apps/functions/src libs/infrastructure tools/seed tools/seed-dev-catalog.mjs
       apps/web/e2e apps/web/src/testing tools/verify firestore.rules
       libs/domains/src/*/pipelines libs/domains/src/*/ports libs/domains/src/*/testing)
REVIEW=(libs/features apps/web/src/app)
NOT_FS=(':(exclude)libs/infrastructure/web-storage/**' ':(exclude)*.md')
# The flip's own files: the programs adapter, the four features, the system, the pipeline, and the
# input component (its three form structs live in their own files since pass D's L-1 split).
FLIPPED4=(libs/features/admin/programs libs/features/marketing/careers
          libs/features/marketing/courses libs/features/marketing/events
          ':(glob)libs/infrastructure/**/*program*' ':(glob)libs/infrastructure/**/*position*'
          ':(glob)libs/infrastructure/**/*course*' ':(glob)libs/infrastructure/**/*event*'
          libs/domains/src/marketing/systems/programs.system.ts libs/domains/src/marketing/pipelines/program-content.pipeline.ts
          libs/domains/src/marketing/components/program-input.data.ts libs/domains/src/marketing/components/position-input.data.ts
          libs/domains/src/marketing/components/course-input.data.ts libs/domains/src/marketing/components/shop-event-input.data.ts)

# Removed document fields (whole words; runbook W4). `timezone` is scoped to the flip's files:
# `edge.ts`, `tenant-zone.ts` and the shop location's docs spell it for other reasons.
W4=(-e startDateIso)
W4z=(-e timezone)
# Removed keys, the old status spellings and conditional spreads (exact strings; runbook K4).
K4=(-e "['timezone']" -e "timezone:" -e "&& { applyUrl" -e "&& { locationId"
    -e "(startsLabel &&" -e "['status']" -e "'status'" -e "position.status" -e ".status ==="
    -e "startDate.toISO" -e ".startDate." -e "localized.get(" -e ".get(this.transloco" -e ".id.value"
    -e "{{ course.enrollmentStatus }}" -e "{{ position.positionStatus }}" -e "{{ position.status }}")
# Tokens, classes, helpers and constants the flip retires (whole words).
T4=(-e POSITION_REPOSITORY -e COURSE_REPOSITORY -e SHOP_EVENT_REPOSITORY
    -e PositionRepository -e CourseRepository -e ShopEventRepository
    -e FirestorePositionRepository -e FirestoreCourseRepository -e FirestoreEventRepository
    -e CreatePositionUseCase -e UpdatePositionUseCase -e CreateCourseUseCase -e UpdateCourseUseCase
    -e CreateShopEventUseCase -e UpdateShopEventUseCase -e ObserveOpenPositionsUseCase
    -e ObserveAllPositionsUseCase -e ObserveCoursesUseCase -e ObserveAllCoursesUseCase
    -e ObserveUpcomingShopEventsUseCase -e ObservePastShopEventsUseCase
    -e ShopEventId -e CourseEnrollmentStatus -e PROGRAMS_ZONE -e combineEventPages
    -e positionsCollection -e positionDocRef -e coursesCollection -e courseDocRef
    -e eventsCollection -e eventDocRef -e toResultUndefinedIfEmpty
    -e eventStartDateIso -e LocalizedInput)
# Stale pointers to the files and libraries this flip deletes (exact strings).
F4=(-e position-repository.adapter -e course-repository.adapter -e event-repository.adapter
    -e '@creativo/application/programs' -e '@creativo/domain/programs'
    -e 'libs/application/programs' -e 'libs/domain/programs'
    -e 'application/programs/' -e 'domain/programs/')
# Law 9 (copied from flip 3, unchanged).
CODE=(apps libs tools ':(exclude)*.md' ':(exclude)tools/lint-rules/**')
SLICE='(^|[^A-Za-z0-9_])(Pick|Omit)<[[:space:]]*(readonly[[:space:]]+)?[A-Za-z0-9_.]*Ports([^A-Za-z0-9_]|$)'
NOT_PORTS='[A-Z]([A-Za-z0-9_]*[A-Za-rt-z0-9_]|[A-Za-z0-9_]*[A-Za-su-z0-9_]s|[A-Za-z0-9_]*[A-Za-qs-z0-9_]ts|[A-Za-z0-9_]*[A-Za-np-z0-9_]rts|[A-Za-z0-9_]*[A-OQ-Za-z0-9_]orts)'
R9=(-e AccountReadPorts -e AuthClaimsPorts -e CryptoPorts)

FAILED=0
gate() { local label=$1; shift
  git grep --untracked -nI "$@" "${ALLOW[@]}"
  case $? in 0) echo "FAIL  $label"; FAILED=1 ;; 1) echo "ok    $label" ;; *) echo "ERROR $label"; FAILED=1 ;; esac; }
review() { local label=$1; shift; echo "----  review: $label"; git grep --untracked -nI "$@" "${ALLOW[@]}" || echo "      (none)"; }

gate 'flip 4 · removed fields'                 -wF "${W4[@]}" -- "${STORE[@]}" "${REVIEW[@]}" "${NOT_FS[@]}"
gate 'flip 4 · no zone field in the flip'      -wF "${W4z[@]}" -- "${FLIPPED4[@]}" "${NOT_FS[@]}"
gate 'flip 4 · removed keys and spreads'       -F  "${K4[@]}" -- "${FLIPPED4[@]}" "${NOT_FS[@]}"
gate 'flip 4 · retired tokens and classes'     -wF "${T4[@]}" -- apps libs tools "${NOT_FS[@]}"
gate 'flip 4 · stale pointers'                 -F  "${F4[@]}" -- apps libs tools tsconfig.base.json .nxignore "${NOT_FS[@]}"
[ ! -e libs/application/programs ] && [ ! -e libs/domain/programs ] \
  && echo 'ok    flip 4 · the legacy libraries are gone' || { echo 'FAIL  flip 4 · the legacy libraries are gone'; FAILED=1; }
RULES4=$(grep -cE 'match /(positions|courses|events)/\{[A-Za-z]+\} \{' firestore.rules)
WRITES4=$(grep -A2 -E 'match /(positions|courses|events)/\{' firestore.rules | grep -cE 'allow create, update: if isCatalogManager\(\) && notReadAs\(\) && valid(Position|Course|Event)\(request\.resource\.data\);')
DELETES4=$(grep -A3 -E 'match /(positions|courses|events)/\{' firestore.rules | grep -c 'allow delete: if false;')
[ "$RULES4" = 3 ] && [ "$WRITES4" = 3 ] && [ "$DELETES4" = 3 ] \
  && echo 'ok    flip 4 · rules keep their three blocks, shape-checked (pass E, E-15), never under a read-as (OR-24)' \
  || { echo "FAIL  flip 4 · rules (blocks $RULES4, shape-checked catalogue-manager writes $WRITES4, refused deletes $DELETES4)"; FAILED=1; }
gate 'flip 4 · the suite is an intersection'   -F  -e 'export type ProgramsPorts = {' -- libs/domains/src/*/ports
node -e '
  const { indexes = [], fieldOverrides = [] } = require(process.cwd() + "/firestore.indexes.json");
  const groups = new Set(["positions", "courses", "events"]);
  const removed = /^(status|startDateIso|timezone)$|[.]|^(kind|type)$/;
  const bad = [
    ...indexes.filter((i) => groups.has(i.collectionGroup)).flatMap((i) => i.fields.map((f) => [i.collectionGroup, f.fieldPath])),
    ...fieldOverrides.filter((o) => groups.has(o.collectionGroup) && o.indexes.length > 0).map((o) => [o.collectionGroup, o.fieldPath]),
  ].filter(([, p]) => removed.test(p));
  for (const [g, p] of bad) console.log(`firestore.indexes.json: ${g} -> ${p}`);
  const keys = (g) => indexes.filter((i) => i.collectionGroup === g).map((i) => i.fields.map((f) => f.fieldPath).join(","));
  const miss = [];
  if (!keys("positions").includes("positionStatus,sortOrder")) miss.push("positions #12 not re-keyed to positionStatus,sortOrder");
  if (!keys("courses").includes("enrollmentStatus,sortOrder")) miss.push("courses #11 missing");
  if (keys("events").length > 0) miss.push("events needs no composite index");
  if (!fieldOverrides.some((o) => o.collectionGroup === "positions" && o.fieldPath === "locationIds" && o.indexes.length === 0))
    miss.push("positions.locationIds override missing");
  for (const m of miss) console.log(`firestore.indexes.json: ${m}`);
  process.exit(bad.length || miss.length ? 1 : 0);
' && echo 'ok    flip 4 · indexes' || { echo 'FAIL  flip 4 · indexes'; FAILED=1; }
# Law 9 (port composition) — flip 3's block, unchanged.
gate 'flip 4 · Law 9 no Pick/Omit of a *Ports type'   -E -e "$SLICE" -- "${CODE[@]}"
gate 'flip 4 · Law 9 ports tier holds no Pick/Omit'   -E -e '(^|[^A-Za-z0-9_])(Pick|Omit)<' -- libs/domains/src/*/ports
gate 'flip 4 · Law 9 no bundle record outside ports'  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? = \{' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 4 · Law 9 inline member in a *Ports intersection' -E \
  -e 'Ports(<[^>]*>)? = [^;]*&[[:space:]]*\{' -e 'Ports(<[^>]*>)? =[[:space:]]*$' \
  -- "${CODE[@]}" ':(exclude)libs/domains/src/*/ports/**'
gate 'flip 4 · Law 9 pipeline XPorts hold no record' -E -e 'export type [A-Za-z0-9_]+Ports = [^;]*\{' \
  -- libs/domains/src/*/pipelines
gate 'flip 4 · Law 9 adapter factories return *Ports' -E \
  -e "^export const [a-zA-Z]+ = (<[^>]*>)?\\([^)]*\\): ${NOT_PORTS}([^A-Za-z0-9_]|\$)" \
  -- 'apps/functions/src/adapters/*.adapter.ts' 'libs/infrastructure/**/*.adapter.ts' \
  ':(exclude)apps/functions/src/adapters/firestore-tx.adapter.ts'
gate 'flip 4 · Law 9 no port function type outside ports' -E \
  -e '^export type [A-Z][A-Za-z0-9_]* =[[:space:]]*(<[^>]*>)?\([^)]*\)[[:space:]]*=>' \
  -- libs/domains/src/*/pipelines apps/functions/src libs/infrastructure
gate 'flip 4 · Law 9 retired bundles'                 -wF "${R9[@]}" -- "${CODE[@]}"
review 'flip 4 · Law 9 *Ports aliases outside ports/pipelines (expect only intersections: FirestorePorts, EdgePorts, ServerPorts)' \
  -E -e 'type [A-Za-z0-9_]*Ports(<[^>]*>)? =' -- "${CODE[@]}" \
  ':(exclude)libs/domains/src/*/ports/**' ':(exclude)libs/domains/src/*/pipelines/**'
review 'flip 4 · lowercase status literals in the flipped features (expect only the words tables and test ids)' \
  -E -e "'(open|closed|upcoming)'" -- libs/features/admin/programs libs/features/marketing/careers \
  libs/features/marketing/courses libs/features/marketing/events
[ "$FAILED" = 0 ] && echo 'flip 4 gate: PASS' || echo 'flip 4 gate: FAIL'
