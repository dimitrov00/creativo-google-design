FAILED=0
command -v gate >/dev/null 2>&1 || { echo 'ERROR the §4.0 preamble is not loaded'; FAILED=1; }
# booking-core.spec.ts: asserts the retired keys are ABSENT and reads the `data-day-key` DOM
# attribute (flip-2 plan delta 10, as in §4.2).
gate 'end of 3b · removed fields' -wF "${W1[@]}" "${W3[@]}" "${W4[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" \
  ':(exclude)apps/web/e2e/booking-core.spec.ts'
gate 'end of 3b · wire-only spellings' -wF "${WW[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" "${WIRE_FILES[@]}" \
  ':(exclude)libs/infrastructure/port-tokens/src/lib/lazy-port.forms.spec.ts' \
  ':(exclude)apps/web/e2e/booking-core.spec.ts' \
  ':(exclude)apps/functions/src/wire/booking.wire.spec.ts' \
  ':(exclude)apps/functions/src/wire/waitlist.wire.spec.ts' \
  ':(exclude)libs/domains/src/booking/pipelines/save-visit-edit.pipeline.spec.ts'   # dayKey: a fake port's parameter / a DOM attribute / the staff sheet's draft day (pass F, OR-4: `StaffEditDraft`, never stored), not a field; 4a: the wire specs prove the flipped decoders read no legacy field
gate 'end of 3b · legacy mappers' -wF "${M1[@]}" "${W2[@]}" "${M3[@]}" -- "${STORE2[@]}" "${NOT_FS[@]}"
gate 'end of 3b · removed document keys' -F "${K1[@]}" "${K3[@]}" "${S2[@]}" -- "${STORE2[@]}" "${NOT_FS[@]}" \
  ':(exclude)libs/domains/src/contracts/testing/test-support.spec.ts'   # the memory double's query engine: a synthetic `status.kind` row proves dotted-path reads, never a stored body
gate 'end of 3b · Law 6 money names' -wF "${L1[@]}" -- "${STORE[@]}" "${NOT_FS[@]}" "${WIRE_FILES[@]}"
index_gate 'end of 3b · indexes' \
  "$(node -e 'const j=require(process.cwd()+"/firestore.indexes.json");console.log([...new Set([...(j.indexes||[]),...(j.fieldOverrides||[])].map((x)=>x.collectionGroup))].join(","))')" \
  'Iso$|^timeSlot$|^(at|since|consumedAt|createdAt|expiresAt|startedAt|endedAt|updatedAt|publishedAt|withdrawnAt|effectiveFrom|redeemedAt|timezone)$'
[ "$FAILED" = 0 ] && echo 'end-of-3b gate: PASS' || echo 'end-of-3b gate: FAIL'
