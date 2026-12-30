# Production deploy — the checklist

Everything that has to happen before, during and after a production deploy of
Creativo: the web app on Firebase Hosting, Cloud Functions gen 2 (Node 22),
Firestore, Storage and Auth. It is for the owner. **Agents never deploy:
only CI does** (section «Environments and releases», next).

**The app has never been deployed.** `.firebaserc` names placeholder
projects only (`creativo-replace-me`, and the `staging` and `production`
aliases), and no hosted project exists yet
(`docs/architecture/firestore-runbook.md:238`). Section 1 is therefore all
still to do, once per environment.

**Golden rule: run the preflight first, in both scopes.**

```bash
pnpm run preflight --project "$PROJECT_ID"
```

```bash
pnpm run preflight --scope functions --project "$PROJECT_ID"
```

> **No `--` before the flags.** Under the repo's pnpm
> (`packageManager: pnpm@9.15.9`), `pnpm run preflight -- --project …`
> forwards a literal `--` to the script, whose strict argument parser then
> refuses `--project` ("Unexpected argument") and exits 2. Pass the flags
> straight after the script name, as above (checked on 2026-10-26 with a dry
> `--scope bogus` run; the runbook, the HANDOFF gate and the preflight's usage
> line were corrected the same day). Source: `package.json:18`, `:31`;
> `tools/verify/preflight/preflight.mjs:1269-1279` (`optionsOf`).

The preflight is a read-only check that the project is ready (OR-35, DEP-F26).
Both predeploy hooks in `firebase.json` run it too and refuse the deploy if a
check fails. Run it by hand before you start, in both scopes as above, so a
failure doesn't land in the middle of a deploy. By hand it defaults to
`--scope web` (P1–P6, P10), so build the web first (`pnpm nx build web`) or P4
fails with "no built scripts"; only `--scope functions` (P1–P3, P6–P10) runs
P7, P8 and P9 (P10 runs in both). Without `--project` it falls back to
`$GCLOUD_PROJECT`, then to `.firebaserc`'s default. On a first deploy P2 and
P3 fail until the index deploy of section 3.1 has run; that is expected. P8 passes since the
Postmark OTP sender of section 1 replaced its refusing stand-in (2026-11-17). P9 never
fails: it reports the platform backstops (PITR, backups, the audit sink and
its bucket) as `INFO` lines. P10 passes today (App Check ships `OFF`) and
refuses an `ENFORCE` the web cannot satisfy: the built bundle in the web
scope, the LIVE site in the functions scope (unreadable = FAIL; the App Check
section below). Its ten checks are:

| Check | Passes when                                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------- |
| P1    | `locations/loc-center` exists, the read guard admits it, and its `timeZone` is a canonical IANA zone                               |
| P2    | all 11 `purgeAt` TTL policies are `ACTIVE`                                                                                         |
| P3    | all 25 declared composite indexes are `READY` (indexes the file doesn't declare show as `INFO`, prune candidates)                  |
| P4    | the built web bundle contains no `REPLACE_ME` and names the project id                                                             |
| P5    | the CSP `connect-src` names `https://europe-west8-<id>.cloudfunctions.net` and no other callables host                             |
| P6    | no `*EMULATOR*` variable is set, and the project isn't the placeholder or a `demo-*` project, or one of the old app's two projects |
| P7    | every use of an `@emulatorOnly` export in `apps/functions/src` sits behind `onEmulator()` (functions scope only)                   |
| P8    | no `@launchBlocker` export in `apps/functions/src` is used at all (functions scope only)                                           |
| P9    | always — informational: reports PITR, the backup schedules, the audit sink and its bucket (functions scope only)                   |
| P10   | `config/app-check.json`'s mode is `OFF` or `MONITOR`, or `ENFORCE` and the web carries the site key (both scopes)                  |

The `@emulatorOnly` exports are the console OTP sender (`consoleOtpSender`),
the fixed-code OTP crypto (`fixedCodeOtpCryptoPorts`) and its code
(`OTP_FIXED_CODE`). P7 follows each use back to the tagged declaration
through renamed imports, re-exports and namespaces, so a rename can't hide
one; a use inside another tagged declaration is judged where that one is
used. It judges a run-time `import()` or `require()` of a module that exports
one (declared or re-exported, a barrel included) at the load, and refuses a
load whose specifier isn't a literal. The tag anchors only on an exported
top-level `const` or `function`; anywhere else it fails, so it can't drop out
unnoticed. No `@launchBlocker` export is left since the refusing OTP sender
was deleted (2026-11-17); P8 follows any future one the same way and fails on
any use at all, behind `onEmulator()` or not. Exit codes: 0 = pass, 1 = a check
failed, 2 = bad arguments. If P6 fails, P1–P3 and P9 are skipped; P7 and P8
read only the repository, so they run either way. P9 reads the names in
`tools/ops/names.env` (the ones the `tools/ops` scripts create) and turns
every read it cannot make into an `INFO … unreadable` line (audit-hardening
WS-6, plan RU-33): promoting it to a gate is the owner's call.
Source: `tools/verify/preflight/preflight.mjs:1-64`, `:110-113`, `:492-948`
(P7, P8), `:950-1147` (P9, `opsNamesOf` … `readBackstops`), `:1269-1291`,
`checkAppCheck` / `liveBundle` (P10); `config/app-check.json`;
`tools/ops/names.env`; runbook §3 (the preflight table and its bullets).

Set these once in the shell you deploy from:

```bash
export PROJECT_ID=your-firebase-project-id
```

Commands below use `$PROJECT_ID`. They write `firebase …`; the repo pins
`firebase-tools` 15.31.0 (`package.json:75`), the version the runbook's TTL
behaviour was checked against (`firestore-runbook.md:148`), so run them as
`pnpm exec firebase …` unless your global CLI is the same version. Each item
ends with its source. Items marked **decide** have no ruling in the repo yet,
so the owner has to make the call.

---

## Environments and releases

**Only CI deploys** (since 2026-11-18;
`docs/architecture/decisions/2026-11-18-releases-and-environments.md`).
Staging is `main`: every merge deploys there once CI passes on it.
Production is the release tags: merging release-please's PR tags `vX.Y.Z`,
and the tag deploys once you approve it. Both run section 3 of this
checklist, in its order, non-interactively, with `--force` on the functions
deploy alone (`.github/actions/deploy`; ADR E6, amended 2026-11-19: a
function removed from the source is deleted). The rest of this checklist still applies to
each project; what changed is who runs section 3.

|                       | staging                                             | production                                           |
| --------------------- | --------------------------------------------------- | ---------------------------------------------------- |
| GitHub Environment    | `staging`                                           | `production`                                         |
| Firebase project      | a NEW project; suggested id `creativo-v2-staging`   | a NEW project; suggested id `creativo-v2-prod`       |
| Deploys               | after CI passes on `main` (or `release/**`)         | from a tag `v*`, after you approve                   |
| Workflow              | `.github/workflows/deploy-staging.yml`              | `.github/workflows/deploy-production.yml`            |
| Web build             | `web:build:staging` (`environment.staging.ts`)      | `web:build:production` (`environment.production.ts`) |
| Flags, App Check mode | the `staging` maps of `config/`                     | the `production` maps of `config/`                   |
| Sign-in codes         | its own Postmark server                             | its own Postmark server                              |
| Address               | `https://<id>.web.app`                              | `https://<id>.web.app`                               |
| Location              | `europe-west8` (Milan): database, bucket, functions | `europe-west8` (Milan): database, bucket, functions  |

> **Never `creativo-prod` or `creativo-staging`.** Those projects run your
> old, live React app. Nothing here deploys to them, reads them or
> configures them: the preflight's P6, both deploy workflows' first step,
> every `tools/ops` script and `tools/release/deploy-target.mjs` refuse
> them, and a spec fails if a config, workflow or environment file names
> either. The migration of their data is a later, separate plan.

Project ids are configuration, never code: each environment's GitHub
variables name its project, its Workload Identity provider and its deploy
service account. `.firebaserc` and `firebase.json` keep placeholders; each
deploy points its throwaway checkout at its own project
(`tools/release/deploy-target.mjs`: the CSP's callables host, the default
project and the `web` hosting target on the project's default site). There
are no JSON keys and no deploy secrets in GitHub; the runtime secrets live
only in each project's Secret Manager.

### Once, in this order

- [ ] **1. Create the two projects, each on Blaze with a budget alert.**
      Firebase console → Add project, twice. Upgrade each to Blaze. In
      Google Cloud console → Billing → Budgets & alerts, give each project
      its own budget (for example 25 € a month for staging, 100 € for
      production) with alerts at 50 %, 90 % and 100 %. A budget alerts, it
      does not stop spending.
- [ ] **2. Set each project up as section 1 says**: the (default)
      database, Standard edition, and the default Storage bucket, both in
      **`europe-west8`** (Milan), where every function runs, `WALKIN_ID_KEY`
      and `LOG_DIGEST_KEY`, and the OTP sender — **a separate Postmark server
      for staging**, with its own token and its own from-address in the
      staging project's Secret Manager, so a test never spends production's
      volume or sending reputation. Then section 2's `locations/loc-center`:
      every deploy's preflight refuses a project without it (P1).
- [ ] **3. Commit each project's public web config** in a PR: Firebase
      console → Project settings → Your apps → add a Web app → the config
      object, into `apps/web/src/environments/environment.staging.ts` and
      `environment.production.ts`. These values are public. Until they are
      there, the preflight's P4 stops the deploy (the bundle carries
      `REPLACE_ME`).
- [ ] **4. Create the release App.** GitHub → Settings → Developer settings
      → GitHub Apps → New GitHub App: any name (for example
      `creativo-release`), homepage the repository's URL, webhook off,
      repository permissions **Contents: Read and write**, **Pull requests:
      Read and write**, **Issues: Read and write** (Metadata: Read is
      automatic), "Only on this account". Create it, note its **App ID** and
      **Client ID**, generate a **private key** (a `.pem` download), then
      Install App → only this repository. Why an App: a release PR or tag
      made with `GITHUB_TOKEN` would start no workflow, so CI would never
      run on the release PR and the tag would never deploy.
- [ ] **5. Apply the repository settings.** Read the dry run, then apply
      it, then delete the `.pem` from your disk:

```bash
tools/ops/github-repo-settings.sh
```

```bash
tools/ops/github-repo-settings.sh --apply --release-app-id <App ID> --release-app-client-id <Client ID> --release-app-key-file <path/to/key.pem>
```

It sets squash-only merging (the PR title and description become the
commit), deletes merged branches, adds the `pr-title` check to the `main`
ruleset, puts the same rules on `release/**`, lets only the App create a
`v*` tag, and creates the two environments: `staging` deployable from
`main` only, `production` from tags `v*` only and only after **your**
approval (you are its one required reviewer).

- [ ] **6. Create each project's deploy identity.** Signed in to `gcloud`
      as the project's Owner and to `gh` as yourself, read the dry run,
      then apply it — once with `--environment staging` and the staging id,
      once with `--environment production` and the production id. It enables
      the APIs, creates the Workload Identity pool, its GitHub provider (this
      repository's id, that environment's jobs, and for production only
      `refs/tags/v*`), the deploy service account and its roles. It
      creates the account every function runs as,
      `creativo-functions@<id>.iam.gserviceaccount.com`, with exactly what
      the functions call: Firestore, Auth users, App Check's token
      verifier, log writing, its triggers' invoker and receiver roles, the
      default bucket's objects (that bucket only), the four secrets, and
      Token Creator on itself for the sign-in tokens
      (`docs/architecture/decisions/2026-11-19-functions-runtime-identity.md`).
      It gives the default compute account, which only builds the
      functions, Cloud Run Builder. It lets the deploy account act as those
      two accounts and as the App Engine default account when the project
      has one (firebase-tools checks that before every functions deploy,
      though nothing runs as it). It grants the bindings a first deploy
      would otherwise ask for, and sets the environment's three variables.
      Run it after step 2: it grants the runtime account access to the four
      secrets and to the default bucket, which must both exist. Step 8 creates the Pub/Sub and Eventarc
      service agents with `gcloud beta services identity create` (a new
      project has neither until something asks for it, and the Eventarc
      agent's role takes minutes to reach the triggers); the first time,
      gcloud offers to install its beta commands: answer yes. The script is
      idempotent: if a step
      fails, fix the cause and run the same command again. A binding that
      fails right after the script created its account («does not exist»)
      is IAM catching up: wait a minute and run it again.
      **Production, a new project: add `--remove-default-editor`**, so its
      two default accounts lose the Editor role Google gave them before
      anything is deployed (step 7a says why; with no function deployed
      yet, its check passes). Staging does this in step 7a instead.

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment staging
```

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment staging --apply
```

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment production --remove-default-editor
```

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment production --remove-default-editor --apply
```

- [ ] **7. The first staging deploy.** Merge any PR, or re-run the latest
      Deploy staging run; watch Actions → Deploy staging. **«Deploy the
      functions» ends with a warning, «could not set up cleanup policy»:**
      the functions' new image repository (`gcf-artifacts` in
      `europe-west8`) has none, and the deploy account may read the policy,
      not set it. The repository exists only after that first build, so set
      the policy then, once per project; until you do, every deploy warns
      and old images pile up. The run itself goes on to hosting. A project
      whose Eventarc agent was made by the deploy itself (staging's was)
      fails its Firestore triggers once, «Permission denied while using the
      Eventarc Service Agent»: re-run it a few minutes later. Then
      section 3.5 (the metrics, alerts and backstops). If a deploy names a
      missing permission, add that role to `DEPLOY_ROLES` in
      `tools/ops/deploy-identity.sh` in a PR, and re-run the script. A
      function that fails at run time with «permission denied» needs a
      role in `RUNTIME_ROLES` the same way, a build that does needs one in
      `BUILD_ROLES`, and the ADR's table gets a row for it.

```bash
firebase functions:artifacts:setpolicy --location europe-west8 --project "$PROJECT_ID"
```

- [ ] **7a. Take Editor off staging's default accounts.** Google gives
      the default compute account and the App Engine default account the
      project's Editor role, and the deploy account may act as both. So
      until this step, anyone who can deploy can run code as the project's
      Editor (`docs/architecture/decisions/2026-11-19-functions-runtime-identity.md`).
      Production never has it once step 6 has run with the flag. Staging
      was set up before 2026-11-19, so it does this here, in this order.
      **Out of order, the functions stop**, because a function still
      running as a default account loses Firestore, Auth and its secrets
      the moment Editor goes.
  1. **Before the PR that moves the functions to the runtime account
     merges**, run step 6's two staging commands from an up-to-date
     `main`: the script landed there first, in a PR of its own, so it
     never runs from an unmerged branch. They create the runtime account
     and its grants, give the build account its role, and take nothing
     away. The merge then deploys every function onto the runtime account.
     A deploy that names an account that does not exist yet fails.
  2. **Merge it**, let Deploy staging finish, and check staging (section
     4). Each line of the listing below should now name
     `creativo-functions@…`. The Scheduler jobs keep calling with
     the default compute account's token (the deploy rewrites a job only
     when its schedule changes), which the account's kept
     `roles/run.invoker` still allows.
  3. **Read the removal's dry run, then apply it.** Under `--apply` it
     lists the functions first and refuses, removing nothing, while any of
     them runs as another account. It removes Editor from both default
     accounts. From the default compute account it also removes what the
     earlier script granted it as the runtime account: Token Creator on
     itself and the four secrets. Running it a second time changes nothing.
  4. **Re-run the latest Deploy staging run**, which proves a build without
     Editor, then section 4 again. **Rollback:** give the account Editor
     back (the last command), and fix the cause in a PR.

```bash
gcloud functions list --project "$PROJECT_ID" --format='value(name.basename(),serviceConfig.serviceAccountEmail)'
```

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment staging --remove-default-editor
```

```bash
tools/ops/deploy-identity.sh --project "$PROJECT_ID" --environment staging --remove-default-editor --apply
```

```bash
gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:<the account>" --role=roles/editor --condition=None
```

- [ ] **8. The first release.** release-please keeps a PR open titled
      `chore: release 0.1.0`. Merge it when staging looks right; Actions →
      Deploy production waits for you: Review deployments → Approve.

No custom domain yet: both environments serve on `<id>.web.app` until the
migration from the old app is planned — its domain is part of that plan.
When one comes, add it to the reCAPTCHA key's domains (App Check) and to
Auth's authorised domains.

### Every release

1. Features and fixes merge to `main`; each one reaches staging on its own.
   Unreleased features stay dark in production: its flag map keeps them off.
2. release-please's PR collects them, with the next version and the
   changelog. Merge it when you want to release; agents never do.
3. The tag starts Deploy production. Approve it (Actions → the run →
   Review deployments). The job refuses a tag whose commit did not pass CI.
4. **Rollback:** Actions → Deploy production → Run workflow → «Use workflow
   from»: **Tags** → the previous `vX.Y.Z`, and the same tag in `tag`; then
   approve. It deploys that tag's code with that tag's workflow, and its
   functions deploy is forced (E6): a function the newer release added is
   deleted, and a trigger's events stop with it. When that must not happen,
   roll back only the web — Firebase console → Hosting → release history
   → Rollback, which is instant (each release is named `release <version>`).

### Hotfixes

- **Default:** a `fix:` PR to `main`, like any change. Staging deploys it,
  release-please's PR now proposes the patch, you merge it and approve.
- **Rare:** only when `main` holds work that must not ship and cannot be
  kept dark. Land the fix on `main` first; cut `release/vX.Y` from the live
  tag (`git push origin vX.Y.Z:refs/heads/release/vX.Y`); cherry-pick the
  fix into a PR against it. CI runs on it, staging deploys it,
  release-please opens `chore(release/vX.Y): release X.Y.Z+1`, and its tag
  deploys like any other.

---

## 1. One-time project setup

### Project, plan, region

- [ ] **Create the Firebase project and upgrade it to Blaze.** The functions are
      gen 2 (`runtime: nodejs22`), they bind Secret Manager secrets, and three
      `onSchedule` jobs need Cloud Scheduler. None of these deploy on the Spark
      plan. The first `firebase deploy --only functions` offers to enable the
      APIs it needs (Cloud Functions, Cloud Build, Artifact Registry, Cloud Run,
      Eventarc, Pub/Sub, Cloud Scheduler, Secret Manager). Accept them.
      Source: `firebase.json:9-25`; `apps/functions/src/main.ts:290`
      (`LOG_DIGEST_KEY`), `:386` (`WALKIN_ID_KEY`), `:877-887`,
      `:996-998` (the `onSchedule` jobs).
- [ ] **Put the database and the bucket in `europe-west8` (Milan).**
      Every function runs there (`setGlobalOptions`, `FUNCTIONS_REGION`), the
      web dials it, and the CSP and preflight P5 name
      `https://europe-west8-<id>.cloudfunctions.net`. A Firestore trigger
      must sit in the database's location, and a callable's transaction
      should not cross a continent, so the database's location is
      **`europe-west8`**, a regional location, in both projects. The
      location can't be changed after the database is created. The default
      Storage bucket goes there too: its no-cost tier is for US buckets
      only, so an EU bucket is billed from its first byte (cents a month for
      avatars and visit photos). Decided 2026-11-18.
      Source: `docs/architecture/decisions/2026-11-18-europe-west8-region.md`;
      `apps/functions/src/lib/region.ts`;
      `tools/verify/csp/functions-region.spec.mjs` (the copies held equal).
- [ ] **Create the (default) Firestore database (Standard edition, Native
      mode) and the Storage bucket** before the first rules or functions
      deploy. Standard, not Enterprise: the app uses the Core interface only
      (live listeners, the offline cache, rules, triggers, TTL), its indexes
      and the preflight are Standard's, and a later move to Enterprise is a
      documented migration (decided 2026-11-18, same record). P1–P3 read Firestore.
      The bucket is the project's DEFAULT one (the `storageBucket` of the web
      config): the web uploads avatars and visit photos there, and the admin's
      GDPR erasure (`eraseClient`) deletes a person's objects from it as the
      functions' runtime account, which holds Storage Object User on that
      bucket alone (`tools/ops/deploy-identity.sh`, step 7a; runbook §3, "the
      GDPR erasure ships dark").
      Source: `docs/architecture/firestore-runbook.md:193-208`.

### Project id, hosting site, web config, CSP host

- [ ] **Leave `.firebaserc` and `firebase.json` on their placeholders.**
      Each deploy points its own throwaway checkout at its project
      (`tools/release/deploy-target.mjs`): `.firebaserc`'s default and the
      `web` hosting target on the project's default site
      (`<id>.web.app`, which every project has — no
      `hosting:sites:create`). For your own CLI, you may replace the
      `staging` and `production` aliases with the real ids in a PR; the
      deploy then refuses an alias that names another project than the
      environment's `FIREBASE_PROJECT_ID`, so the two can never drift.

Source: `.firebaserc`; `tools/release/deploy-target.mjs`; P6 refuses the
placeholders and the legacy projects (`checkEnvironment`).

- [ ] **Fill in each environment's web Firebase config.** Replace every
      `REPLACE_ME` in `apps/web/src/environments/environment.production.ts`
      and `environment.staging.ts` (apiKey, authDomain, projectId,
      storageBucket, messagingSenderId, appId) with the values from Firebase
      console → Project settings → Your apps → Web, of that environment's
      project. These values are public client config, not secrets. The
      `production` and `staging` builds swap their file in for
      `environment.ts` (`fileReplacements`). P4 fails if the built bundle
      still contains `REPLACE_ME`, or if no script names the project id as a
      string literal.
      Source: `apps/web/src/environments/environment.production.ts:8-15`;
      `apps/web/project.json:52-57`;
      `tools/verify/preflight/preflight.mjs:427-463` (`checkBundle`).
- [ ] **The CSP's callables host is the deploy's.** `firebase.json`'s
      `connect-src` names `https://europe-west8-creativo-replace-me.cloudfunctions.net`;
      each deploy swaps it for its own project's host
      (`tools/release/deploy-target.mjs`, which asserts nothing else in the
      file changed), then runs `check-csp.mjs`, which compares `connect-src`
      with `.firebaserc`'s (pointed) default project (check (d)), and the
      preflight's P5. Never commit a real host there: one file serves two
      projects. Leave the App Check sources as they are (reCAPTCHA
      Enterprise's script and frames under `script-src` / `frame-src`, the
      token exchange `https://content-firebaseappcheck.googleapis.com` under
      `connect-src`; security hardening S-RU-23): check (f) refuses any
      change to them, and check (g) refuses a `redirects` entry on the web
      hosting entry, which would void their path scope. Then check it:

```bash
pnpm nx build web
```

```bash
node tools/verify/csp/check-csp.mjs
```

Source: `firebase.json:41`; `tools/verify/csp/check-csp.mjs:20-22`,
`:170-173`, `:312`, `APP_CHECK_SOURCES` (checks (f), (g));
`.github/workflows/ci.yml:64-65`; `docs/security/csp-baseline.md`
(Follow-ups, "The project id"; the policy's App Check sources); P5.

### Credentials on the deploying machine

- [ ] **Use Node 22.22.3 (`.nvmrc`) with pnpm 9** (`engines`: node
      `>=22.22.3 <23`, pnpm `>=9`; `packageManager: pnpm@9.15.9`). The functions
      predeploy runs `pnpm nx build functions`, and the runtime is `nodejs22`.
      Source: `.nvmrc:1`; `package.json:31`, `:130-133`; `firebase.json:20`,
      `:24`.
- [ ] **Sign the Firebase CLI in** (`firebase login`) as an account that may
      deploy to the project. The deploy itself uses this login; the preflight
      does not (next item).
- [ ] **Set up application-default credentials for the preflight**, signed in
      as Owner or Editor, or as an account with `roles/datastore.viewer` plus
      `roles/serviceusage.serviceUsageConsumer`, and `roles/logging.viewer`
      for P9's sink and bucket lines (without it P9 still passes, reading
      them as "unreadable"). `firebase login` alone is not enough. The
      step-1 index/TTL deploy also needs Owner or Cloud Datastore Index Admin.

```bash
gcloud auth application-default login
```

Source: `docs/architecture/firestore-runbook.md:148`, `:206`.

### Secrets

- [ ] **Prepare the private staff invitation key and verify the sign-in domain.**

Use Secret Manager to provide a distinct random 32-byte `STAFF_INVITE_ID_KEY`
per environment. The invitation callable also needs the transactional
`OTP_POSTMARK_TOKEN`, `OTP_EMAIL_FROM`, the HTTPS `APP_ORIGIN` for the
neutral `/join` link and `LOG_DIGEST_KEY`. Never use the emulator key.
Rotating this key invalidates pending invitations. Reissue those invitations
after rotation. The existing access of accepted staff accounts is unchanged.

Before enabling invitations in a deployed environment, check email
enumeration protection in Authentication. Use a controlled test recipient to
confirm an email-code session has a verified address and a matching registered
profile. Verify the invitation arrives once, old confirmations fail after a
resend, a withdrawn invitation grants no access, and removing an accepted
member's role ends their access. The emulator tests use a simulated sender
and cannot establish provider delivery or hosted sign-in configuration.

- [ ] **Create `WALKIN_ID_KEY` before the first functions deploy.**
      `commitBooking` and `staffEditAppointment` key walk-in record ids with
      HMAC-SHA-256 under this secret (OR-26). If the value is empty, every
      walk-in mint fails with a defect.

```bash
openssl rand -hex 32 | firebase functions:secrets:set WALKIN_ID_KEY --data-file=- --project "$PROJECT_ID"
```

> **Never rotate or delete it once walk-ins exist.** A new key mints new
> ids, and the desk then sees every returning walk-in as a new client
> record. Set it once and keep its current version enabled.

Source: `docs/architecture/firestore-runbook.md:233`;
`apps/functions/src/main.ts:378-399` (`WALKIN_ID_KEY`, `walkInKey`);
`docs/architecture/decisions/2026-10-26-owner-rulings.md:710`.

- [ ] **Create `LOG_DIGEST_KEY` before the first functions deploy that
      binds it.** Every callable but `reportClientIssues` binds this secret
      (audit-hardening WS-4.2): each call's one outcome line
      (`callable.completed` / `callable.refused` / `callable.failed`)
      carries `inputDigest`, an HMAC-SHA-256 of the decoded command's
      allowlisted ids, codes and numbers under this key — never a contact
      value or free text. A function deploy fails while the secret is
      missing. An empty value is not fatal: the line prints
      `inputDigest: null` and the call still answers.

```bash
openssl rand -hex 32 | firebase functions:secrets:set LOG_DIGEST_KEY --data-file=- --project "$PROJECT_ID"
```

> Rotating it is safe: only the digests written from then on change
> (they join log lines to each other, never to a document).

Source: `docs/architecture/firestore-runbook.md` deploy step 4;
`apps/functions/src/main.ts` (`LOG_DIGEST_KEY`);
`docs/architecture/flips/audit-hardening.md` §2.6.

### Notices: push and e-mail

Every notice is written to the account's in-app inbox; push and e-mail are
copies sent by `deliverNotice` (`docs/designs/notifications.md` §4, §7).
Each channel stays off until its configuration is set, and a deploy without
it still works: the inbox does not depend on either.

- [ ] **Generate a VAPID key pair once.** The public key is 87 base64url
      characters, the private one 43.

```bash
node -e "const c=require('crypto').createECDH('prime256v1');c.generateKeys();console.log('public ',c.getPublicKey('base64url'));console.log('private',c.getPrivateKey('base64url'))"
```

- [ ] **Web:** put the public key in the environment file as
      `push: { vapidPublicKey: '…' }`. While it is `''`, push is off and
      the account page shows no device section.
- [ ] **Functions:** create the four secrets `deliverNotice` binds. A
      function deploy fails while any is missing; the value `off` keeps
      its channel off.

```bash
printf '%s' "$VAPID_PRIVATE_KEY" | firebase functions:secrets:set PUSH_VAPID_PRIVATE_KEY --data-file=- --project "$PROJECT_ID"
printf '%s' "https://$APP_DOMAIN" | firebase functions:secrets:set APP_ORIGIN --data-file=- --project "$PROJECT_ID"
printf '%s' "$NOTICE_POSTMARK_TOKEN" | firebase functions:secrets:set NOTICE_POSTMARK_TOKEN --data-file=- --project "$PROJECT_ID"
printf '%s' "$NOTICE_EMAIL_FROM" | firebase functions:secrets:set NOTICE_EMAIL_FROM --data-file=- --project "$PROJECT_ID"
```

> `PUSH_VAPID_PRIVATE_KEY` derives the public key, so the two halves cannot
> drift. Rotating the pair orphans every subscription: devices resubscribe
> the next time their owner opens the account page, and the push service
> answers 410 for the old ones, which removes them. `APP_ORIGIN` roots
> every e-mail link and is the VAPID subject. Use a Postmark server for
> notices separate from the sign-in one, so a notice can never delay a
> code.

Source: `apps/functions/src/runtime.ts` (`PUSH_VAPID_PRIVATE_KEY`,
`NOTICE_POSTMARK_TOKEN`, `NOTICE_EMAIL_FROM`, `APP_ORIGIN`);
`apps/web/src/environments/web-environment.ts` (`push`).

### Lost sign-in email or disputed contact

The current deployment verifies an email at sign-in. A phone number collected
at registration helps the shop reach a client. It cannot prove who owns the
account. Profile editing leaves both contacts unchanged.

1. If the client still controls the original inbox, have them sign in with
   that address. They enter the code themselves. Staff never collect a code,
   forward a sign-in message or ask to see the inbox.
2. If the client has lost the inbox, direct them to the email provider's
   recovery process. A sign-in with a different address can start a separate
   account. It cannot restore the first account or its bookings.
3. If recovery fails, the address may be compromised, or more than one
   account claims it, stop. Record the time, the non-sensitive error code
   and a case reference. Escalate privately to the account owner responsible
   for access incidents. Avoid disclosing whether an account exists. Keep
   codes, addresses, screenshots and identity documents out of logs.
4. Leave the contacts and bookings intact pending an approved identity review.
   Never transfer appointments, merge accounts, bypass an erasure, or edit
   Firebase Auth and Firestore manually to resolve the case. A failed
   ownership check must not grant access.

The ordinary code flow signs in or provisions an account. Only the local
emulator offers [verified email changes](design-research/2026-12-27-verified-email.md).
A change requires both inboxes. It signs the client out, clears previous
push registrations and records a simulated alert to the original inbox.
A lost inbox cannot be recovered through this flow. Keep live transfers
disabled pending a dedicated sender, recovery review and delivery evidence.

### Sign-in: the OTP sender

The code half landed on 2026-11-17
(`docs/architecture/decisions/2026-11-17-sign-in-email-sender.md`): a
deployed project sends each sign-in code by e-mail through Postmark
(`postmarkOtpSender`), from the login-OTP identity alone. The emulator keeps
the console sender, which logs the code and sends nothing. Until the steps
below are done, a deployed project still sends nothing: a request answers
`IDENTITY_OTP_SEND_UNAVAILABLE` and the sign-in screen says codes aren't
being sent yet.

What is built:

- **The sender.** One `POST https://api.postmarkapp.com/email` per code on
  the server's transactional stream (`outbound`), tagged `sign-in-code`, with
  open and link tracking off. The code is in the subject so a phone can
  autofill it, and the message is Bulgarian (`otp-email.words.ts`). Every
  refusal logs one `otp.provider_refused` line with the reason, the HTTP
  status and Postmark's `ErrorCode`, never the address, the code or the token.
  Every accepted code logs one `otp.sent` line with Postmark's `MessageID`
  alone, which the `otp_code_sent` metric counts.
- **The limits, checked before anything is saved or sent:**
  - one code per address per 60 s (OR-9);
  - at most five unused codes per address in any 24 h
    (`IDENTITY_OTP_DAILY_LIMIT`), so a stranger's inbox gets at most five a
    day, while a person who signs in uses each code and is never counted;
  - a ceiling over every address at once: a burst of ten, then one request
    every 20 s per instance, on two instances at most (`OTP_REQUEST_RATE`).
    For the whole project that is a burst of twenty, then one code every
    10 s: at most about 8,660 a day, against a shop's few dozen. Past it a
    request is refused `resource-exhausted` before any read or write. Under
    a flood, real sign-ins wait too; that is accepted at this size.
- **Postmark has no spending cap.** Past the plan's volume it keeps sending,
  e-mails the account once («You've used all your Postmark emails») and bills
  the extra next month (Basic: $1.80 per 1,000, as of 2026-11-17). The
  ceiling above caps a full day of flooding at about $16 of overage on
  Basic, and the `otp_code_sent` alert (more than 100 codes in an hour,
  `tools/ops/alerts/otp-codes-sent.yaml`) says so the same hour.
- **The address is stored as it is searched:** lower-cased e-mail, E.164
  phone. Before, a mixed-case address escaped its own throttle and the
  erasure's sweep.
- **The settings** are two Secret Manager secrets, bound to
  `requestOtpChallenge` alone: `OTP_POSTMARK_TOKEN` and `OTP_EMAIL_FROM`.

What the owner does, once per project:

- [ ] **Create the Postmark account and a server for sign-in codes only**
      (for example «Creativo — sign-in codes»). This is the login-OTP
      identity: never send marketing or reminders from this server or its
      token (owner rule). A future campaign sender gets its own server,
      token, address and adapter.
- [ ] **Add the sending domain `auth.<your domain>` to Postmark** and publish
      the DNS records Postmark shows for it: the DKIM `TXT` record and the
      Return-Path `CNAME`. Publish a DMARC record for the domain too
      (`_dmarc`, starting at `p=none` with a report address, then tightening).
      Wait until Postmark shows the domain verified. **decide**: the domain
      itself.
- [ ] **Ask Postmark to approve the account.** Until it does, Postmark only
      delivers to addresses on the sender's own domain (`ErrorCode` 412), and
      the sender answers every other request `IDENTITY_OTP_SEND_UNAVAILABLE`.
- [ ] **Choose the plan.** Basic ($15 a month for 10,000 e-mails, up to five
      servers, 45 days of activity, as of 2026-11-17) covers a shop's codes
      and reminders many times over; Pro becomes cheaper past about 13,000 a
      month and keeps activity up to 365 days as an add-on. There is no
      overage cap to set: the `otp_code_sent` alert (section 3.5) is the
      guard, so give it a notification channel. **decide**: the plan.
- [ ] **Set the two secrets**, then deploy the functions:

```bash
firebase functions:secrets:set OTP_POSTMARK_TOKEN --project "$PROJECT_ID"
```

```bash
firebase functions:secrets:set OTP_EMAIL_FROM --project "$PROJECT_ID"
```

- `OTP_POSTMARK_TOKEN` is the sign-in server's **Server API token** (Postmark
  → the server → API Tokens), never the account token.
- `OTP_EMAIL_FROM` is the from-address on the verified domain, for example
  `Creativo <codes@auth.<your domain>>`.
- [ ] **After the deploy, sign in once with your own address.**
  - The message arrives with the code in its subject.
  - Postmark's Activity shows it under the `sign-in-code` tag.
  - One `otp.sent` line is in the functions log; its `providerMessageId`
    finds the message in Postmark's Activity.
  - No `otp.provider_refused` line is in the functions log. If there is one,
    its `providerErrorCode` names the cause: 10 is the token, 412 or 413 is
    the approval, 403 is the from-address, 1235 is the stream.

Source: `apps/functions/src/adapters/postmark-otp-sender.adapter.ts`,
`otp-email.words.ts`; `apps/functions/src/main.ts` (`OTP_POSTMARK_TOKEN`,
`OTP_EMAIL_FROM`, `OTP_REQUEST_OPTIONS`, `identityPorts`,
`requestOtpChallenge`); `apps/functions/src/wire/identity.wire.ts`
(`OTP_REQUEST_RATE`); `tools/ops/alerts/otp-codes-sent.yaml`;
`libs/domains/src/identity/systems/otp.system.ts`
(`OtpLimits`, `issueRefusal`); `tools/flags/write-functions-env.mjs`
(`EMULATOR_SECRETS`).

- [ ] **Keep the login-OTP sender separate from any campaign or marketing
      sender (owner rule).** It has its own Postmark server, its own token
      secret, its own `auth.*` from-address and its own adapter file. Never
      send marketing through `OtpDeliveryPorts`, and never reuse this
      identity from a campaign adapter. No campaign sender exists today.
      Source: `apps/functions/src/adapters/postmark-otp-sender.adapter.ts`;
      `apps/functions/src/main.ts` (`identityPorts`).

### Auth

- [ ] **Turn on Firebase Authentication (console → Authentication → Get
      started), but don't enable any sign-in provider.** The web signs in only
      with `signInWithCustomToken`, after the `verifyOtpChallenge` callable
      mints the token (OR-32 removed the popup and redirect resolver). Enabling
      Phone, e-mail link or Google would open a second sign-in path that skips
      the OTP limits.
      Source: `libs/infrastructure/firebase/auth/src/otp-challenge.adapter.ts:1`, `:19`;
      `libs/infrastructure/firebase/auth/src/firebase-auth.provider.ts`;
      `apps/functions/src/adapters/auth-claims.adapter.ts:58-80`;
      `docs/architecture/decisions/2026-10-26-owner-rulings.md:843-854`.
- [ ] **Authorized domains: leave them as they are for launch.** Custom-token
      sign-in uses no OAuth redirect or e-mail link. Add the production domain
      only if a redirect or popup provider is ever introduced.
      Source: OR-32 (as above).
- [ ] **Let the functions runtime service account sign custom tokens.** The
      Admin SDK runs with no key file (`initializeApp()`), so
      `createCustomToken` signs through IAM `signBlob`: the runtime service
      account (`creativo-functions@<id>.iam.gserviceaccount.com`, which every
      function runs as since 2026-11-19, `setGlobalOptions`) needs the IAM
      Service Account Credentials API and the Service Account Token Creator
      role on itself. Without them every OTP verify fails in production, and
      the emulator never shows it. **`tools/ops/deploy-identity.sh` does both**
      (Environments and releases, step 6): its step 0 enables the API, and
      its step 7a creates the runtime account and grants the role on the
      account itself, never project-wide. A project set up before the script did this
      gets it by re-running the script, which is idempotent. To check, read
      the account's policy and look for `roles/iam.serviceAccountTokenCreator`
      with the account itself as the member:

```bash
gcloud iam service-accounts get-iam-policy "creativo-functions@$PROJECT_ID.iam.gserviceaccount.com" --project="$PROJECT_ID"
```

Source: `apps/functions/src/adapters/auth-claims.adapter.ts:73`;
`apps/functions/src/lib/firebase-admin.ts:9`;
`apps/functions/src/lib/runtime-account.ts`; `tools/ops/deploy-identity.sh`
(step 7a).

### Domain

- [ ] **Attach the custom domain** in Firebase console → Hosting (site
      `creativo-web`) → Add custom domain, then add the DNS records it asks for.
      Keep `Strict-Transport-Security: max-age=31536000; includeSubDomains`
      exactly as it is. **No `preload`** until the apex domain is final (OR-29,
      Deferred #10).
      Source: `firebase.json:47-50`;
      `docs/architecture/decisions/2026-10-26-owner-rulings.md:784`, `:1478`.

### Data retention, backups, cost

- [ ] **TTL policies.** The 11 `purgeAt` policies are
      declared in `firestore.indexes.json` and created by the step-1 index
      deploy (section 3). They must read `ACTIVE` (P2) before functions deploy.
      Source: `docs/architecture/firestore-runbook.md` §2.2–§2.3.
- [ ] **Backups — decide.** Nothing turns them on by itself; the script
      is ready. Recommended (audit-hardening WS-6): Point-in-Time Recovery on
      (7 days of versions, the only window Firestore offers) and a daily
      backup schedule kept 28 days. `tools/ops/firestore-backups.sh` does both,
      idempotently: without `--apply` it only prints its `gcloud` commands
      (read them first); with it, it turns PITR on when off and creates the
      schedule when none exists. The preflight's P9 then reports both.
      Storage objects (media, avatars, visit photos) need their own policy,
      such as soft delete or versioning. This matters most during the
      hand-written bootstrap (section 2), which has no undo — so run it before
      section 2. Every window here also keeps an ERASED person's values: PITR
      for 7 days and each backup for 28 days hold the documents as they were
      before the erasure, and the bucket's soft-delete window (7 days by
      default on a new bucket) keeps a deleted avatar or visit-photo object,
      its `clientLabel` metadata included — a restore from any of them brings
      the person back, so re-run `eraseClient` for everyone erased since the
      restored instant (runbook §2.5, "Erased persons"; a legal call for
      counsel).

```bash
tools/ops/firestore-backups.sh --project "$PROJECT_ID"
```

```bash
tools/ops/firestore-backups.sh --project "$PROJECT_ID" --apply
```

Source: `firebase.json:2-8` (only rules and indexes configured);
`tools/ops/firestore-backups.sh`, `tools/ops/names.env` (`PITR_DAYS`,
`BACKUP_RECURRENCE`, `BACKUP_RETENTION`); runbook §2.5, §3 step 8.

- [ ] **Cloud Audit Logs (optional, decide).** Recommended (audit-hardening
      WS-6): Data Access `DATA_WRITE` and `ADMIN_READ` (never `DATA_READ`)
      for `datastore.googleapis.com` — the service name Google documents for
      Firestore's audit configuration, which covers
      `firestore.googleapis.com` too (plan RU-34) — and for
      `identitytoolkit.googleapis.com` (Firebase Auth; the name is
      unconfirmed: check it under IAM & Admin → Audit Logs first), routed to
      a separate 400-day bucket so the 30-day `_Default` promise below isn't
      affected. Two scripts, each printing its `gcloud` commands unless
      `--apply` is passed: `tools/ops/audit-logs.sh` (a read-modify-write of
      the IAM policy's `auditConfigs`; it prints the volume and billing
      caveat first — every Firestore write becomes a billable log entry, and
      the entries name principals by e-mail) and `tools/ops/log-sink.sh` (the
      bucket `creativo-audit-400d`, 400 days, and the sink
      `creativo-audit-sink`: Admin Activity and Data Access audit logs plus
      every Cloud Functions line, never a client issue — plan RU-36). Keeping
      account ids for 400 days needs a legal basis (plan §7 item 9).
      **Locking** the bucket (`--apply --lock`) is a separate decision and
      **irreversible**: the bucket can then never be deleted, and its
      retention only grows. The preflight's P9 reports the sink and the
      bucket. This began as a design-research launch-checklist item, not an
      owner ruling.
      Source: `docs/design-research/client-details-design.md:11430`, `:11451`;
      `tools/ops/audit-logs.sh`, `tools/ops/log-sink.sh`; runbook §2.5, §3
      step 8.

```bash
tools/ops/audit-logs.sh --project "$PROJECT_ID"
```

```bash
tools/ops/log-sink.sh --project "$PROJECT_ID"
```

- [ ] **Check the Data Access audit config by hand** once it is decided (the
      preflight's role set cannot read the IAM policy, so P9 does not report
      it — plan RU-33). Expect `datastore.googleapis.com` (and
      `identitytoolkit.googleapis.com`) with `DATA_WRITE` and `ADMIN_READ`:

```bash
gcloud projects get-iam-policy "$PROJECT_ID" --format='yaml(auditConfigs)'
```

- [ ] **Budget and alerts — decide the amount.** Google Cloud console →
      Billing → Budgets & alerts: a monthly budget with e-mail alerts. App
      Check ships `OFF` (the App Check section below): until the switch is
      at `ENFORCE` every callable is reachable without it, and only
      `reportClientIssues` is capped (`maxInstances: 2`). Once a site key
      ships, count the reCAPTCHA Enterprise assessments in (auto-refresh is
      about one per active tab per hour, plus one per call of the five
      limited-use callables) and, from `MONITOR` on, one App Check API
      round-trip per call of those five.
      Source: `apps/functions/src/main.ts` (`reportClientIssues`);
      `config/app-check.json`; security hardening §7 items 3, 14.

### Monitoring and privacy (owner's, OR-34)

- [ ] **Create the logs-based metrics and their alerts** after the first
      functions deploy: `tools/ops/log-metrics.sh` (runbook §3 step 7). It
      creates or updates `client_issue_count` (OR-34: filter
      `jsonPayload.clientIssueKind:*`, label `kind`, DELTA INT64 — the recipe
      this item used to spell out), and, recommended by audit-hardening WS-6,
      `trigger_attempt_failed` (labels `outcome`, `fn`), `document_refused`,
      `audit_actor_missing`, `callable_failed` (label `callable`), from
      security hardening S-WS-E `roles_sessions_not_revoked`,
      `trigger_failure_not_recorded` (label `fn`), and, from the login-OTP
      sender, `otp_code_sent`, then the alert policies
      of `tools/ops/alerts/` (client issues above 100 per 5 minutes, as
      before; any PERMANENT trigger attempt or more than 10 failing in 5
      minutes; any refused document; any act without its audit row; more
      than 5 failures of one callable in 5 minutes; any roles change whose
      sessions were not revoked; any failed trigger attempt whose dead
      letter could not be written), and, with the login-OTP sender,
      `otp_code_sent` (more than 100 sign-in codes in an hour: each is a
      billed Postmark e-mail). Read the dry run first:

```bash
tools/ops/log-metrics.sh --project "$PROJECT_ID"
```

```bash
tools/ops/log-metrics.sh --project "$PROJECT_ID" --apply
```

- [ ] **Attach an e-mail notification channel** to each of the eight alert
      policies in Cloud Monitoring → Alerting (the files name none).
      Source: `docs/architecture/firestore-runbook.md` §3 step 7;
      `tools/ops/log-metrics.sh`, `tools/ops/alerts/*.yaml`;
      `docs/architecture/decisions/2026-10-26-owner-rulings.md:915`.
- [ ] **Turn on Error Reporting notifications.** There is no Sentry or Pino
      (D11(a)): Cloud Logging plus Error Reporting is the only error channel
      for both server and client errors.
      Source: `apps/functions/src/adapters/console-telemetry.adapter.ts:11-28`;
      `docs/architecture/decisions/2026-10-26-owner-rulings.md:886`, `:1528`.
- [ ] **Data-subject requests (GDPR Art. 15 / 17) — know the path before
      lighting `client.privacy`.** The shop's `admin` (never the vendor
      `sysadmin`) serves them from the staff client card's «Лични данни»
      block, reached through a visit of the person: «Изтегли данните» saves
      ONE JSON file of the person's data (Art. 15 / 20); «Изтрий личните
      данни» shows the cascade in figures in ONE alert, then pseudonymizes
      the record and the account, deletes the sign-in account, the notes,
      the photos and the avatar, and keeps the visits, the money and the
      audit trail (Art. 17). A walk-in record sharing the person's phone or
      e-mail is offered as its own erase row ("Erase the record with the same
      phone or e-mail") — only while the person's own record still holds
      those values, so erase the siblings from the same card. A walk-in-ONLY
      person (no sign-in account) has a card of their own since security
      hardening S-WS-F (S-DEP-8): the visit editor's client search (a record
      result) or the person's walk-in seat opens the record's card, which
      shows the head, their visits and photos, and this block, the export and
      the erasure keyed by the record id. A person past
      the caps is refused, never served partly: the export at 20,000
      documents or 4 MiB (`PRIVACY_EXPORT_TOO_LARGE`), the erasure at 5,000
      documents in any one list (`PRIVACY_ERASURE_TOO_LARGE`). The bulk
      procedure is built when the first such refusal is seen (ruling PF-1):
      record the request's date, tell the person the answer is on its way
      (the legal month extends by two for a complex request, GDPR Art.
      12(3)), and open the engineering task. A staff account is refused
      (`PRIVACY_ERASURE_STAFF_ACCOUNT`) — and so, fail-closed, is an account
      whose `users` document is gone while its Auth user remains (ruling
      PF-6): confirm in the console that the uid is in no staff list (the
      `barbers` documents, the shop's own staff records), then delete that
      Auth user — or restore the `users` document from a backup — and erase
      again. What backups, PITR and the Storage soft-delete window keep is
      the backups item above.
      Source: `docs/architecture/firestore-runbook.md` §1.1 ("The export's
      reads", "The erasure's reads and writes"), §2.5;
      `docs/architecture/flips/audit-hardening-phase-3.md` §7 items 3, 4, 8, 11;
      `docs/architecture/decisions/2026-11-03-privacy-flags.md`.
- [ ] **Publish the privacy-policy line:** "diagnostic data under legitimate
      interest, 30-day Cloud Logging retention, no personal identifiers". Keep
      the `_Default` log bucket at 30 days so the statement stays true.
      Source: `docs/architecture/decisions/2026-10-26-owner-rulings.md:919`;
      `docs/architecture/HANDOFF.md:2364-2374`.
- [ ] **reCAPTCHA on every page — disclosure, privacy line, pre-consent
      view (decide, before a site key ships).** Once
      `environment.production.ts` carries an App Check site key, every page
      (the public landing included) loads Google's reCAPTCHA Enterprise
      script and an invisible frame before any consent. Google's terms ask
      for the reCAPTCHA badge or a "protected by reCAPTCHA" disclosure; the
      privacy policy needs a line for it (Google processes the device's
      signals to tell people from bots); and whether loading it before
      consent is acceptable under GDPR is the owner's view to take. Nothing
      loads while the key is empty (today).
      Source: `libs/infrastructure/firebase/app/src/app-check/app-check.provider.ts`;
      security hardening §7 item 7.
- [ ] **Grant the Storage rules agent its Firestore read, once.** Since
      security hardening S-DEP-4 an avatar upload's rule reads
      `users/{uid}` across services (section 3.2): the first
      `firebase deploy --only storage` asks to grant
      `roles/firebaserules.firestoreServiceAgent` to the Storage rules
      service agent. Deploy interactively once and answer yes, or grant the
      role beforehand; until it is granted every avatar upload is refused
      (fail-closed). One billed Firestore read per avatar upload.
      Source: `storage.rules` (`accountMayUpload`); security hardening §7
      item 10.
- [ ] **Add a lifecycle rule that deletes pending uploads after one day.**
      `pending/` is a waiting area: the team's photo picker writes a picture
      to `pending/{uid}/{name}`, and the `setBarberPhoto` callable checks
      it, copies it into `media/` and deletes it. A picture for a role's
      description goes the same way, through `addProgramImage`. A picture whose call never
      came (a closed tab, a failed or refused call) stays, so the default
      bucket deletes anything under `pending/` a day old. Nothing reads these
      objects, so the rule can only remove leftovers. The rule is
      `tools/ops/storage-lifecycle.json`, the bucket's whole lifecycle
      configuration, held to the folder by
      `tools/verify/ops/pending-uploads.spec.mjs`. Apply it once per project
      (it replaces the bucket's lifecycle configuration, which a new bucket
      doesn't have):

```bash
gcloud storage buckets update "gs://$PROJECT_ID.firebasestorage.app" --lifecycle-file=tools/ops/storage-lifecycle.json --project="$PROJECT_ID"
```

Or in the console: Cloud Storage → the bucket → Lifecycle → Add a rule →
Delete object; «Object name matches prefix» `pending/`, «Age» 1 day.
Source: `storage.rules` (`pending`);
`docs/architecture/decisions/2026-11-15-one-photo-per-barber.md`.

### App Check (staged: OFF → MONITOR → ENFORCE)

App Check is wired (security hardening S-WS-A) and ships **`OFF`**. The web
initialises it only when `environment.production.ts` carries a reCAPTCHA
Enterprise site key (`appCheck.siteKey`, PUBLIC client config like the
`firebase` block; `''` = not configured, nothing loads). The server side is
ONE switch, `config/app-check.json` (`development` `MONITOR`, `staging` and
`production` `OFF`), which the functions predeploy writes into
`.env.<projectId>` as `APP_CHECK_MODE=<mode>`:

| Mode      | What every callable and `reportClientIssues` does                                                                                                                                                                    |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OFF`     | nothing — no outcome reported, nothing consumed, nothing refused (today's behaviour)                                                                                                                                 |
| `MONITOR` | verifies, and writes `appCheckOutcome` (`VALID`, `MISSING`, `INVALID`, `REPLAYED`) on each outcome line; the six limited-use callables consume their token; never refuses                                            |
| `ENFORCE` | `MONITOR`, and refuses `MISSING` / `INVALID` with `failed-precondition` / `APP_CHECK_REQUIRED`, and a replayed token on the six limited-use callables with `APP_CHECK_REPLAYED` (both are phrased "reload the page") |

The six limited-use (replay-protected) callables are `eraseClient`,
`previewClientErasure`, `exportClientData`, `startImpersonation`,
`setRoles` and `setStaffPermissions` (`CALLABLE_APP_CHECK_TOKEN`): the web asks a fresh limited-use
token per call and the server consumes it. A demo-only override
(`--app-check <MODE>` / `CREATIVO_APP_CHECK_MODE`) exists for the emulator
journeys; the writer refuses it for any real project, so a deploy carries
exactly the committed manifest. Preflight P10 refuses an `ENFORCE` the web
cannot satisfy. Debug tokens are not wired: a developer's own device only,
never in an environment file, a CI variable or the repo, and revoked in the
console after use. Do it in this order:

- [ ] **1. Create the key and register the app.** Google Cloud console →
      reCAPTCHA (Enterprise): a score-based **website** key for the
      hosting domains (the `web.app` site and the custom domain). Firebase
      console → App Check → register the web app with the reCAPTCHA
      Enterprise provider and that key. Billing is on (Blaze); confirm the
      assessment quota. Enable the **Firebase App Check API** on the
      project. The functions' runtime account already holds the App Check
      token-verifier role (`roles/firebaseappcheck.tokenVerifier`,
      `tools/ops/deploy-identity.sh` step 7a): the consuming callables call
      the API to verify, and without the role they read `INVALID` on every
      call. Confirm it in the console (IAM → `creativo-functions@…`). Paste the PUBLIC site key into
      `apps/web/src/environments/environment.production.ts`
      `appCheck.siteKey` — every web deploy from then on ships it (step 3),
      so finish step 2 first (gitleaks has no rule for site keys; if it ever
      flags one, allowlist it — never bypass the hook).
- [ ] **2. Staging first.** The same with a staging key of the staging
      project, in `apps/web/src/environments/environment.staging.ts`
      (`appCheck.siteKey`, committed: it is public), built by
      `web:build:staging` and judged by P10 (which reads the deploy's own
      environment file), and `config/app-check.json`'s `staging` mode. In a
      real browser with the console open: no ENFORCED CSP
      violation — none from `connect-src` either (a host it shows missing
      joins `firebase.json` in the same change as the measurement); record
      the Trusted Types report-only samples of BOTH directives
      (`require-trusted-types-for`, `trusted-types`) and correct
      `RECAPTCHA_REPORT_ONLY_SINKS` / `RECAPTCHA_REPORT_ONLY_POLICIES`
      (`libs/infrastructure/diagnostics/src/csp-baseline.ts`) if they
      differ; block `www.google.com` in DevTools (request blocking) and
      reload — the app must still work, its calls going out headerless
      (`MISSING`); then unblock it, block only `www.gstatic.com/recaptcha/`
      (the loader arrives, reCAPTCHA never gets ready) and reload — the
      same, within 10 s (`APP_CHECK_SCRIPT_TIMEOUT_MS`); at staging
      `MONITOR`, one real `exportClientData` reads `VALID`.
- [ ] **3. Deploy the web with the production key** (P10 passes at `OFF` /
      `MONITOR`). This is the CLIENT-side point of no return: from here every
      client loads reCAPTCHA whatever the server mode (a script that fails
      or times out, or whose reCAPTCHA never gets ready, leaves the page
      without App Check, its calls headerless — never hung). A key rolls
      back as `siteKey: ''` plus a web deploy. Wait for the service worker
      to roll the new shell out.
- [ ] **4. `MONITOR`.** Set `"production": "MONITOR"` in
      `config/app-check.json`; deploy functions only. Read the console's App
      Check → APIs → Cloud Functions verified share, and the log filter
      `jsonPayload.appCheckOutcome` on the outcome lines grouped by
      `jsonPayload.callable` (`reportClientIssues` writes no line of ours:
      read the platform's own `callable-request-verification` lines). Hold —
      at least 7 days of real traffic — until, PER CALLABLE, `MISSING` +
      `INVALID` + `REPLAYED` are under 1 % and each is explained (old tabs,
      blockers; for `REPLAYED` on a limited-use callable, also a
      limited-use mint failure's standard fallback — a client issue
      `CALLABLE_TRANSPORT_FAILED` with an `appCheck/*` code just before it,
      the second such fallback within the cached token's lifetime re-sending
      a consumed token), and each of the six limited-use callables shows
      real `VALID` calls and no unexplained `INVALID` (the owner's bar; an
      aggregate would hide the five low-volume admin callables).
- [ ] **5. `ENFORCE`.** Set `"production": "ENFORCE"`; deploy functions
      only. P10 refuses it unless the LIVE web carries the key. A stale
      shell then reads `APP_CHECK_REQUIRED` ("reload"), never "sign in".
- [ ] **6. Firestore, then Storage.** Their App Check metrics at `MONITOR`
      (Firebase console → App Check → APIs), then the console's enforce
      switch for each (up to about 15 minutes to apply) — never code.
- [ ] **7. Rollback** at any step: `"OFF"` plus a functions-only deploy
      (section 6).

Source: `config/app-check.json`; `apps/functions/src/lib/app-check.ts`
(`APP_CHECK_MODE`), `apps/functions/src/edge.ts` (`callableEdge`);
`libs/domains/src/contracts/ports/callables.ts` (`CALLABLE_APP_CHECK_TOKEN`);
`libs/infrastructure/firebase/app/src/app-check/app-check.provider.ts`;
`tools/flags/write-functions-env.mjs`; `tools/verify/preflight/preflight.mjs`
(P10); `docs/security/csp-baseline.md`;
`docs/architecture/flips/security-hardening.md` §2.A.6, §7 items 3–6.

### Schedules and flags

- [ ] **Check that `CRON_TIME_ZONE` matches the shop.** The seven nightly jobs
      (`foldServiceChangesDaily` 00:05 — a service's scheduled change whose
      day has come on every shop's clock is folded into its own fields,
      «Drafts and scheduled changes» in `docs/designs/catalogue-editor.md` —
      `closeEndedPeriodsDaily` 02:30 — a barber whose last working day has
      passed leaves the team, team onboarding D10 —
      `sweepCapacityDaily` 03:00, `sweepClientStatsPolicyDaily` 03:30,
      `sampleBarberLeadTimeDaily` 04:00, `sweepAnalyticsDaysDaily` 04:30 — the
      analytics recompute, staff-analytics-v2 PR 4a — and
      `sweepProgramImagesDaily` 05:00 — pictures no description names, a day
      old, removed — each with `retryCount: 3`) fire on
      `'Europe/Sofia'`, a deploy-time constant. If `loc-center.timeZone` is a
      different zone, edit the constant before deploying functions.
      Source: `apps/functions/src/lib/cron-zone.ts:11`;
      `apps/functions/src/main.ts:877-887`, `:996-998` (the `onSchedule` jobs).
- [ ] **Review the production feature-flag map.** Of the 14 flags in
      `config/feature-flags.json` → `production` only `client.profile` is
      `true` (staff open a client's card from a visit: their visits, photos
      and contact actions), so loyalty, pause, support, merge, privacy,
      referrals and discount grants ship dark. `client.privacy` gates the admin's GDPR
      export and erasure (`exportClientData`, `previewClientErasure`,
      `eraseClient` and the card's «Лични данни» block with its erase rows);
      it is on in `development` only, for the emulators and the e2e journeys. The
      web bakes the map in at build time. The
      functions get it from `.env.<projectId>`, which the predeploy writes. A
      real project gets the `production` map unless `FLAGS_ENV` / `--env` says
      otherwise. To light a flag: deploy functions first, then web. To turn one
      off: web first.
      Source: `config/feature-flags.json:32-46`;
      `apps/web/src/environments/environment.production.ts:2`;
      `tools/flags/write-functions-env.mjs:7-24`, `:109-118`;
      `apps/functions/src/lib/flags.ts:4-16` (callables refuse with
      `feature.off` while a param is off; enable a param before its web flag,
      disable it after).
- [ ] **The analytics day documents (staff-analytics-v2 PR 4a).** The
      `analytics.storedDays` flag ships `false`: `staffAnalytics` computes
      every past day live until it is lit (a manifest edit and a functions
      redeploy, never a runtime toggle). The write path runs regardless —
      `rebuildBusyOnAppointmentChange` and `writeAnalyticsDayOnExceptionChange`
      write `analyticsDays/{barberId}__{localDate}` on every past-day edit,
      and `sweepAnalyticsDaysDaily` (04:30) starts the recompute whose steps
      `continueAnalyticsRecomputeOnJobWrite` runs off `backfillJobs/analyticsRecompute`.
      After the first deploy, let one night pass (or run the sweep by hand)
      and check the job document reads `jobFinishedAtUtcMs` set with
      `jobFailed: 0` before lighting the flag; the `analyticsDays` TTL (P2)
      and composite (P3) must be `ACTIVE`/`READY` first.
      Compare both paths using the [yearly reporting checks](design-research/staff-analytics/perf/2026-12-27-year-fallback.md).

---

## 2. Production data bootstrap

Every collection below has `allow write: if false` in the rules, and there is
no admin location writer (Deferred #8). **The Admin SDK (a one-off script) or
the Firestore console is the only writer.** Shape each body exactly like the
dev seed's fixtures (`tools/seed/fixtures/*.fixtures.ts`): the flat entity
minus `id`, every key present. Bodies that break the flat layout are refused
by the read guards (OR-33). **Never use `seed:dev` for this** (section 7).

The bootstrap's catalogue, settings and `users.roles` writes happen before
the first functions deploy, so they leave no governed or profile audit row
(the `audit…Changes` triggers do not exist yet); every later console or
Admin-SDK edit of those collections is recorded as `SYSTEM` / `ADMIN_SDK`
(audit-hardening WS-3, DEP-14).

- [ ] **`locations/loc-center`**, the default shop, with a canonical IANA
      `timeZone` (for example `Europe/Sofia`). It has to exist before the
      functions deploy: P1 runs in both predeploys. Without it, event saves are
      refused with `ENGAGEMENT_SHOP_EVENT_ZONE_UNKNOWN`. OR-35 keeps the id as
      `loc-center`. The body is every key of `ShopLocation` (meta, geo point,
      venue phone and cover slices): `name`, `shortName`, `address`
      (localized), `mapUrl`, `photos`, `openingHours` (seven days, Monday
      first: the envelope every barber's hours are clamped to), `timeZone`,
      `locationStatus`, `sortOrder`, and the flat geo, phone and cover
      fields. **`tools/ops/shop-location.mjs` writes it**, dry by default.
      It holds the body to the whole shape of a shop (`locations` has no read
      guard, so P1 alone would pass a shop with no week) and to P1 itself
      before it writes, creates an absent document, leaves an equal one alone
      and refuses a different one unless `--replace`, then reads it back
      through P1. It writes this one document only, never the seed. Staging
      may take the seed's example shop (`--example`); production takes the
      real shop: print the example as a template, edit the name, address, map
      link, coordinates, phone and hours, and pass the file with `--from`
      (`shop.json` is git-ignored).
      Source: `firestore.rules:539-542`;
      `libs/domains/src/contracts/components/tenant-config.data.ts:20-24`;
      `libs/domains/src/scheduling/entities/shop-location.entity.ts:63`;
      `tools/seed/fixtures/catalog.fixtures.ts:172-208`;
      `docs/architecture/firestore-runbook.md:210-219`;
      `tools/ops/shop-location.mjs`.

The script reads and writes through the Admin SDK under your
application-default credentials. Sign in once, and set the quota project if
Firestore asks for one:

```bash
gcloud auth application-default login
```

```bash
gcloud auth application-default set-quota-project "$PROJECT_ID"
```

Then print the template, read the dry run, and write:

```bash
node tools/ops/shop-location.mjs --example --template > shop.json
```

```bash
node tools/ops/shop-location.mjs --from shop.json --project "$PROJECT_ID"
```

```bash
node tools/ops/shop-location.mjs --from shop.json --project "$PROJECT_ID" --apply
```

Check it with:

```bash
pnpm run preflight --project "$PROJECT_ID"
```

- [ ] **The catalogue:** `serviceCategories` and `services` from the app's
      «Услуги» page (`/admin/services`, the `editCatalog` callable) once an
      admin can sign in, or the seed before that; `barbers` and
      `barberSchedules` (the weekly rosters) from «Екип»; any other shops in
      `locations`. Service cover images have no client writer yet: upload
      them under Storage `media/**` with the console or the Admin SDK. If the
      catalogue is empty, `/book` shows nothing.
      Source: `firestore.rules:524-563`; `storage.rules:54-57`;
      `docs/designs/catalogue-editor.md`;
      `tools/seed/fixtures/catalog.fixtures.ts`, `schedules.fixtures.ts`.
- [ ] **`settings/bookingPolicy` (optional).** If it is absent,
      `BookingPolicy.withDefaults` applies. Writing it fires
      `rebuildCapacityOnSettingsChange`.
      Source: `apps/functions/src/adapters/firestore-settings.adapter.ts:26-36`;
      `firestore.rules:750-757`; `tools/seed/fixtures/settings.fixtures.ts`.
- [ ] **The first admin, then the staff.** The FIRST admin is a console or
      Admin-SDK write (below): `setRoles`, the admin's audited roles change
      (security hardening S-WS-E), needs an admin to call it, and the rules
      never let a client write `users/{uid}`. Every later change — the
      staff, a second admin, a demotion — goes through `setRoles` (the staff
      client card's «Роли» block), which writes `users/{uid}.roles` with its
      own `PROFILE_ROLES_CHANGED` row and revokes the account's sessions; a
      console edit is audited only as `SYSTEM` / `ADMIN_SDK`. The sysadmin is
      never assignable through `setRoles`: it stays a console write. Roles
      reach the ID token only from the stored `users/{uid}.roles`, and only
      at sign-in.

      **`tools/ops/first-admin.mjs` writes the first admin's account**, dry
      by default, BEFORE that person has ever signed in. `verifyOtp` finds an
      account by the destination the code was sent to
      (`findUserByDestination`) and mints the session from the roles stored
      on it, so the first code asked for at that e-mail signs into the
      written account; the Firebase Auth user appears then (the dev seed's
      staff account works the same way). The script takes five fields
      (`email`, `phone` in E.164, `firstName`, `lastName`, `roles`, which must
      name `admin` or `sysadmin`), builds the body with the server's own
      registration code (`ProfileEditSystem.registrationProfile`,
      `RegistrationSystem.register`), creates `users/{new id}` when no
      account holds the e-mail or the phone, leaves an equal one alone, and
      refuses anything else: it never edits a standing account. Then it
      reads the document back. `first-admin.json` is git-ignored.

      Whoever reads mail at that address is this admin: read the address the
      dry run prints, and keep 2-step verification on that mailbox. The
      sign-in itself still needs the OTP sender's owner steps from section 1
      (the Postmark account, its approval, the domain and the two secrets).

      If the person HAS already signed in, the script refuses (their account
      holds the contact). Then, with Admin credentials, set the root `roles`
      array on their `users/{uid}` by hand (only known `Roles` tags, never a
      nested or dotted field) and have them sign out and back in, so
      `verifyOtpChallenge` (the `verifyOtp` pipeline) mints the new claims.

  The known tags are `client`, `barber`, `receptionist`, `content_manager`,
  `admin` and `sysadmin`; an unknown one is dropped from the token.
  Source: `firestore.rules:202-231`;
  `libs/domains/src/identity/pipelines/verify-otp.pipeline.ts:60-64`;
  `libs/domains/src/identity/components/role.data.ts:15-22`;
  `libs/domains/src/identity/components/auth-claims.data.ts:94-101`;
  `tools/seed/fixtures/users.fixtures.ts:30-40` (`registeredAccountBody`);
  `libs/domains/src/team/pipelines/set-roles.pipeline.ts` (every later change);
  `tools/ops/first-admin.mjs`;
  `libs/domains/src/identity/systems/registration.system.ts` (`provision`, `register`).

Under the same application-default credentials as the shop document, print
the template, fill it in, read the dry run, and write:

```bash
node tools/ops/first-admin.mjs --template > first-admin.json
```

```bash
node tools/ops/first-admin.mjs --from first-admin.json --project "$PROJECT_ID"
```

```bash
node tools/ops/first-admin.mjs --from first-admin.json --project "$PROJECT_ID" --apply
```

When the bootstrap is done, drop the credentials from the machine:

```bash
gcloud auth application-default revoke
```

---

## 3. Every deploy, in order

**CI runs this section** (`.github/actions/deploy`, called by
`deploy-staging.yml` after CI passes on `main` and by
`deploy-production.yml` from a release tag after your approval; section
«Environments and releases»): the preflight in both scopes, then 3.1 with a
bounded wait for P2 and P3, 3.2, 3.3 (with the callables' invoker check
at its end) and 3.4 back to back, then a smoke check of the live site.
Non-interactive, and only the functions deploy is
forced (ADR E6, amended 2026-11-19): a new retry flag, a deletion or a raised
minimum bill goes through, each pinned by `apps/functions/src/main.spec.ts`;
the index deploy is never forced, so it never drops an index. What follows
is what it runs and why, and what you do by hand only when it stops. CI (`.github/workflows/ci.yml`) itself has
no deploy job and names no secret but `GITHUB_TOKEN`. Its jobs run in parallel, and a `plan` job
(`tools/verify/ci/ci-plan.mjs`) first deals the affected unit tests across
machines and leaves out the showcase's scan when the change cannot reach it —
on a pull request only, and never when it cannot place a changed file. The
product's e2e waits for no plan: it is the longest job, so it starts with
the run, on every run. `typecheck`
runs every project's typecheck, replaying the ones a push to `main` already
passed on the same inputs (its task store, the only results a run takes
from an earlier one —
`docs/architecture/decisions/2026-12-10-ci-replays-typechecks.md`), and
`test` the affected unit tests, a bin of projects per machine; `main` is
the required check over those two and `build`; `build` runs format, the affected builds, the static CSP hash
check, the icon checks, `pnpm audit --audit-level=high` and gitleaks.
The lockfile is audited without advisory exclusions. Review the scoped
`pnpm.overrides` in `package.json` when updating their parent packages.
Keep the one-week release age for new dependencies. Run `pnpm audit` locally
to include lower severities. The `static` job runs the sync check, the layering check, the
seed-tools typecheck, the lint-rules tests, the style lint, the
initial-bundle guard and the functions build with its dependency check;
`runbook-gates` the runbook's §4 grep gates; `coverage` the domains
coverage thresholds; `emulators` `pnpm run test:emulator`, then
`pnpm run verify:p0`, then `pnpm run verify:appcheck` (App Check under
`ENFORCE` and `MONITOR` on the Functions emulator); `e2e-web` `pnpm run e2e:web`
on eight machines, each with its own emulators and a share of the suite
sized so the eight run for about as long (`tools/verify/ci/weigh-shards.mjs`),
without the `@screenshot` tests, whose baselines are macOS renders (the
owner's macOS full gate runs them); `e2e-showcase` the showcase's
accessibility scan on two machines, each taking its scans side by side;
`e2e` the required check over those two; `csp-smoke` the emulator CSP smoke
(`pnpm run verify:csp`). Both browser suites start their dev server as the
job's first command, so its first build runs while the browser, the
functions and the emulators are made ready, and Playwright waits for that
server instead of starting one (`tools/verify/ci/serve-early.mjs`).

This is runbook §3's ordinary order. Its Phase 4a exception (rules after
functions and hosting, `firestore-runbook.md:265-270`) protects a project
already serving a pre-4a web whose direct writes the tightened rules close;
a first deploy has no such web, so the ordinary order applies.

**The audit-hardening deploy, on a project already serving an older tree:
indexes → hosting → rules → functions** (runbook §3, "Audit-hardening";
plan §7 item 7). That is 3.1, then 3.4, then 3.2, then 3.3. The new web
goes out before the new functions because old functions ignore the extra
`operationId` every mutating call now sends, and the new photo stamp must be
live before the rules' stamp window. **Wire skew, accepted:** between the
hosting and the functions deploys the old `reportClientIssues` refuses the
new web's 12-key issue batches (those issues are lost, nothing else —
DEP-22); once functions are live, a tab opened before the hosting deploy has
its id-less booking calls refused until it reloads (DEP-4). Like the Phase
4a exception, this is moot for a first deploy.

**The security-hardening deploy (Phase 4), on a project already serving an
older tree: rules → functions → hosting** — the ordinary order (3.2, 3.3,
3.4; no index changes). The tightened Firestore and Storage rules go first
because the current web already complies with them (S-DEP-4, S-DEP-5); the
functions carry `setRoles` and write `APP_CHECK_MODE` (`OFF` for
production) into `.env.<projectId>`; the hosting serves the CSP with the
App Check sources and the web's App Check init, which loads nothing while
`appCheck.siteKey` is empty. Every later App Check flip is a functions-only
deploy, and P10 judges both predeploys (section 1, App Check).

### 3.0 The gate

- [ ] Run the full gate from `docs/architecture/HANDOFF.md` §4 (sync:check,
      layering, typecheck, lint, test, `test domains --coverage`,
      `typecheck seed-tools`, build web, verify:bundle, build functions +
      check-functions-deps, the grep gates, `verify:p0`, `test:emulator`,
      `e2e:web`, `e2e showcase`, `verify:appcheck`). Run the emulator
      journeys one at a time. The two screenshot suites (`e2e:web`'s
      `@screenshot` tests and all of `e2e showcase`) have macOS baselines,
      so CI runs neither and only this gate catches a stale one.
      Source: `docs/architecture/HANDOFF.md:3419-3468`.
- [ ] Run the CSP gate on its own, because it starts every emulator. A changed
      inline script (the pre-paint script, or Beasties output after an Angular
      update) changes the hashes, and the enforced CSP would then block it.

```bash
pnpm run verify:csp
```

- [ ] Make sure no emulator variable (`FIRESTORE_EMULATOR_HOST`,
      `FUNCTIONS_EMULATOR`, …) is set in the deploying shell, then run the
      preflight in both scopes (only the functions scope runs P7, P8 and
      P9):

```bash
pnpm run preflight --project "$PROJECT_ID"
```

```bash
pnpm run preflight --scope functions --project "$PROJECT_ID"
```

### 3.1 Indexes and TTL (additive)

```bash
firebase deploy --only firestore:indexes --project "$PROJECT_ID"
```

- [ ] Answer **No** to every offer to delete indexes or field overrides. Code
      that is still running may query them.
- [ ] Wait until P3 is PASS (all 25 composites `READY`; `analyticsDays`
      `(barberId, localDate)` is the 25th, staff-analytics-v2 PR 4a). A query that runs
      before its composite is ready fails with `FAILED_PRECONDITION`, and only
      in production. Fallback:

```bash
gcloud firestore indexes composite list --project="$PROJECT_ID" --format="table(name.basename(),collectionGroup,state)"
```

- [ ] Wait until P2 is PASS and all 11 TTL policies are `ACTIVE` (`otps`,
      `notifications`, `waitlistRequests`, `waitlistOutcomes`, `barberBusy`, `capacity`,
      `impersonationSessions`, `barberLeadTimeSamples`, `analyticsDays`,
      `invitedFriends`, `staffInvites`). `CREATING` means
      wait. Fallback:

```bash
gcloud firestore fields ttls list --project="$PROJECT_ID"
```

- [ ] `NEEDS_REPAIR` means the policy failed to apply, and a redeploy skips
      that field. Re-apply that group with runbook §2.2's fallback line,
      disabling first:

```bash
gcloud firestore fields ttls update purgeAt --collection-group="$GROUP" --disable-ttl --project="$PROJECT_ID"
```

```bash
gcloud firestore fields ttls update purgeAt --collection-group="$GROUP" --enable-ttl --project="$PROJECT_ID"
```

Source: `docs/architecture/firestore-runbook.md:135-180`, `:221-230`;
`firestore.indexes.json` (24 `indexes`, 120 `fieldOverrides`, 7 with
`ttl: true`).

### 3.2 Rules

```bash
firebase deploy --only firestore:rules,storage --project "$PROJECT_ID"
```

Rules ship before the code that depends on them. Appointments stay
callable-only. Since audit-hardening WS-3 (DEP-15) a team note
(`appointmentNotes`) and a visit photo (`appointmentPhotos`) are written only
under the caller's own uid (`authorUserId` / `takenByUserId`) with a
lifecycle stamp (`writtenAtUtcMs` / `takenAtUtcMs`) within five minutes of
the server's clock (`stampInWindow`), and a photo document is never
updated; a device whose clock is more than five minutes off is refused.
Source: `docs/architecture/firestore-runbook.md:229`; `firestore.rules`
(`stampInWindow`).

Under PF-2, new visits start with `attachmentsClosed: false`. Erasure
permanently closes attachments for the entire visit, including a party.
Both rulesets require an explicitly open visit. A missing field blocks
new attachments. Confirm the current appointment writer and seed are in
use before the camera rehearsal. The camera first reserves a UUID in
`appointmentPhotoUploads`. Storage reads the reservation and the visit
before accepting the image. The cross-service role described below covers
both reads. The publishing batch exchanges the reservation for a photo.
Staff may still remove existing attachments. Test a canceled upload and
resume erasure to confirm that its reservation and any bytes are removed.
The format 4 client export also needs the `tillChanges.appointmentId`
collection group index in `firestore.indexes.json`.

Each write must name what it belongs to and hold only its entity's keys
(`keys().hasOnly`, S-DEP-5). A team note's id is its visit's. A photo's id
must be a UUID from the browser's `crypto.randomUUID()`, its `photoOrigin`
must be `SHOT` or `LIBRARY`, and a `SHOT`'s `path` must be
`appointmentPhotos/<appointmentId>/<photoId>`. A schedule exception
(`scheduleExceptions`) must sit under its body's busy key
(`<barberId>__<localDate>`, `localDate` shaped `YYYY-MM-DD`) — no read, so a
multi-day block stays one transaction. Use the paired camera writer and
rules for upload tests. A document written by hand (console, script) under any
other id or with any other key is refused to a client — the Admin SDK
bypasses rules. Source: `firestore.rules` (the three blocks);
`libs/infrastructure/firebase/firestore/src/testing/rules-key-parity.rules-text.spec.ts`.

Since security hardening Phase 4 (S-DEP-4) an avatar upload reads the
uploader's account across services: `storage.rules` (`accountMayUpload`)
refuses a create or update under `avatars/{uid}/` when
`users/{uid}.accountStatus` is `ERASED`, or when there is no `users/{uid}`
document at all (fail-closed); a delete stays the owner's. That is ONE
billed Firestore read per avatar upload. The first deploy of these Storage
rules asks to grant the Storage rules service agent
(`service-<project number>@gcp-sa-firebasestorage.iam.gserviceaccount.com`)
the role `roles/firebaserules.firestoreServiceAgent` — run that deploy once
from a terminal and answer yes (or grant the role beforehand). A
`--non-interactive` deploy skips the question silently, and until the role
is granted every avatar upload is refused. Source: `storage.rules`
(`accountMayUpload`); `firebase-tools` `lib/rulesDeploy.js`
(`checkStorageRulesIamPermissions`).

### 3.3 Functions

```bash
firebase deploy --only functions --project "$PROJECT_ID"
```

The predeploy hook already runs, in order: `pnpm nx build functions`, then
`node tools/flags/write-functions-env.mjs` (the `production` flag map and
the `production` App Check mode, `APP_CHECK_MODE=<mode>`, into
`dist/apps/functions/.env.<projectId>`), then the preflight with
`--scope functions` (P1–P3, P6–P10). Don't set `FLAGS_ENV` for production.
The deploy fails closed if `loc-center`, the TTLs or the composites aren't
ready, if an emulator-only adapter (the console OTP sender, the fixed OTP
code) is wired outside the emulator (P7), if a `@launchBlocker` stand-in is
wired (P8), if the App Check mode is `ENFORCE` while the live web carries no
site key (P10), or if `WALKIN_ID_KEY`, `OTP_POSTMARK_TOKEN` or
`OTP_EMAIL_FROM` is missing (a bound secret that Secret Manager doesn't hold
fails the deploy).

CI adds `--non-interactive --force` (ADR E6, amended 2026-11-19): forced, it
goes past the retrying triggers below («will newly be retried in case of
failure», which a non-interactive deploy otherwise refuses), deletes a
function the source no longer exports and accepts a raised minimum bill —
each of them a diff of the literal in `apps/functions/src/main.spec.ts`. Run
by hand, firebase-tools asks each question instead.

The deploy holds 51 functions. Audit-hardening WS-3 (DEP-14) added thirteen
document-change audit triggers, one per governed collection, each retrying:
`auditSettingsChanges`, `auditServicesChanges`, `auditBarbersChanges`,
`auditLocationsChanges`, `auditBarberSchedulesChanges`,
`auditScheduleExceptionsChanges`, `auditCouponsChanges`,
`auditPositionsChanges`, `auditCoursesChanges`, `auditEventsChanges`,
`auditCustomersChanges`, `auditAppointmentNotesChanges` and
`auditAppointmentPhotosChanges`. Every write of those collections, deletes
included, writes one `GOVERNED_DOC_*` row to `auditLog` naming the changed
fields, never their values. `auditProfileChanges` keeps its name; its path
param is now `users/{docId}` (was `users/{uid}`), and it also records
`roles` and `accountStatus` changes (the path param's name is only the
pattern's wildcard: the trigger still fires on every `users` document).
Source: `firebase.json:19-23`; `docs/architecture/firestore-runbook.md:231`;
`apps/functions/src/main.ts` (`documentAuditTrigger`).

Audit-hardening Phase 3 (WS-C, P3-DEP-9) added the 48th: `exportClientData`,
the admin's GDPR export of one client's data (one JSON file, downloaded from
the staff client card). It is bound to `WALKIN_ID_KEY` and `LOG_DIGEST_KEY`
like the walk-in callables, and refuses `PRIVACY_UNAVAILABLE` until
`client.privacy` is lit, so it ships dark (the flag item above).
Source: `apps/functions/src/main.ts` (`exportClientData`);
`docs/architecture/firestore-runbook.md` §1.1 ("The export's reads") and §3.

Audit-hardening Phase 3 (WS-D, P3-DEP-15) added the 49th and 50th:
`previewClientErasure` (read-only: the census the card's alert prints) and
`eraseClient` (the admin's GDPR erasure — "pseudonymize, keep records";
`timeoutSeconds: 540`, `LARGE_MEMORY`, resumable: the card calls it again
until it answers done). Both are bound to `WALKIN_ID_KEY` and
`LOG_DIGEST_KEY` like the export, and refuse `PRIVACY_UNAVAILABLE` until
`client.privacy` is lit, so they ship dark too. `eraseClient` deletes Auth
users and objects of the default Storage bucket as the functions' runtime
account (`creativo-functions@…`: Firebase Authentication Admin on the
project, Storage Object User on that bucket; `tools/ops/deploy-identity.sh`
step 7a, runbook §3).
Source: `apps/functions/src/main.ts` (`previewClientErasure`,
`eraseClient`); `docs/architecture/firestore-runbook.md` §1.1 ("The
erasure's reads and writes"), §2.5 and §3.

Security hardening (S-WS-E, S-DEP-6) added the 51st: `setRoles`, the
admin's audited roles change (the staff client card's «Роли» block). It is
bound to `LOG_DIGEST_KEY` like every traced callable (nothing new to
create), writes `users/{uid}.roles` and one `PROFILE_ROLES_CHANGED` row in
one commit, then revokes the target's refresh tokens (`auth.revokeRefreshTokens`)
so their next session is minted from the written roles. The revoke runs as
the functions' runtime service account — the one `eraseClient` deletes Auth
users as, so the same confirmation covers it (runbook §3). A failed revoke answers
`GOVERNANCE_ROLES_SESSIONS_NOT_REVOKED` with the roles committed and fires
the `roles_sessions_not_revoked` alert (the monitoring item below). The
admin's card keeps a retry (Save re-sends the stored set) only while the
admin's browser tab stays open; after a reload or on another device, revoke
with the Admin SDK as the functions' runtime service account —
`getAuth().revokeRefreshTokens('<targetUserId>')`, the uid from the log line
— or save any changed set from the card and then the original back (two
audit rows).
Source: `apps/functions/src/main.ts` (`setRoles`);
`libs/domains/src/team/pipelines/set-roles.pipeline.ts`;
`docs/architecture/firestore-runbook.md` §3.

Staff permissions, stage A, added `setStaffPermissions`: the owner's save
of what each staff level may do. It is bound to `LOG_DIGEST_KEY` like every
traced callable and takes a limited-use App Check token like `setRoles`
(nothing new to create). It writes one document, `settings/staffPermissions`,
and one `TEAM_PERMISSIONS_CHANGED` row in one commit. Nothing has to be
seeded: with no document every level follows the defaults in code, which
are today's behaviour. The same deploy changes who may call eleven existing
callables (hours, days off, analytics, the team): each now reads that
document and the caller's stored account inside its own transaction, so a
change applies to the next call and nobody is signed out. Two things ship
with it: the rules make that one document readable by staff only (3.2), and
its `writeOperationId` gets a single-field index override (3.1). The order
between rules and functions does not matter for this stage, because no
browser reads the document yet.
Source: `apps/functions/src/main.ts` (`setStaffPermissions`);
`libs/domains/src/team/pipelines/set-staff-permissions.pipeline.ts`;
`docs/designs/staff-permissions.md` (P5, P6, stage A).

The client list added the first cell the RULES read (`CLIENT_SEARCH`,
stage C): listing `customers`, and the front desk's list of `users`, take
`searchesClients()`, which reads `settings/staffPermissions` once per
request of a barber or a receptionist. Nothing has to be seeded: without
the document both levels keep the clientele. Deploy the functions before
the owner is told about the row, because only they accept it in a save.
Source: `firestore.rules` (`staffCell`, `searchesClients`);
`docs/designs/staff-permissions.md` (P7).

**Every callable must answer the public.** A browser calls a callable
without a Google credential, so its Cloud Run service needs `allUsers` on
`roles/run.invoker`; who may do what is still decided in the code (Firebase
Auth, App Check, the staff permissions). firebase-tools grants it only when
it creates a callable. An update, or a function skipped as unchanged, keeps
whatever it has, so a callable whose first create failed stays private, and
Cloud Run answers its CORS preflight and every call with its own 403. That
happened on staging, whose first deploy failed every build: its 37
callables stayed private from 2026-11-19 until the owner granted them by
hand on 2026-11-20. So straight after the functions deploy, CI runs
`tools/release/callable-invokers.mjs --project "$PROJECT_ID"`. It makes
every callable without that binding public, and fails if any other
function (a trigger or a schedule, called only by the runtime account) is
open to `allUsers` or `allAuthenticatedUsers`. Add `--dry-run` to only
read and report, under your own application-default credentials.
Source: `node_modules/firebase-tools/lib/deploy/functions/release/fabricator.js`
(`createV2Function`, `updateV2Function`); `tools/release/callable-invokers.mjs`.

### 3.4 Hosting, straight after functions

The hosting predeploy does **not** build. It only runs the preflight with
`--scope web` (P1–P6, P10) over `dist/apps/web/browser`. A build carrying an
App Check site key is the client-side point of no return (section 1, App
Check, step 3). Build first:

```bash
pnpm nx build web
```

```bash
firebase deploy --only hosting:web --project "$PROJECT_ID"
```

Deploy functions and hosting back to back with no gap between them. They share
the callable wire (requests and `HttpsError(status, errorCode, details)`), so
an old web against new functions, or the other way round, can refuse calls.
Source: `firebase.json:26-34`; `docs/architecture/firestore-runbook.md:235`,
`:265-268`.

### 3.5 After the first functions deploy (once)

- [ ] Create the eight logs-based metrics and their alert policies:
      `tools/ops/log-metrics.sh --project "$PROJECT_ID"`, read the dry run,
      then the same with `--apply` (section 1, Monitoring). The metrics count
      only lines written after they exist.
- [ ] If decided (section 1, Data retention): the backstops not yet applied
      — `tools/ops/firestore-backups.sh`, `tools/ops/audit-logs.sh`,
      `tools/ops/log-sink.sh`, each with `--apply`; never `--lock` without
      the owner's explicit word. Re-run the functions-scope preflight: P9
      lists what is in place.

---

## 4. Post-deploy verification

In a fresh browser profile on the production URL:

- [ ] **Guest:** the landing page and its map render. `/book` shows services
      and free times for `loc-center`. `/careers`, `/courses` and `/events`
      load.
- [ ] **Client:** request an OTP by phone and by e-mail, receive it from the
      **real** sender, and verify it. Landing on `/account` proves
      custom-token minting and the IAM grant.
- [ ] **Staff:** `/staff/schedule?view=agenda` loads. Open a visit sheet, and
      add and view a photo (Storage rules).
- [ ] **Admin:** `/admin` redirects to `/admin/loyalty/rhythm`, and
      `/admin/programs` loads.
- [ ] **Headers:** check the response headers on `/` and on a hashed chunk:
      CSP, CSP-Report-Only, HSTS, nosniff, Referrer-Policy,
      Permissions-Policy, COOP, X-Frame-Options and Cache-Control should match
      `firebase.json` (`/`, `/staff` and `/ngsw.json` are `no-cache`, hashed
      chunks are `immutable`). The DevTools console shows no CSP violation.

```bash
curl -sI "https://<domain>/"
```

- [ ] **Logs:** Cloud Logging has **no** `[otp] would send` line. The
      eight metrics of `tools/ops/log-metrics.sh` exist
      (`gcloud logging metrics list --project="$PROJECT_ID"`). Error Reporting
      shows no new group.
- [ ] **The next morning:** the 03:00, 03:30 and 04:00 schedules ran without
      errors.
- [ ] Re-run the preflight.

Source: `apps/web/e2e/csp/csp-smoke.spec.ts:212-340` (the journeys this
mirrors); `firebase.json:35-102`; `docs/architecture/HANDOFF.md:2082` (the `/admin` redirect).
The emulator never enforces composites, TTL, IAM `signBlob` or real delivery,
so this manual pass is the only proof of them.

---

## 5. Pruning retired indexes

Only once functions **and** hosting from the new commit are live:

```bash
firebase deploy --only firestore:indexes --project "$PROJECT_ID"
```

Answer **Yes** to the deletions (`--force` answers yes for you). P3 lists the
candidates as `INFO` until then. On the first deploy there is nothing to prune
(OR-36). A stored-id change is never migrated: the affected collection is
wiped.
Source: `docs/architecture/firestore-runbook.md:236-238`, `:261-263`.

---

## 6. Rollback

- [ ] **Roll back web and functions as a pair, from the same previous green
      commit**, because the callable wire must match on both sides. Functions
      keep no versions, so check out that commit, rebuild the web (the
      hosting predeploy uploads whatever `dist/apps/web/browser` holds and
      never builds; the functions predeploy rebuilds functions itself) and
      redeploy:

```bash
pnpm nx build web
```

```bash
firebase deploy --only functions,hosting:web --project "$PROJECT_ID"
```

- [ ] **Hosting only:** Firebase console → Hosting → the `web` target's site
      (`creativo-web`, or the id you chose) → Release history → Roll back (but
      keep the pair rule above in mind).
- [ ] **Rules:** restore from the console's rules history, or redeploy
      `firestore:rules,storage` from the previous commit.
- [ ] **Escape hatch, emergencies only:** if the preflight can't judge the
      rollback, set `CREATIVO_SKIP_PREFLIGHT=1` for that one deploy, then run
      the preflight by hand afterwards in every scope that deploy skipped:
      the banner prints the exact command, `--scope` included, because a
      by-hand run defaults to the web scope and never runs P7 or P8. Never make it
      a habit.

```bash
CREATIVO_SKIP_PREFLIGHT=1 firebase deploy --only functions,hosting:web --project "$PROJECT_ID"
```

- [ ] **Flags:** turn the web flag off first, then the server param
      (`apps/functions/src/lib/flags.ts:11-13`).
- [ ] **App Check:** set the project's environment back to `"OFF"` in
      `config/app-check.json` and deploy functions only — nothing is
      verified, consumed or refused any more. A shipped site key rolls back
      as `appCheck.siteKey: ''` in `environment.production.ts` plus a web
      deploy (the page then loads no reCAPTCHA). Firestore and Storage
      enforcement are switched off in the console.
- [ ] **A CSP or shell change that has to reach every client now:** returning
      clients run the cached shell and policy for one service-worker cycle.
      Force the update (`SwUpdate`) or ship the `safety-worker.js` kill switch.
- [ ] Indexes are never pruned before section 5, so older code keeps its
      composites. A rollback doesn't undo data writes; that needs PITR
      (section 1).

Source: `docs/architecture/firestore-runbook.md:207`, `:265-267`;
`firebase.json:26-34`; `tools/verify/preflight/preflight.mjs:61-64`,
`:1313-1316` (`preflight()`'s `CREATIVO_SKIP_PREFLIGHT` branch);
`docs/security/csp-baseline.md` ("The service-worker header lag").

---

## 7. Never in production

- [ ] **Never run `pnpm run seed:dev` or `pnpm run dev` against the project.**
      The seed hard-codes `demo-creativo-test` and refuses to run outside
      `127.0.0.1` emulators. It writes fake clients, visits and staff
      accounts.
      Source: `tools/seed-dev-catalog.mjs:130-136`.
- [ ] **Never set `FUNCTIONS_EMULATOR` or any `*_EMULATOR_HOST`** in the
      deploying shell, in `.env.<projectId>` or in the runtime environment.
      Under `FUNCTIONS_EMULATOR=true` every OTP code is the fixed one,
      `devCode` is returned to the caller and the console sender writes every
      code to the log, which means anyone can take over any account. P6 refuses these variables in the shell.
      Source: `apps/functions/src/main.ts:277-278` (`onEmulator`), `:340-343`
      (`identityPorts`), `:511-512` (`requestOtpChallenge`);
      `tools/verify/preflight/preflight.mjs:127-128` (`EMULATOR_VARIABLE`),
      `:217-223` (`checkEnvironment`).
- [ ] **Never deploy the test `WALKIN_ID_KEY`.** `.secret.local` (a public
      TEST value) is written only for `demo-*` projects, and `firebase.json`'s
      `functions.ignore` keeps it and `.env.local` out of the upload. Keep
      those ignore entries. The functions predeploy rebuilds
      `dist/apps/functions` first, and the env writer's own comment says the
      build wipes that folder; even so, don't run a `demo-*` command
      (`pnpm run dev`, `e2e:web`, `verify:p0`, `verify:csp`) in the same tree
      between the build and a real deploy.
      Source: `firebase.json:11-24`; `tools/flags/write-functions-env.mjs:12-20`,
      `:99-102`, `:161-167`.
- [ ] **Keep `emulators: null`** in `environment.production.ts` and
      `environment.staging.ts`. It also keeps the `window.__e2eSignIn` test
      hook unwired.
      Source: `apps/web/src/environments/web-environment.ts` (the one shape);
      `apps/web/src/app/app.ts` (the hook's guard).
- [ ] **Never rotate `WALKIN_ID_KEY`** (section 1), and **never answer Yes to
      deletions on the step-1 index deploy** (section 3.1).
- [ ] **Never deploy production with `FLAGS_ENV=staging`** (or
      `--env staging`): the predeploy would write the staging map into the
      production project's `.env.<projectId>`.
      Source: `tools/flags/write-functions-env.mjs:7-24`, `:109-118`.

---

## 8. Deferred security items to revisit

| Item                                                                 | State at launch                                                                                                                                                                                                                                                                          | Ruling                                                                                                                  |
| -------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| **App Check** on the callables and `reportClientIssues`              | Wired (security hardening Phase 4); the switch is `config/app-check.json`, shipped `OFF`, and the web loads nothing until `appCheck.siteKey` is set. Roll out `MONITOR` → `ENFORCE` per section 1 (App Check); Firestore and Storage enforcement stay console steps after the callables. | Deferred #4, built (`docs/architecture/flips/security-hardening.md` S-RU-17 … S-RU-32); `docs/security/csp-baseline.md` |
| **Trusted Types, enforced**                                          | Report-Only (`require-trusted-types-for 'script'`). Waits until the MapLibre sinks, the SW-registration report and the reCAPTCHA script injection (UNMEASURED) are gone or policied.                                                                                                     | Deferred #3 (`…owner-rulings.md:1471`); `firebase.json:43-46`                                                           |
| **HSTS `preload`**                                                   | Not set (close to irreversible). Add it once the apex domain is final.                                                                                                                                                                                                                   | Deferred #10 (`…owner-rulings.md:1478`); OR-29                                                                          |
| **Firestore connectivity probe** (`www.google.com` in `img-src`)     | Blocked: clients on a failing network report an `img-src` violation and see "no network". Owner's call.                                                                                                                                                                                  | `docs/security/csp-baseline.md` (Follow-ups)                                                                            |
| **Instance caps or warm instances** on the booking and OTP callables | Platform defaults. Only `reportClientIssues` is capped (`maxInstances: 2`, plus a token bucket). **decide**                                                                                                                                                                              | `apps/functions/src/main.ts:1120-1127` (`reportClientIssues`)                                                           |
