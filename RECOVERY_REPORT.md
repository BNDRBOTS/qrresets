# QR Resets / ResourceCite — Recovery Report

Date of work: 2026-12-23. Working branch: `arena/dbf27fb6-qr-resets`. Incoming head: `e93fa89`.

## Part 1 — Forensics (written before any source file was changed)

### 1.1 What was examined
- The clone arrived shallow. It was un-shallowed and every remote branch fetched (18 branches, 88 commits). There are **no tags** and **no pull requests**. The local reflog holds only the clone and checkout.
- GitHub deployment records (49, written by `railway-app[bot]`) and GitHub Actions runs.
- The live site, read-only (`https://qr-resets-production.up.railway.app`: `/api/health`, `/api/stats`, `/api/categories`, `/api/site-copy`).
- Gates re-run on exported copies of `e93fa89`, `2f06c91`, `2a9990a`, `927af12`.

### Corrections to the supplied branch map
| Claim supplied | What the evidence shows |
|---|---|
| `main` @ `88c8497` is stale | Confirmed. |
| Newest work is `2f06c91` | Confirmed as newest **code**. It is **not** a working release (see 1.3). |
| `6fcf158` tops it | It only adds a CI workflow file on top of `2f06c91`. |
| `e93fa89` is a known bad head | Confirmed: its Railway deployment failed. |
| Linear lineage v2 → v3 → v4 → V5 → v7 | **Not linear.** `v2`, `v3`, `v4`, `V5` each fork separately from the `main` line. `v7` starts from `main` with a whole-tree upload (`b7dd918`). |

### a) Newest complete, working state
- **Last state proven working in production: `2a9990a`** (2026-09-09). Its deployment is the most recent with status `success`. The live `/api/health` response has no verifier field, which matches this build and not the Sep-20 code.
- **Newest code: `2f06c91`.** It is a direct descendant of `e93fa89` and of `2a9990a`, so it contains everything in both. It never deployed successfully.
- **Restoration base chosen: `2f06c91`** (merged into the working branch from `e93fa89`, commit `a082a2d`), then repair forward. Nothing is reverted.

### b) How and when it regressed

| When | Commits | What happened |
|---|---|---|
| Aug 23 | `6532158`…`8ad1b96` (`v4`) | Admin sign-in fixed to force a full page load after login (`5f5b7f3`). |
| Sep 4 00:31–01:08 | `792bcf7`, `75c2222`, `9cbbe1d` | Bulk uploads onto `V5` ("Fable" changes). All three deployments **failed**. |
| Sep 4 03:13 | `d8278c1` | "Revert Fable V5 changes". Also failed to deploy. |
| Sep 4 03:33 | `927af12` | Type fix; `V5` builds again. |
| Sep 7 19:14 | `b7dd918` | New line (`v7`) created by uploading a whole source tree (156 files) on top of stale `main`. It was not merged from `v4`, so the `v4` sign-in fix was silently left behind. |
| Sep 8–9 | `e3d86ff`…`2a9990a` | Header, carousel and colour fixes. `2a9990a` deploys successfully. **Last good release.** |
| Sep 20 11:40–12:42 | `250e652`…`e93fa89` | ~30 small commits, seconds to minutes apart, adding a Python verifier requirement, a Docker build, and an end-to-end test inside the build. No deployment in this series succeeded. |
| Sep 20 12:39 | `af957a0` | Railway switched from `railpack` to `Dockerfile` and `buildCommand` removed from `railway.toml`, but two release tests still required the old lines. |
| Sep 20 12:42 | `e93fa89` | Deployment **failed** (bad head). |
| Sep 20 12:44–12:53 | `c102694`…`2f06c91` | Seed made bootstrap-only, health decoupled from row counts, E2E hang fixed, tests partly updated. Deployments `72e17f2`, `c55f07f`, `0ce0450`, `2f06c91` all **failed**. |

**Root cause of the current non-deployable state (reproduced):** `npm run build` runs `verify:prebuild`, which runs the contract tests. On `2f06c91` two of them fail (`tests/release-contract.test.mjs`, tests 64 and 66): both require `buildCommand = "npm run build"` in `railway.toml`, which `af957a0` removed. 132 pass, 2 fail. The Docker build therefore cannot complete.

**Second failure mode (from CI annotations):** the `final-docker-runtime-validation` run hit the 30-minute limit because the in-build E2E never exited. `21ca513` addresses it; it had not been proven, because the next run stopped earlier on the failing tests.

**Likely consequence for the live site (inference, not observed):** `2a9990a` builds with `railpack` and does not install Python, while its import pipeline runs a Python verifier. Appended bulk imports on the live site are therefore likely to stall or fail. The Sep-20 work was an attempt to fix this.

### c) Lost-fix inventory

Method: for every file a side branch changed, each added line was searched for in the incoming head; every hit was then read.

| # | Item | Where it lives | Verdict |
|---|---|---|---|
| L1 | Hard navigation after admin sign-in (`window.location.assign`) so the new session cookie reaches the server-side `/admin` gate | `v4` `5f5b7f3` | **LOST → restore** |
| L2 | Release fix-ups after `e93fa89` (bootstrap-only seed, health decoupling, E2E exit) | `c102694`…`2f06c91` | **Missing from head → merged (`a082a2d`)** |
| L3 | Identity-conflict check on import (`findExistingIdentityConflict`) | `v3`/`v4` | Present, moved into `resource-service.ts`. |
| L4 | QueryProvider at app level | `v4` | Present in `providers.tsx`. |
| L5 | Verification review / publish / cleanup controls | `V5` | Present, newer versions with confirmations. |
| L6 | Verifier checkpoint, version and retry handling | `V5` | Present in rewritten form. |
| L7 | `V5` search accumulator + `search-semantics-contract` test | `9cbbe1d` | Deliberately reverted by `d8278c1`; current code keeps the same ranking via `resource-pagination.ts`. Not restored. |
| L8 | `v2` category tiles with contact-coverage metrics, extra icons | `c1b276a` | A parallel design never merged. Superseded by the ResourceCite design, which contract tests require. Not restored. |
| L9 | Tags in search suggestions, priority presentation, pending-register dialog, card contact chips | dropped by `b7dd918`/`c2f5de9` | Deliberate product decisions locked by contract tests. Not restored. |

### Baseline on the incoming head `e93fa89` (before any change)

| Gate | Result |
|---|---|
| verify:package / dataset / imports / syntax | pass |
| typecheck | pass |
| test:ingestion | 10/10 |
| test:contracts | **132 pass, 2 fail** |
| lint | **4 errors, 33 warnings** |
| verify:release | **fail** |

### Safety
The incoming head is preserved by the local tag `safety/2026-12-23-incoming-head` (the session allows only one branch, so a tag is used instead of a safety branch). Remote `safety/pre-recovery-20260920-bad-head` also still points to it.

## Part 2 — Decisions and changes

Written 2026-12-23, after the work. Each change is its own commit with evidence in the message.

| Commit | Change | Decision / tradeoff |
|---|---|---|
| `a082a2d` | Merged the Sep-20 release fixes (`c102694..2f06c91`) | Forward merge; nothing reverted |
| `ed1b844` | Contract tests assert the build gate in the Dockerfile | `af957a0` moved the gate there; same requirement, new location |
| `7f5b539` | All 4 lint errors fixed, unused code removed | No rule disabled; 10 warnings remain |
| `9e38e14` | Restored full-page navigation after admin sign-in (lost fix L1) | |
| `dee2ce3` | Scheduled link-health probes; no anonymous report requests | Daily, `LINK_HEALTH_INTERVAL_HOURS`. Public status dots stay for a signed-in admin only |
| `23cba16` | Link Audit empty-state layout and wording | |
| `693aa6f` | Importer names every record the publication gate holds back | Gate unchanged (see open decision) |
| `634af2c` | Hairlines, borders and divider lines removed through shared tokens | Inputs, focus rings and selected states keep outlines; palette unchanged |
| `7ba0766` | Mobile detail overflow, hidden search icon, double clear button, plural, dialog warnings | |
| CI commits | GitHub Actions release gates and Docker boot/restart check; health gate no longer hangs | Deploys nothing |

Branch `865ba7e`, `25c99e9`, `7739bb2`: CI and contract adjustments only, superseded by the above. Not merged.
Safety: a local tag only (`safety/2026-12-23-incoming-head`), because this session may use one branch. The remote branch `safety/pre-recovery-20260920-bad-head` also holds `e93fa89`.

### Verification

- GitHub Actions run 51216583858: `npm run build` (including the controlled end-to-end test), lint, contract tests, ingestion tests and `verify:release` all succeeded; the Docker image built, passed health, restarted on the same volume and did not re-seed.
- Browser (Chromium, 1280px and 390px): home, category and search lists, resource detail, crisis panel, menu, admin sign-in and all eight admin tabs. Dark mode spot-checked. **These browser and import checks ran on a local build that used a stand-in SQLite driver** because Prisma engines cannot be downloaded in the sandbox.
- Import: replacing with the 114-row canonical dataset twice gave identical content the second time apart from timestamps; re-appending existing IDs was rejected.

### Open decision for the owner

Five records have no phone, email or website: NDRN, Brevard County FL Fathers Rights Movement, Colorado Fathers Rights Movement, Trauma, ACEs & DV Center. The first-boot seed publishes them; the importer holds them back. A bulk replace therefore takes the public count from 114 to 109. Either add contact details or decide which rule should win.

### Not done

- Not merged or deployed. Railway health, admin on the deployed site and live link probes are unverified: merging may auto-deploy, and no Railway access is connected.
- Admin create/edit/delete, site-copy publishing, compare, collections and QR forms were not clicked through in a browser.
- Import normalization (titles, acronyms, casing, phone display) was not extended beyond existing behaviour.
- Frontend simplification covered lines and borders only; navigation and one-primary-action-per-view were not redesigned. Cards keep their shadows.
- No full dead-code or console-logging audit.

## Part 3: ingestion and verification hardening (2026-12-23)

**Changed**
- Uploaded and pasted documents are read by `verifier/ingest.py`. Every non-blank line ends up in a record, is structure, or is listed as not used.
- Uploaded documents are staged for verification; nothing from them is written straight to cards.
- Public pages show a card only if it passed verification or an admin switched its override on. Crisis hotlines require a real pass.
- The verifier can reach public network addresses only (`verifier/guarded_run.py`).
- The dashboard lists overridden cards, hidden cards, failed uploads, unfinished runs and unused lines.
- The end-to-end harness no longer leaves its server running.

**Tested**
- 32 parser tests plus a 120,000-document random-layout fuzz run with no lost phone, email or link.
- Over real HTTP on a local copy: anonymous access refused, internal and metadata addresses blocked, fake phone and email held, oversized and binary input refused, a clean record auto-published and re-verified.

**Limits**
- A passed check means the site was reachable, the name matched and listed contacts were found on it. It is not a human confirmation.
- A re-check withdraws the verified mark only when the website is confirmed dead.
- Existing privacy redaction can still alter description text when a card is created; the original text stays on the verification record.
- "Replace every resource" accepts only a dashboard backup and trusts its verified flags; it does not re-verify.
- A single NUL byte causes the whole file to be refused.
- Sites that block automated visitors or need JavaScript are held for review.
- The 11 dataset rows not marked verified are now hidden until verified or overridden. `Trauma` and `ACEs & DV Center` look like one name split in two.
