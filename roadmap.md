# Messages Open profile links (owner, Dec 14 2026) — not published
- [x] Clickable contact name and Open profile button using the participant id/type already returned by the conversation list; personnel, applicant, customer and vendor destinations; unsupported contacts have no link. Applicant Pool opens the linked record; browser Back retains the conversation URL.
- [x] Verified signed in with writes blocked: personnel profile and applicant record, clickable name, Close stays closed, Back restores both exact conversation URLs, Ctrl-click opens a native browser tab, no page errors. Customer link destination observed; vendor and unsupported-contact hiding covered by unit tests.

# Staffing Map rebuild (owner, Dec 14 2026) — PAUSED by the owner, do not continue until asked
- Paused Dec 14: the Event map (`EventOverview.tsx`), the Staffing Map page and `PersonnelApplicantMap.tsx` are back to the published version. The rebuild is kept, unused, in `paused/staffing-map-rebuild/` (also in commit 4cc2ebf8); see its README for how to resume.
- [ ] When resumed: move the files back, confirm the build, run all tests, open both maps in a browser, measure after (before: 55 requests, 1.81 s, 3,085 KB of code), record the rules in src/AGENTS.md and memory.

# Slow location opening from inside a project (owner, Dec 14 2026) — fixed, not published
- [x] Cause: the page header re-read every loaded answer on every data event (`WorkspaceHeader`); fixed with `src/lib/crumbLabels.ts` (+test). Project → location 3.1–7.3 s → 0.6–0.7 s on the built app (26 s → 0.8 s on the development copy); direct load unchanged (~1.1 s).

# Onboarding Review queue (owner, Dec 14 2026) — not published
- [x] Workforce → Onboarding Review below Personnel with a count badge; queue, switch for inactive / do not hire, side panel, Complete I-9 & Next, Skip, J/K/arrows/Enter; tests pass. Checked signed in with saves blocked: list, badge, panel, keys, skip, instant removal and return after a failed save.
- Not exercised: a real "Complete" save and the notification marking on live data (would change a real worker), a phone.
- Owner to know: no document has an AI check result yet (0 of 300), so "Unverified document" shows on everyone with documents.

# Speed pass 2 (owner, Dec 14 2026) — not published
- [x] Messages: one-request list and thread (invoker functions), shared live channel that patches the cache, read-in-place, photos signed per visible batch, templates on open, latest 50 + older on scroll up.
- [x] Shared own-rate / today's-sessions / session-access look-ups; Bills sync badges in one request; Applicant Pool no longer downloads every form answer; People header totals in one request; closed reminder/template windows ask nothing; indexes added.
- [x] Before/after timings for every menu screen; all tests pass.
- Not done, waits on the owner: People "Load more" with server-side filters (273 people, one 69 KB request; the table's own sort/filter/export/select-all work on the whole list); showing screens before the role answer (several screens redirect on role and would bounce admins); trimming every list to displayed columns (rows feed edit forms and exports).
- Not exercised: loading older messages in a real thread (none has more than 50), a real mark-as-read write, a phone.

# Number input zero defaults
- [x] Shared number focus/blur behavior and blank-zero rate/plain line-item fields; all 927 tests, TypeScript, preview build and read-only Personnel browser check pass. No data changes or publishing.

# Agency workers' "missing" markers (owner, Dec 12 2026)
- [x] Photo is the only profile gap for agency workers ("Missing: photo", blocks badges); "Agency form: complete / incomplete" on the vendor Agency tab, proposed workers and the agency Team page; roster Onboarding column and count, profile page, badge windows and onboarding reminder list follow the same rule.
- Not checked in a browser: the agency's own Team page (needs an agency login), the bulk badge window, issuing a badge from the Badge menu.

# Day actions in the roster table (owner, Dec 12 2026)
- [x] Row ⋯ menu "Today" section, bulk "Today ▸", side panel "Today" tab with the person's times; day list stays collapsed below for full-crew editing and printing. Shared write path with the day list; copy-only signature link.
- Not checked: the read-only view for non-managers in a browser, the bulk bar on a phone, a real signature text.
- Still only in the day list: other days, approving a late arrival, "Mark signed on site", adding someone who is not on the roster to a day.

# Next-step text for people still onboarding (owner, Dec 11 2026)
- [ ] 1 Onboarding-stage default text (EN/ES): site, report date/time, shift, full street address, contact line, "Finish onboarding to keep your spot: {link}".
- [ ] 2 After onboarding completes: automatic arrival/confirmation text once per assignment, quiet hours held to 7 AM, all skips, logged.
- [ ] 3 Roster label "Onboarding link sent HHMM · confirmation goes out when they finish".
- [ ] 4 Send dialog lists who failed or was skipped and why.

# Staffing Agency Portal
- [x] Phase 1 accounts, agency task orders, signing. Phase 2 team, agency-entered contacts only, worker extras (emergency contact, languages, certifications, ID). Phase 3 proposals, FF approval with requirement checks, roster pending/active, unassign requests, counts on vendor tab and site page. Phase 4 daily hours and check-in status, weekly statements at the agency rate, one invoice per week per task order, admin approval creates an open vendor bill.
- [x] Hours/invoice phase reworked to Patriot's sub-portal workflow: publish week, approve/dispute per person, AINV numbers, approval email (Settings → Emails), invoice tracker with payments on both sides.
- [x] Net X days and due dates, server-side access limit by role, sub-account requests with FF approval, suspend/reactivate/cancel, agency settings and private logo, agency-branded worker onboarding page, roster status in Team.
- Left behind: one 68-byte made-up test logo file in the private agency-logos bucket (cannot be deleted from here).
- Open, waits on the owner: whether agency workers must also give home address / date of birth (the 8-step FF onboarding form was not reused); master agreement (two owner messages disagree; the later "no master agreement" is in force); whether mob/demob should be added to statements automatically; whether hours should count as project cost before the invoice is approved.
- [x] Agency admin invite with preview, status and Resend; agency-branded worker form (five steps, employer statement, site terms, project-only text consent); Team page "Copy profile link" and "Text it to them" from the agency's own phone.
- Not built: agency uploading its own COI/W-9, PDF copy of a signed task order, switching off the old hours-only link.
- [x] Agency worker form trimmed (owner, Dec 12): three steps, required = legal name, mobile, photo, emergency contact, location check-in answer, fine-print acceptance; sizes only with "Fairfield issues gear" (task order or site switch), certifications only when the task order requires one; ZIP and email optional; sex, languages, photo ID and site terms removed.
- Open, waits on the owner: whether the photo consent (names Fairfield as the holder) may stay as is on the agency form; whether "Don't allow" on the location question should stay possible; certifications follow the task order only (positions have no requirement field).

# Phase 4 — apply friction, positions, sources, metrics, carry-overs
- [x] 1 Form friction: auto-normalised phone/email/ZIP/names, error toast + scroll, editable empty locked fields, optional work-auth/start/transport, one-tap consent, phone-first confirmed live.
- [x] 2 Position accuracy: position_id + trigger + backfill (520), single position auto-selected, matcher generic-term fix + rescore; public position list repaired for applicants and made read-only.
- [x] 3 Source tracking, tagged links, "Copy link for…", referral codes, open-jobs page, referrer on application, Referrals count.
- [x] 4 Recruiting metrics function, project header strip, company card with by-source table.
- [x] 5 Applicant direct text: recipient type allowed, opt-out refusal, error shown in Messages.
- [x] 6 Worker text consent: onboarding checkbox, portal switch, request action (single + bulk), YES/STOP replies.
- [x] 7 Explicit personnel columns + guard test; revoke proposal in docs/proposals (NOT applied).
- Not exercised live: real sends (direct applicant text, consent request, YES/STOP reply), a real application submit, worker portal and onboarding screens in a browser.

# Sign-in template grid cleanup
## Worker punch demo
- [x] Shared in-memory /punch/demo, late/early and EN/ES, simulated GPS and admin-only demo SMS branch. Browser in/out/reasons verified zero backend calls/punch storage; owner Settings send intercepted (no real SMS), desktop/phone checked. Typecheck and 574 tests passed; SMS branch deployed, no data writes or publishing.
## Location Crew cleanup — iPhone
- [x] Fix daily staffing source fallback and cover role mapping with tests.
- [x] Merge Crew add actions, label remaining controls, and collapse task-order allocation without removing features.
- [x] Verify populated phone/desktop views, both Add dialogs, expected/site editors and source precedence; 519 local tests and automatic typecheck/build passed. No production writes, messages, permission changes or publishing; physical iPhone and saving unchanged dialogs not exercised.

- [x] Removed the recognized legacy spreadsheet grid drawing from shared generated copies and unsigned-template previews/placement; seven-column strokes, logo and text preserved. Visually checked blank Garner PDF and real desktop Generate sheets download; 10 tests and preview build passed. No saved originals, locked PDFs, database or timekeeping changes.

# Move onboarding — owner approved with six corrections
- [x] Prepared functions-only SQL against live columns/FKs/indexes/triggers; isolated compile and move/16 guards/conflict rollback/privacy/login/unique-skip tests pass. No live changes or fixtures; SQL awaits owner approval.
- [x] Applied 0085 with all six corrections; built admin-only eligible pair action and identity/conflict dialog; 30 tests and preview pass. No operational locks/writes, existing function changes or schema changes beyond new functions.
- [x] Owner-approved 0086 repairs only the new preview without the broken banking reader; existing banking function untouched. Desktop/390px actual admin preview/dialog/execute pass; profile defaults source/contact target, city override retained; missing-choice and reversed ineligible calls rejected. Target time-entry/assignment/check-in-token/link-open rows byte-identical; evidence moved, source inactive/stamped, target completed with gender/consent/address coordinates.
- [x] 30 tests plus isolated final SQL move/16 blockers/rollback/privacy/internal non-admin/portal/five collision checks pass; anonymous live denial verified. Punch/kiosk and legacy onboarding completion/used-link UI pass; protected diff clean. Every live fixture removed and zero checks passed; build OK. Live both-login/both-completed rejection, fresh non-admin session, ciphertext-only banking, concurrency and physical devices unverified; non-FK link-open race not eliminated.

# Four approved audit fixes
- [x] Live pg_constraint verified all 32 cascading children: 21 protected including financial references, 11 explicitly disposable excluded; each added table has a blocking test. Signature-only/hotel-only live fixtures blocked with evidence preserved.
- [x] Clean-worker dialog automatically completed applicant/application deletion and closed with existing toast; history worker deactivated, applicant retained with requested toast. Reverse Approval untouched.
- [x] Actual sender with mocked Resend passed failure retention, success revocation and createOnly no-email/no-tracking; existing Share reused token on desktop/390px without writes.
- [x] Filtered live anti-joins returned exactly unkeyed terminal/live 25h unopened fixtures, excluding keyed/young/expired/opened/revoked/used. Empty live candidate read ~153ms; actual mocked idle handler ~12ms, zero provider/alert calls. 72h/550ms retained; cron jobs unchanged. 42 tests and protected diff/punch/kiosk/legacy completion gate passed; disposable fixtures removed and cleanup verified. Actual provider sends, hosted scheduled execution and physical devices unverified.

# Personnel duplicate details and safe deletion
- [x] Batched paginated admin/manager-only history summaries on Possible duplicates; Merge remains removed.
- [x] Both permanent deletion paths (Personnel list/bulk and linked applicant deletion) share fail-closed preflight and mutation rechecks. Existing profile/mobile Deactivate preserves history; duplicates has no delete action. Assignment-only records also blocked to avoid a false no-assignments confirmation. No migration or protected operational changes; frontend checks are not atomic race prevention.
- [x] Thirteen tests, desktop/390px duplicate counts, desktop blocked-delete and phone mixed-bulk flow passed: clean deleted, protected deactivated, one time entry/document retained. Legacy token completed with W9/document/bank/signatures; punch/kiosk loaded with no page errors or real sends. Disposable cleanup performed and checked; preview clean. Physical devices, fresh field-account denial and concurrent-write races not exercised.

# Profile cleanup and Share onboarding
- [x] Simplified header / More actions and collapsed personnel consents only; duplicate E-Verify Pending moved out of header; existing revoke/approval confirmation logic preserved.
- [x] Shared editable bilingual Share dialog on profile/post-add; existing token first, admin/manager createOnly fallback without email/tracking and unchanged 21-day expiry/old-token handling. Shared-only 24h alerts intentionally unsupported without DB changes.
- [x] Eight unit tests; desktop/390px header/share edited Copy/More confirm/consents; live createOnly one token/no delivery and repeat Share reuse; mocked email failure/retry post-add one insert passed. Legacy onboarding saved document/W9/bank/signatures and used-link UI; punch/kiosk loads and protected diff passed. Disposable records cleaned. No migrations, schema/DB functions/onboarding-page/timekeeping changes; physical phones and actual email delivery not exercised.

# Approved onboarding delivery alerts
- [x] Migration 0084 adds nullable bounce/open fields, private deliveries/alert keys and three new RPCs only; no existing function replacement, constraint change or row backfill. Send tracking deployed; legacy registration service caller preserved; unauthorized sends rejected.
- [x] Combined managed 30-minute monitor deployed/scheduled (job 11); existing paused jobs untouched. Profile warnings clear on opening/completion/new tracked link; admin bell/page Copy, Resend, Edit actions; registration-only alerts link personnel queue until a profile exists.
- [x] 13 mocked-provider/link tests pass; disposable 25h bounce/unopened generated exactly two keys and 12 notifications for six admins despite duplicate calls; under-24h creates none. Profile/copy/editor and phone first-open passed; legacy completion saved documents/W9/bank/signatures, used-link UI passed. Punch/kiosk load and protected-file diff passed; preview clean. Real provider retrieval and actual scheduled execution not yet observed; no real sends. SQL delivered in Files; fixtures cleaned and verified separately.

# Onboarding email-on-add and copy — reduced owner scope
- [x] Default-checked manager email-on-add checkbox, post-save confirmation/link/copy and warning/retry without reinserting personnel. Browser verified one insert, mocked failure then success and clipboard; unchecked behavior unit-tested.
- [x] Profile Copy link reads only current unused/unrevoked/unexpired onboarding token. Valid-copy browser passed; absent token explains Resend also emails and sends nothing.
- [x] Removed personnel Merge from Possible duplicates; retained both profile links and Not duplicates. Browser confirmed; other entity merges unchanged.
- [x] Regression gate: git diff excludes all database/functions/protected operational files; real punch/kiosk loaded at 390px without errors, punch-open log intercepted. Disposable legacy email-default token opened and existing completion RPC saved bank/W9/signatures/document/contact, status completed and token used; UI showed used-link state. Eleven tests and preview build passed. All fixture/person/token/document/contact/notification/audit counts zero. No real email/SMS, migrations or new schema/functions; Phase 1 unchanged. Full eight-step onboarding UI and actual provider delivery not exercised.

# Search focus stability
- [x] Personnel hook retains previous data; page shows spinner only without data and sends 300ms-debounced search while input/session updates immediately. Projects, Job Postings, Master Applicants, Workforce, Vendors, Customers and shared grids use local search, so no matching server-search unmount fix needed. Read-only 1440/390 delayed-response checks retained raymond/focus, one request per continuous entry, matching results, backspace and clear restoration; debounce test and preview passed, no data modified.

# Selection-state cleanup
- [x] Removed persisted selection from Personnel, Projects, Job Postings, Master Applicants, shared grids, Event grids, location roster/attendance/assets, project assets and project roster; stale keys cleared on load/unmount. Personnel and Job Postings two-row Back roundtrips retained search and cleared IDs; Personnel exit clears IDs. Workforce already uses local state and passed unchanged. Three cleanup tests passed, preview clean, no production data changed.

# Shell navigation
- [x] Replace-current navigation; optional modifier/header tabs with five-unpinned LRU/pins/migration; Back/breadcrumbs/Recent and shell scroll restoration; shared dirty guard in TO/timesheet editors. Read-only 1440/390 checks passed for navigation, migration, pins/eviction, Recent, browser Back/Forward, desktop grid/phone scroll and dirty wizard Stay; three tab tests passed. Native phone hardware/close prompt and individual timesheet dirty forms were not exercised; no production records changed.

# Public application submit reliability
- [x] Service-only transactional email/phone reuse and same-posting update; contact normalization and protected staff fields preserved. Four transport attempts verified at 1/3/6-second intervals with bilingual saved-answers/Retry, reload retained answers/consents/private photo reference and normal success screen. One disposable applicant/two applications verified across repeated and phone-only submissions; fixtures removed. Four focused tests and preview build pass. Watchdog and real incidents unchanged; no texts sent.

# Project form cleanup
- [x] Stand by enum/types/labels and legacy filters; customer-free creation/edit/duplication writes and summaries, location-first billing/customer grouping and task-order export references. Phone project creation read back Stand by with null customer fields; desktop/phone wizard and existing Florida event inspected read-only. 24 focused tests and tsgo pass; disposable projects/audits removed; preview clean. No historical customer data, task orders or locations changed.

# Location per diem day counts
- [x] Manager-only half-day forms, location summaries/optional columns, manual TO billing and labeled XLSX export added. Types regenerated; 31 focused tests and requested tsgo pass, preview clean. Seeded 5050/5051 inspected read-only; disposable active/complete/closed saves read back at 390px and all fixtures removed. Desktop/phone forms and export verified; 5049 null-days auto billing unchanged. Fresh field browser not exercised; manager-only source query gating and dollar-free formatter retained.

# Mobile bulk actions and long-press
- [x] Shared compact phone selection bar above dock, direct status/Assign/Edit/export, additional actions menu, scroll-cancelled 500ms selection/context menus and desktop row right-click. Existing row actions retained; manager-only controls, supported status equivalents and no deletes. Phone Personnel/projects/assets now use shared cards; Applicant Pool has guarded contact Open/Edit/Add and new/inactive toggles without approvals.
- [x] 390px Locations and Personnel disposable deactivate/activate readback restored active, all fixture projects/locations/personnel removed (zero remaining). Long-press selects, movement cancels, multi-select hides Edit, existing edit dialogs and Personnel Assign open without saving, selected exports download, desktop menu works. Twelve focused tests pass; preview clean and final browser reports no page errors. Owner records read-only, no texts/punches. Separate field browser not exercised; shared role gating and dollar columns preserved.

# Task-order engine
- [x] Finish owner-requested verification: 5049 TO-1..4 unchanged (current 4 Operator/2 Supervisor/2 Truck), legacy terms absent; disposable draft create/edit/accept and terms carry passed. Reduction blocked additions and browser Demobilize saved. Agency signup conflict, manager resolution/approval and permanent ownership guard passed without texts. All disposable rows, private signatures and related audit records removed.
- [x] Extend structured lines/terms and previews; corrected exact-time deductions, duplicate/direction validation and preservation of server numbering on draft acceptance.
- [x] TO-owned MOBE/DEMOBE blank and signed sheets, signed-source summaries and XLSX/PDF downloads verified. Private signature capture retains evidence without mutating punches; midday terms split hours and globally deduplicate worked-day allowances.
- [x] Exact active location roster enforced in text batch and per-send checks; live wrong-location/unassigned recipients rejected before provider calls. Agency links named by agency; corrected phone-matched conflict resolution.
- [x] Fifty-two focused tests passed, desktop/390px forms loaded, latest preview build OK; manager-only RLS and SELECT grants, no anonymous function execution or table privileges. Fresh field-account browser test not run; financial denial verified through grants/server checks, not claimed as field UI end-to-end.

# Punch improvements
- [x] Final pass: isolated SQL rollback passed exact frozen close/12h ledger, blank actual, 13.25h approval/12h denial, dry-run/idempotency and future/manual/locked/48h-history/approved-extension guards. 33 focused plus 3 mocked notification tests passed. Fixed notices to frozen HHMM schedule with timezone fallback and per-stay dedupe (legacy reservations retained); live projection and owner/service dry-runs HTTP 200, zero texts. Scheduled roster callback HTTP 200 at 1840/1850; jobs unchanged. Anonymous GPS granted/denied persisted without punches; owner saw both events and flagged closed stay. Disposable records all removed, isolated rollback counts zero, preview build OK. Revoked inherited anonymous/direct-write event-table grants; manager SELECT RLS and token-only inserts retained. Unmanaged legacy stale callback still rejects unauthenticated jobs (403); authenticated roster callback owns automatic closure.
- [x] Guarded frozen-schedule auto-close via existing active ten-minute roster callback; blank actual checkout and separate reported corrections, owner approval/denial recount, opt-out-aware reserved SMS. Existing jobs unchanged. Disposable close verified exact end/12h, approval 13.25h and denial 12h; live roster dry-run HTTP 200 with zero texts. Unmanaged stale callback now requires existing service/job credentials; its older unauthenticated requests cannot mutate records.
- [x] Immediate token-scoped GPS/unavailable link-open events; manager attendance details retain events without same-day punches. Real anonymous 390px GPS/denial and correction dialog, manager detail checked. Disposable project/location/worker/stay/events/requests/ledger/alerts/audits removed; Juan link and owner punches untouched. Focused regressions and preview pass; no worker texts sent. The existing ten-minute callback closes at stored schedule time, with up to ten minutes notification delay.

# MX-style mobile Home
- [x] Final pass: white dock verified at 390px; profile uses self-only active sites or the user's last eligible selection, never a hardcoded event. Owner top bar, 17-count inbox, switcher/reload, dismiss, lazy Add/New TO, Profile and online/offline checked; desktop unchanged, 20 tests pass and build OK. Juan link confirmed intact; no business writes or sends.
- [ ] Fresh jperez 390px verification blocked: the approved-account session mint now refuses because user approval is unavailable in this context. Prior real field verification remains recorded below; no new impersonation or data changes attempted.
- [x] Light profile/featured/menu cards and floating role dock, real read/online status and scope switcher; existing actions/destinations retained.
- [x] Manager and approved jperez/ Juan verified at 390px: menu, switcher, Add, Profile, online/offline, 47.86 worker hours and no manager/dollar content; approvals access redirects to worker portal. Desktop operations retained; 19 tests pass. Juan link confirmed unchanged, no punches/texts/business data writes.

# Phone-first operations
- [x] Five-item manager phone navigation, shared live approvals badge/inbox, focused Home without Sales; field phone navigation omits manager tools.
- [x] Location attendance-first layout, military edits, grouped roster and authorization; secondary details collapsed. Phone grid cards preserve desktop tables.
- [x] Owner 390px Home/inbox (17 pending actions)/5049 location/audited-edit dialog/public live punch page verified; phone Personnel/Time/Event screens show no visible spreadsheets or overflow, desktop retains its table. Thirty-six focused tests pass; no owner decisions, punches, messages, records or schedules changed. Worker verification completed below.
- [x] Approved jperez linked to Juan verified read-only at 390px with populated self-only My Day and 47.86 weekly hours; link retained.

# Information architecture
- [x] Global Locations shared grid defaults to active sites; project/status/customer filters and project/type/count columns verified. Locations follows Projects in desktop/mobile navigation; Staffing Map follows Bench. Field Mode has a header/Home action and event chooser.
- [x] Five event-only tabs; aggregate rollups/map and separate Customers / Vendors & Agencies panels, project-menu settings, location authorization/customer/demob strips, Financials missing-rate warnings and crew mileage. Old deployment/crew/time tabs redirect; task orders and service detail remain location-owned; roster/crew setup resides in Recruiting.
- [x] Confirmed early-arrival review query now constrains exact location plus project. Signed-in Florida checks: four pins, 18 person-days/207.03 hours, active 2/all 4 locations and Patriot filtering, 5049 attendance/TOs, settings, old link redirect, phone navigation/no overflow. Thirty-eight focused tests passed; no production records, files, messages, or schedules changed.

# Projects as events
- [x] Managed EM/DC/DCBASECAMP types with manager settings, optional project default, location customer backfill, new-location defaults, and location-scoped portal reads/submissions; historical orders/PDFs untouched.
- [x] Event overview with editable parameters, four status-colored location pins, customer/vendor/location/on-site summaries, and type/customer grid filters; Locations command center retained.
- [x] Florida Floods saved as EM; Patriot derived across four locations, pin navigation, combined filters, settings and desktop/mobile verified. Forty-six focused tests passed; preview clean. No verification rows, punches, messages or historical financial changes.

# Security lockdown
- [x] Inventory and revoke anonymous privileged non-public RPCs; close backup conversation tables and future function defaults.
- [x] Guard intake and authenticated mutation callers; token-only safe vendor onboarding; one-time token application edits restored.
- [x] Private evidence buckets, ten-minute staff previews, token-owned public media, and private PDF signature loaders.
- [x] Anonymous photo/application submit and punch/signature persisted; photo request and disposable customer/agency portals passed; primary verification records and test objects removed. Old-style public object access returns HTTP 400.
- [x] Real 5049 daily PDF: 19 people, 18 signed; customer and signed-document renderers verified with private ink and generated test sources. Thirty-five focused tests passed.
- [ ] No historical field-captures object exists (bucket count zero); exact historical-object denial cannot be exercised. Real temporary field object tested HTTP 400 and removed.
- [ ] Broad advisor hardening remains: security-definer view/privileged function review and unrelated edge-function findings. Changes to shared field-directory permissions require preserving minimal field reads; no blanket access expansion or claim of a clean scan.

# Location-first join headings
- [x] Location-scoped registration/confirmation leads with location and secondary project in EN/ES, including agency branding; whole-project links remain project-led. Copy/SMS text uses the same primary scope and translated sign-up label.
- [x] Anonymous exact DOM token EN/ES and intercepted confirmations passed; owner clipboard showed location-led agency text. No active whole-project token found on Florida, so whole-project EN/ES presentation checked with intercepted info only. No production writes or sends.

# Join-link employer labels
- [x] Shared active-link rows show agency/customer names and non-billable labels; agency copy/SMS text includes sign-up name, while raw URL/QR remain unchanged. Recruiting opens the same shared dialog.
- [x] Owner browser verified 5049 DOM SOLUTIONS row, real clipboard readback, SMS content and Recruiting list; no records changed or messages sent.

# Join page agency branding
- [x] Existing token-validated get_join_info now returns only agency name/logo alongside its existing fields; shared HTTPS logo validation, prominent EN/ES agency heading and small powered-by footer on registration/confirmation. FRG-only links unchanged.
- [x] Anonymous exact DOM token showed name-only branding and no FRG header in EN/ES; live non-vendor token retained FRG. EN/ES confirmations checked with intercepted submission (no production requests). Thirteen tests passed, preview clean, no browser errors or fixtures.

# Project personnel roster
- [x] Extended assignment history with synchronized activity and server-added metadata, minimal staff roster/directory RPCs, manager-only audited membership writes and explicit manager WITH CHECK. Backfill left zero missing active location/worked people; all approved joins have membership, with a server approval trigger covering existing-location cases.
- [x] Shared searchable FRG/Agency/Customer directory and bench stars, Crew roster count/removal, scoped location/crew/day/lodging/asset/contact/demobe choices and add affordances. Existing dated attendance/signature history and global Personnel directory retained; roster add sends no messages. Legacy assignment delete now retires history.
- [x] Signed browser Florida outsider excluded then added/read back immediately without location assignment, removed with ended history retained. Fresh verification project showed exact empty state; all temporary projects/membership/audits cleaned. Existing 5049 crew 5/5 and 5048 crew 2/2 covered; 16 rule/employer/history tests passed, preview clean and no runtime errors.

# Project vendor roster
- [x] Unique soft-active project vendor membership, actor/time/audit stamps, manager/admin writes and staff reads; explicit no-anonymous/no-delete privileges. Backfilled existing location/project personnel, join tokens, project assets and work orders without changing employers/links.
- [x] Shared project vendor pickers and Crew Vendors count/manage section; join, location/project personnel assignment/quick-add/conversion, rental assets, and project financial choices scoped with add affordances. Global vendor administration unchanged; cross-project bills use shared eligible memberships.
- [x] Signed owner browser: Florida eight historical vendors (DOM SOLUTIONS plus seven already-used individual vendors), searched/added Abel Alejandro Duran, immediate picker/readback, removed via UI then cleaned temporary membership/audits. Empty Ocala picker showed only the empty state; location quick-add matched all eight original vendors; runtime errors none. Thirteen focused rule/employer tests passed and preview checks clean.

# Bunk trailer correction

# Asset dates and grid completion pass
- [x] Fixed legacy ended-date fallback preservation; four real admin UI saves on the 5049 Ram passed (open/ended start-only/end-only), untouched timestamps exact, reason/audit confirmed, original dates/status/custody restored.
- [x] 1440px roster/personnel/assets/attendance/Event location and roster grids verified without trailing gutter; initial identity 220px, truncated names/value tooltips, Name resized to 180px and persisted after reload. 22 focused tests and requested TypeScript check passed; preview OK, no runtime errors, no fixtures created.

# Asset date blocker and grid widths
- [x] Reproduced admin 5049 failure: blanket project-placement overlap check rejected existing overlapping truck history, not RLS/version/date-order. Audited billing corrections now tolerate that history, retain role/version/date-order and event-conflict protections, and isolate custody bypass to the correction function.
- [x] Shared gridSizing defaults cap initial identity widths at 220, compact chips and 100px action columns (asset date action is an icon); last unsized data column absorbs spare width, resize preferences win, truncated cells have value tooltips. Handwritten project roster shares sizing and persisted resize.
- [x] Owner/admin UI saved both dates on open truck (Nov4–11, 8d) and ended truck (Nov2–6, 5d), read back, restored exact original timestamps/status; custody unchanged and audits retained. 1440px location/project rosters, attendance, assets, Personnel and Event grids have no trailing gutter; Name 180/190px reload persistence verified. 18 rule tests pass, preview OK, no runtime errors or verification records created.

# Desktop viewport lists
- [x] Compact, remembered project Details on Locations List; slim needs/filters/tabs, measured viewport-owned grid scrolling and pinned footer.
- [x] Shared desktop viewport grids applied to Projects (existing grouped sections retained), Personnel, Applicant Pool and Event Manager; composed Event grids share remaining height. Cards/roster/mobile retain existing layout.
- [x] Owner signed-in 1440×900 checks passed on Locations collapsed/expanded/reloaded, Projects, populated Personnel/Applicant Pool, Event Locations/Roster/Fuel/SOV/Meals/Laundry. Page scroll stayed zero, all footers visible, populated grids scrolled internally with sticky headers; phone/cards checked. No production records created or edited, no runtime errors; preview checks passed.

# Task-order editing and numbering
- [x] Added manager Edit menus, server edit attribution/time/change note, separate customer_ref, location-serialized internal numbering with explicit override and shared history/prints/XLSX. Project header/lines/sync edits use an expected-version transactional function; Event edits retain single-row validated JSON saves. Legacy numeric orders count toward the next number without rewriting them.
- [x] Corrected only owner's 5049 order 4 to TO-4, blank customer ref because 4 is sequential. Signed-in owner verified new TO-5, TO-4 Operator deduction 4→3 produced 4 authorized in header/chips/requirements/history, customer 0042-A shown separately in table and downloaded PDF; original deduction 4/customer blank restored, audit retained. Event isolated create 300→edit 600/customer/audit readback passed and location/orders removed (zero remaining). Eighteen rule tests and preview checks passed; no messages/schedule changes.

# Task-order creation
- [x] Added effective-date current levels and capped zero-default deductions to project/Event forms; grouped order info, lines, options and sticky actions. Event fractional quantities preserved.
- [x] Added optional audited demobe time creation and later row action, preserving person billing flags, TO travel choice, manual-stay locks and unique order/person protection; source flags appear in attendance, project weekly timesheet and time-entry lists.
- [x] Owner browser verified 5049 Operator 7 / Supervisor 3 / Truck 3, automatic saved-demob prompt, two selected temporary people with 2h each and demobe flags in daily/Chicago-segmented weekly sheets, billable true/false, and later-menu duplicate protection. All test people/stays/entries/order/audits removed; pre-test requirement counts restored and zero fixtures confirmed. Phone has no horizontal overflow; existing Event Pax 500 form checked without writes. 42 focused tests passed.

# Public link previews
- [ ] Paused at owner's request; plan awaits hosting decision. Do not implement while pending.
- [ ] Serve crawler-readable per-link metadata and branded job cards; generic punch/sign previews, visibility-safe job fields.
- [ ] Centralize public copy/text/QR URLs and verify crawler tags plus human redirects.
- [ ] Same-domain share routing prerequisite: current SPA hosting cannot proxy paths to functions; choose configurable domain proxy or approved server-rendering upgrade before changing live link generators.

# Email health check
- [x] Sender follow-up: all unverified/sandbox senders replaced with full Fairfield Response Group admin/ops or careers/hiring senders. Ignored rejection responses now log HTTP/body to console and existing CO/watchdog/applicant logs where applicable; lodging SDK failures also recorded. Seven functions deployed, seven focused tests and TypeScript passed, preview build OK. No emails, workflow-state changes or schedule changes; link previews remain paused.
- [x] RESEND_API_KEY set; existing app uses direct Resend API/SDK. Resend lists fairfieldrg.com verified with verified SPF/DKIM; Lovable Emails setup is separate and not configured.
- [x] Exactly one owner-only test from careers@fairfieldrg.com to jgarcia@fairfieldgp.com, subject “Command X email test”: HTTP 200, id 01a1cc22-aebc-7ed2-9354-be28f20935be, subsequent provider last_event delivered. No app rows or code changed. Applicant messages: 176 SMS sent, 4 failed, zero email rows; invitation UI defaults SMS. Older change-order senders use unverified commndx.lovable.app; onboarding confirmation/watchdog use restricted resend.dev sandbox. DMARC external lookup unavailable; no DNS changes.

# Scheduled punch counting
- [x] Nov 11 completion pass: TypeScript and 40 focused tests clean; live columns/backfill have zero gaps, self/kiosk/badge wrappers share core. Rolled-back core tests passed early/late clamps, notification, approval/denial rounding, manual overrides and overnight ledger. Real owner/admin 5049 browser verified attendance/weekly tap titles, saved/read back temporary 0700–2017 manual override, and live public/kiosk night-shift notes. Verification worker, stays, ledger, links, notifications and audits removed; owner data and job settings untouched. Physical badge/scanner not exercised.
- [x] Preserve immutable actual taps and frozen schedules; universal core clamps with audited, lock-guarded early/extension approval recounts; historical counted values unchanged and manual overrides excluded.
- [x] Public/kiosk schedule notes and reminder copy; attendance expandable tap records, trail/weekly tooltips; evidence saving uses actual taps.
- [x] Rolled-back SQL checks: early 0712→0730, late 1942→1800, approved→1930/12h, denied→1800, beyond-window reason/approval, free-form manual edits and overnight checkout. Signed-in owner/admin attendance and authenticated approval readback, public schedule note verified; 24 tests and TypeScript clean. All browser fixtures/notifications/audits removed; no hygiene/schedule changes. Physical kiosk/badge interactions not separately exercised.
 
# Performance completion
- [x] Lazy pages with eager shell; signed-in before/after measurements (median reload 6.09→3.89s; cold 9.06→9.41s, navigation not improved).
- [x] Allow-listed older-photo compression and thumbnail generation; weekly authenticated Sunday 09:00 UTC schedule, bounded one-image worker. Sample 9,076,847→203,451 bytes +8,451 thumbnail: 8,864,945 bytes net saved.
- [x] Export-first confirmed archived-applicant purge with linked/evidence protection and audit; zero-row XLSX browser download checked, no owner rows purged.
- [x] Browser navigation/export/compression verified; three policy tests passed, no hygiene run or deactivation change.
- [x] Completion pass: TypeScript clean, function redeployed, weekly schedule confirmed; signed-in nav Personnel 12.9–14.9s cold, project list 1.1–1.4s, project detail 6.5–7.7s, Settings 1.1s; sidebar visible throughout; two button runs each saved 8,864,945 bytes.
- [ ] Non-empty purge and populated-grid thumbnails unverified (zero archived applicants; optimized photos not in visible rows).

- [x] Unique optional asset numbers and editable year/letter suggestion, bunk-trailer type, configurable generated placement rooms, grouped phone/desktop board and per-trailer occupancy. Catalog/placement labels carry numbers; immutable placement history and locked occupied-departure checks retain lodging continuity. Existing room count was zero; unlinked legacy rows remain supported without invented asset identities.
- [x] Signed-in owner/admin browser created 26B01 with ten rooms, assigned trailer, checked person into room 03, read dashboard 1/10 and Lodging PPPD 1; occupied departure refused, checkout/move generated destination rooms, edit expanded rooms to twelve, 390px actions visible. 27 focused tests pass, latest preview build OK, no runtime errors; all test locations/assets/rooms and children deleted, zero counts confirmed. Separate manager login not exercised.

# Event Manager SOV
- [x] Customer header details, shared-catalog independent event placement/custody history, cross-project overlap guards, transactional event moves, local military fuel tracking and measured/manual SOV lines with optional protected internal rates.
- [x] Owner/admin browser saved customer details, assigned a throwaway genset/responsible person, logged 12.5 gallons, bunked/scanned/laundry checked-in a worker; SOV read back 1 lodging/breakfast/bag/equipment day, 12.5 fuel, 2.5 manual. Both nine-sheet workbooks downloaded and financial separation verified; company filter, move/unassign history and 390px fuel form verified. 22 rule tests pass, preview build OK, no runtime errors; verification location/assets/children deleted. Separate manager/field sessions not exercised; manager-only RLS inspected.

# Event Manager refinements
- [x] Locations wording, dated manager-entered task orders/addendums, server-audited validated lines and same-location company scope; shared authorization dashboard/export math without approval workflow.
- [x] Owner/admin browser verified initial 300 + 300 = 600 authorized / 1 actual, prior date 300, company 5 / 1, future demobilization floor and newest-first history. CSV/XLSX values, 390px form, invalid-line denial, anonymous privacy and creator attribution verified; 14 tests pass, latest preview build OK, no runtime errors. All throwaway locations/children deleted. Separate manager login not exercised.

# Event Manager
- [x] Independent seven-table camp schema, manager-only RLS/navigation, server creator attribution, same-camp foreign keys; free-standing/linked companies, quick-add/paste personnel and QR badges.
- [x] Single-capacity bunk board/history, server duplicate-safe meals, phone search/badge scanning, laundry aging/returns and shared camp-local company/day counts with CSV/XLSX range exports.
- [x] Real owner/admin browser created two companies/three people: 3 bunks, 3 breakfasts, 1 badge lunch, duplicate blocked, laundry in/out and matching company dashboard/download contents. 390px live meal/laundry writes and bunk/person checkout verified; date navigation, populated anonymous denial and creator-spoof protection passed. Nine focused tests, preview build OK, no browser errors. All verification camps and seven-table children removed and zero counts confirmed. Separate manager/field login and physical camera decoding not exercised; manager/field policies inspected, QR identifier path verified.

# Asset enhancements
- [x] Additive owned-default migration, rental vendor/cost/period/notes, role-aware authenticated asset projections and manager/admin base-table financial privacy; separate custody history and lifecycle release triggers preserve placement billing.
- [x] Searchable location responsibility, ownership quick-create/full-cost edit, staffing/location/personnel care displays and dollar-free ownership exports; customer charges labeled Bill rate, purchase/rental amounts Our cost.
- [x] Real admin browser Ram→Connor readback in staffing/location/personnel; rented ABC Supply asset 125/day cost + 200/day bill persisted. Real user RPC checks omit money and base reads return zero rows; that user cannot access 5049 (existing project permissions), so populated 390px field presentation checked with role-response interception. Temporary person lifecycle checks passed (unassign/demob clear care, two closed custody periods, billing unchanged). Rental/person test rows deleted and zero remaining confirmed; Ram restored to original no-person state, original start/150 bill rate unchanged, custody evidence retained. 12 focused tests and preview build OK; separate manager account unavailable, owner/admin verified.

# Kiosk follow-up and add person to day
- [x] Jaime's assignment restarted late Nov 6 and another site's open stay blocked adding hours; project-wide add-person picker and explicit audited other-open confirmation save without changing the other stay. Real Jaime Nov 6 0730–1930 (12h) retained, attendance/ledger/dialog/PDF verified.
- [x] Private post-punch person/location proof exposes unsigned/requested days, earlier forgotten checkouts and missing late reasons; kiosk pad signs/fulfills requests, worker checkout corrections require confirmation and supervisor review; locks, skip and empty dismissal retained.
- [x] Live 390px kiosk search/punch→signature request fulfillment/private ink→late reason→return verified, separate earlier checkout confirmed/read back with review flag. 22 rule tests and preview checks pass; temporary person, assignments, stays, requests, tokens, ledger and media removed. No messages or schedule changes. Physical badge scanner/roster mode not separately exercised; shared post-punch path wired to all modes.

# Polish and fix batch
- [x] All drawing pads share DPR/ResizeObserver calibration and normalized strokes; landscape expands and retains held-stroke ink. Playwright touch pixel checks pass at 390×844 and 844×390 after scroll, ancestor scale/zoom, rotation, Clear and intercepted PNG save; both wrappers verified, 7 regression tests and preview build pass. No live writes/test rows; physical iPhone Safari and live-token submissions not exercised.
- [x] Completion pass: owner/admin browser on 5049 verified Anderson's actual Nov 4 worked stay (Nov 3 has assignment but no stay), tagged/editable; exact eligible totals Nov 3=5, Nov 4=20, local today Nov 6=21, Nov 7=10. Both badges show identical Nov 4 names, phone status and individual/bulk actions; intercepted request targets Anderson/date without SMS. Existing Nov 6 requests prevent duplicates; 390px list inspected. Edit/Set inputs normalize 0730/07:30/730 and reject 2460. TypeScript, 20 tests and build OK; zero runtime errors, data writes or test rows.
- [ ] Completion pass manager-specific session: no manager accounts exist (only admin/user); verified real owner/admin instead, without changing roles or account data.
- [x] Demobilized dated/work eligibility shared by attendance/manual entry; missing badges open names, phone/request state and individual/bulk actions. 11 tests pass. On 5049, isolated removed worker edit and second stay saved/read back; individual request targeting intercepted (no SMS), both badges and phone dialog verified. All temporary rows/audits removed.
- [x] Shared four-digit time/date-time fields with normalization and inline errors; location-zone SMS/punch/kiosk handling. 17 tests and signed-in desktop/390px manual dialog verified; live roster-alerts dry-run returned 0725–0730 Eastern with zero sends. No test rows created.
- [x] Transparent signature stamping/capture; ordered/clamped legacy row bands; browser generated and visually inspected the live Patriot template plus 43-row/two-page overflow and FRG download. Existing unlinked template stays unlinked; isolated copy used for paired-download checks.
- [x] Location/person context now retains location; location-local date and explicit checkout date, overnight prefill; guarded manager bulk loop with partial-save reporting and seeded roster. Signed-in header, attendance clocks, bulk three-person save and grid long-press read back in Trail/Timesheet.
- [x] Optional location/project ends persist/reload; checkout defaults and deployed roster-alerts use them, dedupe/cron unchanged; 24h text inputs plus remaining task-order/join/version displays.
- [x] Admin module toggles persist in existing integration_settings JSON, no localStorage/schema changes; default hidden Estimates/Takeoff/estimating/roof measurements, Change Orders, T&M, Work Orders/completion reviews/contractor submissions, Job Orders. Sidebar/menus/FAB and financial project sections hide them; accounting data/calculations retained. Operations then Workforce then Recruiting.
- [x] Location header actions aligned, project breadcrumb/native customer link, Deployment summary→alerts→grids→sheets/visits→crews/mileage/roster; dark/light laptop/phone captures inspected. 87 focused tests, bunx tsgo --noEmit and preview build passed.
- [ ] Live ledger only allows one personnel/project/date time entry, so additional separate same-day backfill stays fail server uniqueness. Client now blocks clearly before creating empty shells and directs to existing edits; requires live owner schema/trigger change for multiple same-day stays. No migrations applied. Actual Safari/separate manager session unverified.

# Project-configurable shift rules
- [x] Regenerated types; Deployment Project settings separates Billing/Shift rules with all six typed/validated values saved through useUpdateProject, including listed rounding choices.
- [x] Deployed roster-alerts reading project reminder lead; preshift/no-show/checkout/checkout-ext/supervisor copy and reservation dedupe preserved. Shared punch/kiosk/Field Mode late screen displays returned grace. No schema or scheduling changes.
- [x] 21 tests and bunx tsgo --noEmit passed, latest preview build OK. Signed-in browser saved/reloaded all six non-default values in an isolated project with inactive location, then archived/soft-deleted the project; phone popover inspected. Live roster-alerts dry-run succeeded with zero sends; returned 20-minute grace UI verified using intercepted response. No production timing changed; no SMS sent.

# Late clock-in and project cleanup
- [x] Regenerated live types; updated all punch RPC callers, kiosk/Field Mode reason propagation, public durable retries, shared amber late-reason screens and captions. No migrations or schedule changes.
- [x] Minimal batched staff late metadata, red location/day grid/Trail/Timesheet markers and reason tooltips; token-validated dollar-free customer attendance enrichment; five-minute reminders and bilingual already-registered screen.
- [x] Browser audit: deployment Time hides duplicated canonical ledger (old links redirect Deployment); empty deployment Contract/Recruiting/Progress summaries and data-less Docs progress hide. Recruiting hides only when no task-order setup exists, preserving setup workflows; Crew Visits already suppressed, so unchanged. Milestone add and financial access preserved.
- [x] 44 tests and bunx tsgo --noEmit passed; preview build OK. Browser verified public/kiosk reason resend/captions, original-time retention, join bilingual response, customer reason tooltip/mobile, staff red Timesheet/Trail using intercepted late metadata on populated real data, and signed-in cleanup. Live customer token readback: 33 locations/10 people/no financial keys; temporary token revoked. Real late punch writes, kiosk camera/iPhone Safari and separate field session not exercised; no SMS sent or cron enabled.

# Existing stay corrections
- [x] Shared manager/admin Edit times dialog from project/location Timesheet cells and Trail In/Out, including running stays, source chips, location-local dates/times and staged per-stay deletion.
- [x] Per-person writes preserve signatures/source; original/proposed operational and payroll dates guard closed weeks and locked entries, sheet reopening reserves versions, attendance recomputes and audits drive pencil markers. Deleting a stay preserves private storage/audit evidence and zeros its existing financial row; invoiced stays are blocked. Multi-request client guards are not atomic server lock enforcement.
- [x] Eighteen tests, bunx tsgo --noEmit and preview build passed. Live admin browser verified project and location open-stay close → 9h, Trail in correction → 8h, sheet cancel unchanged, reasoned version reopening → 7h, locked-time-entry rejection, pencil marker and deletion → zero attendance/canonical hours with financial row retained; 390px dialog inspected, no runtime errors. Test people/locations inactive, financial history retained at zero. Separate manager/field-user accounts, actual Safari and live week_closeouts row creation not exercised; closed-week/date-boundary rules covered by source/test checks. No schema changes/messages.

# Manual time in/out inside locations
- [x] Manager/admin grid time inputs use existing manual-visit saver instead of hours-only writes; blank times retain status/hours, partial/reversed times cannot save, computed hours are read-only and manual cells show pencil markers.
- [x] Location-locked Log time in header, Attendance toolbar, Trail and person-day cells; picker uses active location roster independently of lifecycle status, per-cell date/person prefill, location-local time conversion and shared cache refresh.
- [x] Eleven focused tests, bunx tsgo --noEmit and latest preview build passed. Authenticated admin browser saved 8.5 hours from location dialog and 2 hours from press-and-hold grid; trail, attendance and non-billable canonical time_entries readback confirmed. Person/day prefill and pencil markers checked, zero runtime errors. Fixtures inactive/soft-deleted, history retained; no database schema changes or messages. Separate manager/field-user sessions and actual Safari not tested.

# White-labeled agency portal
- [x] Manager logo upload/preview/remove in vendor detail and both editors; token create/copy/revoke/QR on detail, desktop rows and mobile cards. Unique public logo objects and metadata-only removal avoid shared-file deletion; live manager RLS preserved.
- [x] Token-only light agency portal: date attendance/stats, Mon–Sun weekly hours and XLSX, status-grouped roster including unassigned; agency-first logo/wordmark and customer attribution. Worker punch branding uses info RPC with logo fallback; optional join branding skipped because live join info omits agency fields.
- [x] Regenerated live types; 8 privacy/week/export/120-day/role tests and bunx tsgo --noEmit passed; latest preview build OK. Live admin upload/readback/remove, token create/copy/QR/revoke, anonymous vendor isolation, populated 11.64-hour attendance/weekly XLSX and workbook contents verified; 390px views inspected, zero runtime errors. Punch branding checked with intercepted info only, no punches. Temporary fixtures soft-deleted and links revoked; no migrations/messages/cron changes. Separate manager login and actual Safari not exercised.

# Task-order refinements
- [x] Shared direct requirements add/change/remove and location-editor saves record accepted internal ADJ deltas without sync; explicit legacy baseline capture maintains authorization consistency. Web Locks and expected-state guards reduce concurrent edits; rejected evidence survives incomplete saves. No atomic multi-request guarantee without a live transactional RPC.
- [x] Optional effective time, Yes/No travel-time and structured demobilization details in staff and token-only customer forms/history; accepted demob Deployment alerts. New token-validated service wraps existing customer RPCs, which omit the live extra columns; no anonymous table grants.
- [x] Regenerated types; 34 focused tests, bunx tsgo --noEmit and latest preview build passed. Authenticated admin browser verified direct 0→1→3 and decreases, internal demob save/sync, public pending submission→acceptance→customer readback and Deployment extras, plus 390px staff/customer forms. Test staffing/authorization restored to zero and customer links revoked; historical evidence retained. No migrations/messages/cron changes. Separate manager login, real Safari and failure-injection/concurrent cross-user writes not tested.

# Navigation and location pages
- [x] Full-width deep-linked location page reuses staffing/requirements/join requests, scoped attendance/trail, visits/status/sheets/countersign, embedded task-order ledger/as-of, lodging, assets and scoped documents/signatures; existing edit/kiosk/QR/join/daily actions remain permission-gated. Scoped sheet cache keys prevent project/location collisions.
- [x] Real location titles/grid names, project card titles and personnel staffing/roster/trail/timesheet/mobile names; native anchor right-click retained. Card/grid/person context actions reuse edit/assign/text/kiosk/daily/taskorder and log/expense/role/unassign handlers. Project cards retain archive and gain Status submenu. Actions absent from a surface remain omitted rather than invented.
- [x] Project tab, Cards/Grid, Deployment sub/week, Timesheet shift/location/agency/search and Trail filters persist in URL; choices push and typing replaces. Verified Back returns to Cards/Grid and restores nested grid scroll 190→190. Local storage remains the view default.
- [x] bunx tsgo --noEmit, 41 focused tests and latest preview build passed. Authenticated admin browser verified plain/Ctrl/middle click, native anchor context event, card/grid/person menus, log-time opening, direct taskorders, scoped attendance, location document upload opening, repeated edit opening, deployment week/filter history, project Status submenu and 390px layout; no runtime errors. No database changes, messages, fixtures or cron changes. Actual Safari/Cmd on macOS and write submissions were not exercised; no new kiosk tokens were minted during checks.

# Customer portal
- [x] Regenerated types; isolated light-theme token-only attendance/history, grouped counts/24h times, submitted TO form/history and 60s messages with remembered name. Recursive allow-list parsers strip unexpected financial metadata; anonymous browser made only the five customer RPC requests and no table reads.
- [x] Manager header-menu portal create/list/revoke/copy/QR with 120d default, location submitted-order accept/reject guards and requirement sync-only retries, customer-scoped Docs/Activity threads, FRG replies using profile name and read_at updates only for viewed customer messages.
- [x] Deployment submitted/unread links verified; live anonymous submission remains unauthorized until staff accepts, sync headcount 5 and customer status/authorization readback, rejection leaves 5, customer message→FRG reply→public readback, read marker, name persistence/history arrow/cross-location denial and revocation→office state passed. 390px list/form and desktop inspected; fixtures archived/inactive and portal revoked, no migrations/SMS/cron changes. Separate manager/user login, Safari, full 60-minute rate-limit and actual on-site/done stay examples not exercised.
- [x] 34 focused tests and bunx tsgo --noEmit passed; preview healthy. Backend overview omits location timezone and queries currently active assignments for historical dates; portal explicitly shows Central Time fallback rather than inventing timezone/history data. Existing unrestricted authorization RPC risk below is unchanged under no-migrations restriction.

# Location customer task orders
- [x] Regenerated live types; manager card/grid creation/history with customer reference, signed position/asset lines, effective dates, notes, private document picker/upload and creator; historical RPC totals and explicit requirement sync with sync-only retry. Live initial +5 Operator/+2 Pump, decrease -2, increase +2, demobilization -5 and net-zero requirement readback verified.
- [x] Staff authorized/actual indicators, location-linked Deployment strip and deterministic once-per-location/kind/local-day in-app alert_log reservations deployed in roster-alerts; no authorization SMS. Live unassign → replacement preselected Operator → assign/readback verified; unassign preserves rows and reassign restores live unique pair. Daily job dry-run passed with one authorization banner and zero sends; cron remains paused.
- [x] Historical daily PDF header Authorized: 5 verified in downloaded PDF; locked evidence unchanged. 390px list/editor and desktop inspected, 32 focused tests and bunx tsgo --noEmit passed, preview build OK. Fixtures archived/location inactive/person inactive/assignment closed; historical TOs/doc retained. Actual asset assignment count changes, separate manager/user login and Safari not exercised.
- [ ] Existing live authorization RPC security: both SECURITY DEFINER functions allow anonymous EXECUTE and lack in-code caller checks; requirement sync also lacks manager authorization. Needs live-server owner hardening (staff-only read, manager-only mutation) because migrations/schema changes are explicitly prohibited in this task. No grant/function changes made.

# Join approval correction
- [x] Pending-only bilingual confirmation; public result parser discards unexpected punch/identity fields and requester never sees a punch link.
- [x] Shared project-batched staff approval lists in Deployment and location/grid staffing headers, matched directory names, live approve/deny RPCs, roster invalidation and server-derived SMS action. Existing message IDs reserve one send per request; failed-text retries never reapprove and uncertain delivery is not automatically replayed.
- [x] 19 tests and bunx tsgo --noEmit passed. Live anonymous pending → authenticated matched-placeholder approve → phone filled/no duplicate → staffing readback → deny verified; deployed SMS dry-run validated committed token/assignment and invalid auth rejected. 390px confirmation inspected, test fixtures archived/inactive, tokens expired/revoked; no real SMS, migrations or cron changes. Separate user login and actual provider delivery not exercised.

# Project join links
- [x] Regenerated live types; bilingual anonymous registration, inline validation, office invalid state and personal punch-link success implemented. Actual live join_project returns pending approval, which is displayed truthfully.
- [x] Manager project menu/location card/mobile+desktop grid actions, scope/employer/NB/role/30-day expiry, copy/QR/SMS shortcut and revocation; project roster/staffing invalidates on focus.
- [x] 17 rule tests and bunx tsgo --noEmit passed; live authenticated link create/readback → anonymous register/repeat → revoke verified, 390px screens inspected. Test requests denied via live RPC and tokens revoked; no personnel or SMS created. Personal punch success verified with intercepted response only.
- [x] Direct-join discrepancy superseded by user's staff-approval correction; keep live pending-request behavior and build authenticated approval below.

# Daily timesheets and non-billable personnel
- [x] Built-in location/day customer PDF, linked-template precedence and private approval/lock flow; live populated location PDF downloaded and isolated template-free approval/hash/storage readback verified. Employee signature/footer rendering inspected with synthetic evidence.
- [x] Non-billable editor/labels and money exclusions while retaining attendance and agency hours; distinct from non-billable rate brackets.
- [x] Manager quick-add/assignment with optional text offer and no-phone guidance; live no-phone/non-billable and phone-supplied offer tested without sending. 390px form inspected; test project archived and personnel inactive, historical approval retained.
- [x] 31 focused tests, authenticated admin browser verification, requested TypeScript check and healthy preview; no migrations or cron changes. Separate manager login and actual Safari not exercised.
- [x] Corrected customer employer labels, exclusive editor/inline choices and FRG/agency/customer quick-add; agency filters/reports remain vendor-only. Regenerated live types, deployed minimal employer metadata, 20 tests and bunx tsgo --noEmit passed. Authenticated live customer quick-add/assignment → editor save/reload and 390px form verified; test personnel deactivated/assignment closed, Patriot records unchanged. No migrations or cron changes.

# Kiosk privacy, badges and agency sign-up
- [x] Search-default, explicit roster/selfie and badge modes with URL mode, bounded live search, selected short-lived profile photos, private token-scoped media, server-enforced selfie prerequisite and shift/geofence safeguards. Private project-documents stores evidence because field-captures is public.
- [x] Manager badge issue/replacement/revoke, individual and selected/all roster PDFs and Field Mode scanner through authenticated signature-aware punch flow. Live individual issue/PDF (3.5×2.25 in), kiosk badge and Field Mode same-day copy-forward verified. Bulk PDF and physical-camera QR capture not exercised.
- [x] Vendor detail hiring links, server-owned agency submit/QuickApply, cached applicant chips and conversion carry-forward without overwriting agency with personal QB vendor. Existing applicant attribution retained; contact-only existing applicants are not retagged. No general application page exists. Live new agency submission/readback and carry-forward fixture verified; full public form→approval UI and QuickApply invite path not exercised.
- [x] Live search→selfie/signature→punch→private evidence readback and induced media failure→retry with one punch/two media attempts passed. Phone roster/search and desktop success inspected; TypeScript and 34 focused tests passed. No migrations, cron changes, SMS or onboarding messages. Test records archived, test kiosks expired/badges revoked, historical evidence retained. Actual iPhone Safari and physical cameras remain unverified.

# Shift discipline
- [x] Update public, kiosk and Field Mode early-arrival reason flows; durable intents retain server effective timestamps. Public extension requests show current token-scoped status and fifteen-minute choices capped at six hours.
- [x] Add manager-only review function, banners in Deployment/Visits and early badges; preserve reasons with approval markers. Extensions support approve/deny; early arrivals support approve only because the live schema has no independent denial marker. Preshift day/night and extension-aware nags deployed; cron untouched.
- [x] Live isolated public signature/early request/extension → staff approve/deny → readback, kiosk signed early punch, Field Mode server gate/retry, and five-minute auto-accept passed. Phone screens checked; 44 tests and bunx tsgo --noEmit passed. No SMS or migrations; fixtures cleaned/archived. Actual iPhone Safari, separate manager login, and full Field Mode UI early flow unverified.

# Applicant locations

# Phase 3 sign-in sheets
- [x] Manager reconciliation, reasoned acknowledgments/manual edits, blocked week close and all-source locks; live isolated project verified and archived, time entries retained. Atomic cross-write closure is unavailable in the live schema.
- [x] Deduplicated roster SMS function, supervisor no-show banner and late-sync trail chips; opt-outs preserved, service dry-run and anonymous rejection verified. No real messages sent.
- [x] Yesterday's locked private PDF email function, optional Drive implementation and validated POC email; service dry-run verified. Actual delivery not exercised because no eligible locked sheets; Drive needs GOOGLE_SERVICE_ACCOUNT_JSON and a writable service-account destination.
- [ ] Activate ten-minute roster and 07:00 Chicago delivery schedules: jobs registered but paused because existing cron credentials are anonymous and the secure sandbox connection cannot write cron. Requires private scheduler credential provisioning outside available no-migration access.
- [x] Live browser blocked-close → edit → acknowledge → close/readback, phone-width display, 30 tests and bunx tsgo --noEmit passed; no schema migrations. Separate manager/iPhone Safari unverified. Existing checkout blocker remains below.

# Phase 2 customer sign-in sheets
- [x] Customer countersign with nonblocking recorded GPS, immutable private PDF/hash, historical downloads and reason-required reopening across attendance/time mutations; live version 1 → reopen → version 2 and locked attendance edit verified. Dedicated approval page avoids covering arbitrary template rows.
- [x] Expiring kiosk links, private public signing, same-local-day roster status, 60s refresh/3s return, check-out confirmation, GPS override and letter QR posters. Live sign-in/private signature, no-GPS/reason override, token/roster/auth/stale-state boundaries verified. Checkout remains blocked by existing live function below.
- [x] Seven-day location status board with clickable sheets and reusable-template action/picker; live shared-file row/field copy verified. No migrations.
- [x] Live admin browser verification, 390px customer approval/tablet kiosk, PDF text/render inspection, 20 focused tests and requested TypeScript check; temporary fixtures removed. Actual iPhone Safari/separate manager unverified. UI guards protect manual edits; database-wide lock enforcement is not present in the live schema and was not added under the no-migrations constraint.

# Deployment data-flow fixes
- [x] Same-local-day Field Mode visits, flagged stale closure and review clearing; live stale-shell closure verified at location end-of-day.
- [x] Required private check-in signatures, same-day copy-forward and durable public signature retries; live public and two-person Field Mode signatures verified. New signatures use private project-documents rather than public field-captures.
- [x] Canonical time-entry hours/costs and shared assignment/status counts; list/header previously collided under one cache key with different result shapes. Time Tracking KPIs now use selected date window.
- [x] Crew prompt and editable route-mileage estimate; live crew creation and estimate dialog verified; haversine/factor/order rules tested.
- [x] Personnel stats resolve using parallel exact counts rather than sequential full-record loads; compact time KPIs, 24 tests and requested TypeScript passed. No migrations/layout changes; temporary fixtures removed; actual iPhone Safari and separate manager account unverified.
- [ ] Live checkout → generated time-entry verification blocked by existing server sync_visit_time_entry: INSERT omits required time_entries.user_id (NOT NULL, no default), so checkout rolls back. Requires owner/live-server correction; no migration or workaround applied.

# Phase 1 location customer sign-in sheets
- [x] Live types; location coordinates, timezone and geocoding with manager-only authorization; no migrations. Numeric-coordinate fallback used instead of a map preview; live address lookup and coordinate save/readback verified.
- [x] Binding/scope/resizable row-band editor, template upload/location links and reusable template copy. Live upload, tablet resize/save and shared-file copy verified.
- [x] New punch RPC arguments, geofence rejection/override UX and durable offline retries. Phone UI tested with intercepted responses for out-of-range/no-GPS/already-signed/local times/offline original-time replay; live punch writes and actual iPhone Safari not exercised.
- [x] Location/day PDF and ZIP generation with local times, overflow and staff-only off-site badges; existing blank template converted without altering signatures. Populated real-stay PDF and day ZIP downloaded and PDF text/placement inspected; sheet entrypoints available in Docs and Deployment.
- [x] Eighteen focused rule tests and requested `bunx tsgo --noEmit` passed; preview build OK; temporary documents/shared file/location removed. Signed-in admin tested; no separate manager account available. Legacy Mapbox token endpoint now refuses secret tokens; credential rotation remains an owner action if it previously exposed a secret token.

# Signature field placement and stamping
- [x] Regenerate live types; add manager PDF field placement and saved normalized fields without migrations.
- [x] Stamp original pages per signer, retain certificates, add multi-signer ZIP and token-page placement note. Generate on download only; optional stamped thumbnails skipped.
- [x] Twelve tests and `bunx tsgo --noEmit` passed. Signed-in admin live field save/reload, simulated signed recipients, individual PDF/2-file ZIP, downloaded PDF render and certificate verified; top-origin alignment confirmed. 390px drag/delete/save and anonymous valid-token note passed; fixtures removed, no SMS or migrations. Separate manager login and actual iPhone Safari not exercised.

# Document upload regression
- [x] Replace automatic upload with explicit file selection and submission; isolate busy state and make phone dialog scrollable.
- [x] Verify live PDF/image storage, metadata inserts and list refresh, private file readback, denied anonymous reads, failure/reopen behavior, 390px/short-height scrolling, six rule tests and `bunx tsgo --noEmit`; fixtures removed. Admin session verified; no manager account exists, so manager end-to-end and actual iPhone Safari remain unverified. Minimal document policy hardening applied for discovered anonymous access; upload INSERT policy unchanged.

- [x] Add shared formatting and missing-ZIP batch lookup.
- [x] Update staff applicant lists and information views; leave public forms and database unchanged.
- [x] Verify fallback behavior and compilation; report affected views and files.

# Location shifts, midnight hours, and lodging
- [x] Regenerate live types and add location shift overrides with project inheritance.
- [x] Split timesheet/export and supervisor/manual attendance hours at Chicago midnight; test rules.
- [x] Default location lodging to active location personnel, preserving project-only behavior.
- [x] Verify authenticated location dialogs/timesheet/XLSX and requested TypeScript check; no migrations. Live attendance writes not exercised.

# Offline punching and geo tags
- [x] Regenerate live types and update punch calls with original timestamp.
- [x] Add route-scoped offline shell, durable punch queue, retry guards, and bilingual saved state.
- [x] Add Field Mode offline warnings and Visits/PDF/confirmation GPS tags.
- [x] Test queue/reconnect/reload using intercepted RPCs, generated worker offline reload, authenticated GPS links/PDF display, and TypeScript; no migrations. Real punch writes and published deployment not exercised.
# Document signatures
- [x] Regenerate live types; deploy private token signing and authenticated text requests, no migrations.
- [x] Add mobile signing page, shared Field Mode pad, document upload/status/recipient/certificate UI and location links.
- [x] Verify a live test PDF upload → anonymous signature → reload → staff tracking → signed certificate download; test idempotency, signed-remind skip, invalid auth/token and rules; clean up fixture; TypeScript and preview passed. No real SMS sent. Signature evidence uses private project-documents rather than the existing publicly readable field-captures bucket.

# Rate privacy and agency hours
- [x] Audit/gate money in field-facing project views, roster, deployment receipts/mileage, asset creation, header contract value and financial project PDF export; admin Financials unchanged.
- [x] Add clearable agency editor/tags and project Agency filters with authenticated project-scoped batched minimal-projection lookup; no migrations.
- [x] Verify populated Edilberto Quiros agency XLSX from selected week with exactly Timesheet/Detail and no money columns; workbook scope/privacy/open-punch tests and TypeScript passed. Authenticated mobile flows passed; plain-user presentation gates checked with intercepted role response, not a separate real plain-user session; agency write not exercised.

# Location attendance + staffing refinements
- [x] 24h section, bulk audited time edits, late approval reasons (row tooltip + internal Detail export)
- [x] Demobilized excluded from counts/collapsed group; dated position changes; derived single today badge with off-site missions; no cross-location blending; grouped aligned roster with assets

# Locations command center
- [x] List default (Cards/Roster secondary), needs strip with filtering chips, field requests table + dialog, header KPIs hidden on Locations tab. Browser verified desktop/phone on Florida Floods; test request accepted.

# Role-based Home
- [x] Admin/manager operations across active projects, filters, daily totals and quick-action dialogs; preserved collapsed Sales, construction flags and clock banner.
- [x] Dollar-free My Day at staff/linked-worker Home: authenticated self-only sites, guarded punch links, Chicago weekly hours, POC and pending signature links.
- [x] Nine rule tests; owner/admin 390px and 1440px real-data read/navigation checks, field presentation-only role override checked (no dollars/Sales), no verification rows or texts created.
- [ ] Real Jorge field-session/populated end-to-end check blocked: specific-account session approval unavailable; his existing user account has no linked personnel/site assignment. No account data changed.

# Signature requests
- [x] Signatures centered at 90% of the cell on built-in and template sheets.
- [x] Multi-day requests: one text/link per person covering all unsigned worked dates (30-day lookback), per-date confirm on one pad, per-person date counts, grouped Request all, Resend (same link, new token only if expired, sent N×, 1/min server limit), audited sends. Browser-verified with a temporary worker; cleaned up.

# Task-order history
- [x] Compact TO table with resulting totals, expandable details, selected/full/per-row PDF and XLSX (project locations + Event Manager). Verified on 5049-FCOCO.

# Personnel overhaul
- [x] Employer segmentation tabs (FRG / Agency / Customer / Bench) with counts; customer name + Non-billable chips; FRG→agency→customer grouping in Assign personnel.
- [x] Bench (on_bench/rank/note), bench tab, row + bulk add/remove, star marker.
- [x] Capability tags (personnel_capabilities) with type-ahead editor, directory + assign-dialog tag filters.
- [x] Profile History (assignments + hours + manager note).
- [x] Light table header token app-wide.
- [x] Location roster: search + row select + shared bulk bar (verified 5049-FCOCO). Applicant pool already selectable via shared table.
- [x] Shared bulk/search in assets, attendance and Event Manager; manager bulk Assign to location in Personnel.

# Data-grid and workspace-tabs completion
- [x] Shared column sort/filter/hide, drag/resize, frozen identity/header, footer paging/density/fullscreen, warning indicators and selected/filtered export.
- [x] Connected Personnel/Bench, project/location rosters, Applicant Pool and Applications, project/location assets, attendance, Event Manager, Projects and location command center; context bulk actions plus selected export. Phone personnel rate display now manager/admin gated.
- [x] Owner/admin desktop verified Personnel menus/filter/hide/density/paging/CSV and preserved filter/selection/page size across Personnel–Location–Event Manager tabs and reload; assets selection, attendance Set times 0730 (cancelled), Applicant Pool/Event Manager/Projects rendered. TypeScript and nine tests passed; latest preview build OK, no runtime errors, live writes, messages or test rows. Separate manager/field login not exercised.

# Grid bug batch and location transfer
- [x] Fixed explicit table width so resized columns grow right without distributing spare width; removed repeated Personnel customer labels, asset numbers/bill-rate text and attendance stay-time duplication. Rosters/EventGrid use one rendered cell value.
- [x] Attendance previous/next/Today; reproduced Attendance/Staffing URL-action dialog reopening on filter changes, consumed one-shot actions, same reproduction now stays closed.
- [x] Manager audited/expected-version/overlap-guarded date corrections; ended truck departure Nov 4→5 saved, status retained, billing derives corrected periods. History toggles expose ended placements.
- [x] Manager transactional location transfer reconciles base location+project keys, indirect time/document/clock links, exclusive personnel status history, destination eligibility; evidence paths retained, shared documents and locked/financial time guarded. Browser moved test location and both project lists updated.
- [x] Owner/admin browser checks, 20 rule tests, test records/audits cleaned. Manager-specific session and physical devices not exercised.

# Grid restyle sweep
- [x] Separate desktop flags/notes/ownership/overtime/counts in assets, both applicant grids, live hierarchical Time and location roster. Personnel/Projects each use one search/filter toolbar; mobile cards retained. Owner read-only desktop checks loaded all six pages with zero page errors, expanded 30 Time rows and project bulk selection passed; nine sizing/interaction tests pass and preview build OK. No business records or messages changed.

# Recruiting improvements
- [x] Read all 1,067 applications; filled 86 missing states only (150 remain unknown, no usable address). Broadened shared state derivation and older-answer fallback; paginated applicant reads. All three signed-in views verified newest-first/Latest/relative+exact times/state filters. Disposable UI bulk merge returned success with no PostgreSQL exception; both applications, original answer evidence, certification/message/capability/note/revision/event and audit retained, duplicate archived. Fixtures deleted; 14 focused tests passed and build OK.
- [x] Latest submission ordering/time and hideable US state filters across applicant views; existing structured state retained with display-only answer fallback.
- [x] Manager-only, audited archive merge with duplicate badges and two-applicant bulk action; original applications/files remain intact and unlinked intake events are not reattributed.
- [x] Disposable UI merge confirmed two survivor applications, message/certification transfer, capability-conflict evidence and audit; state filtering/hide-reload and phone cards verified, ten tests passed, no page errors and all fixtures removed.

## Phase 1 — duplicate prevention + verification codes
- [x] Normalization triggers (email/phone) — must not block punch/kiosk/time updates
- [x] find_contact_matches + staff entry points (Add, Quick Add, CSV review, registration approve-link)
- [x] Verification codes (link channel auto-verifies; "I can't get the code" never blocks; service down never blocks)
- [x] Apply form conflict rules (remove unproven overwrite); new applicants no code
- [x] Needs review queue + Possible duplicates on Personnel
- [x] Regression gate: git diff shows no punch/kiosk/check-in/time/sheets/alerts/auto-close changes; punch+kiosk dry-run; legacy onboarding link E2E; apply new applicant + Watchdog events
- [x] Invite registration page (/register/:token) writes personnel directly — contact verification not wired (needs a server-side path)

## Customer Ops (Taylor Olvey, Patriot)
- [x] Customer-scoped role, link table, blocked direct access, dollar-free functions
- [x] Workspace page, signature request dry-run, sheet download
- [x] Verify as disposable Patriot customer user (390 + desktop, dollar grep)
- [x] Invite email: owner clicks Resend in Users (blocked: no admin session for the agent); link + invitation row ready

## Personnel fixes (owner-approved)
- [x] 1. Tokenized personnel search (any order, phone digits, safe chars) + name whitespace trigger + one-time cleanup
- [x] 2. Profile "Resend onboarding"; email-change confirm resend; clear bounce + alerts
- [x] 3. Insert-only duplicate trigger + admin override RPC + UI match/attach in Add/Quick/CSV; AGENTS rule

# Phase 2 — applicant triage (Dec 10)
- [x] ITIN onboarding fix (W-9 ID type), rollback-only test passed.
- [x] Scoring columns, function, triggers and backfill; shortlist UI (score chip, Top 10 per position, filter chips).
- [x] Automatic contact log (database triggers + sender hooks); staff status changes mark contacted.
- [x] Approve → onboarding: already sends the link for newly created workers; no change needed.
- [x] Stale cleanup dialog + cards; daily digest job and Settings toggle.
- [ ] Not verified: browser check of the new screens as a signed-in manager; a real cleanup run or text (none sent on purpose).

# Phase 5 — owner bugs, smoke fixes, apply page
- [x] A Applicant dialog/drawer keyed per person, parents select by id, optimistic single-row contacted, tests + signed-in browser check (no data changed).
- [x] B Location positions save fixed (no undefined id), created location switches to edit mode, in-dialog "Retry positions"; end-to-end check on TEST project, verification rows removed.
- [x] C "Pull positions from location" + no-positions warnings; live posting untouched (owner added its positions himself).
- [x] D Apply page rebuilt, single phone field, sticky Continue, trust footer, share preview, Polish description (review-only), slim start-up. Lighthouse mobile 87–88 performance / 100 accessibility (was 61 / 95).
- [x] E 1 receipt kept on double submit; 2 phone-change guard + Workforce flag; 3 Approved-not-hired + Create worker; 4 Needs-info Remind + digest; 5 onboarding in digest; 6 watchdog auto-resolve daily; 7 confirmed by trigger.
- Not exercised: real Create worker / Remind clicks, a real double submit from a phone, the published build (nothing published).

# Phase 6 — apply flow redesign, biometric consent, branding, assignment confirmations, daily confirmation list
- [x] 1 Database: biometric consent columns + carry to worker, history RPC (proof-only, rate-limited), Ready scoring for new answers, gear columns, shift choice, confirmations table, no-show reason, company contact RPC, retention flag job.
- [x] 2 Templates: three FRG Standard templates updated (new chip questions, prior_frg removed); old answers still display.
- [x] 3 Apply page: entry choice, 3-step new flow, returning flow with history, single-language EN/ES, no openings count, hero background + OG image, header/footer.
- [x] 4 Biometric: separate consent card, privacy notice page, admin delete action, monthly review flag.
- [x] 5 Email optional on the form (placeholder until a real email is given; hire still needs one).
- [x] 6 Assignment confirmation link: checkbox in site text, public /confirm page, staff status + resend.
- [x] 7 Daily confirmation list on the location Crew tab + Staffing card Confirmed column; mapping documented in AGENTS.md.
- [x] 8 Verify: signed-out and signed-in browser checks, Lighthouse, unverified history refused, tests, cleanup of test rows, memory + AGENTS, commit.

# Phase 7 — profile completion + unified Invite candidates
- [x] 1 Shared profile-gaps rule, save path, texted profile link, Terms columns.
- [x] 2 "Finish your profile" card: returning apply flow, worker portal, confirmation page, /profile link (EN + ES).
- [x] 3 Staff: Profile incomplete badge (applicant dialog, Workforce + filter, worker profile), Request profile update with preview.
- [x] 4 Invite candidates screen (filters, hidden list, sort, select top N, masked phones, EN/ES message, results) replacing the three old entry points.
- [x] 5 Verified signed out + signed in, server-side exclusion proof, tests, test rows removed.
- Not exercised: a delivered text (only a fictional number was used), the worker portal card in a browser (no worker sign-in available), "Ask for text consent" and "Request profile update" real sends, Translate to Spanish, the published build.

# Phase 8 — post-publish lockdown + Best match order
- [x] 1 Published build confirmed free of whole-record personnel reads; SSN/ITIN/bank column lockdown applied and checked.
- [x] 2 Best match lists people who can be texted first.
- [x] 3 Checked as admin, manager and a plain signed-in account; published.
- Not exercised: the worker portal as a real worker (no worker sign-in available here), a real onboarding link, the WH-347 export click, a real approve→hire.

# Phase 8b — security findings from the publish notice
- [x] 30 server actions now refuse signed-out callers; change-order signature link token validated.
- [ ] Remaining scan findings (database access rules, file storage rules, log contents, export formulas) need a fresh deep scan and an owner-approved pass.

# Phase 15 — hardening
- [x] 0a Saved code matches live build before start (App-CXSNyAXj.js, index-C4UjPNU3.js identical)
- [x] 0b Re-checked before publish
- [ ] 1 Onboarding device check: app sends the proof; SERVER part waits on migration-history repair (docs/proposals/phase15/02)
- [ ] 2 Same-project move prompt: app ready; server part waits on repair (docs/proposals/phase15/01)
- [x] 3 Staff read-only recruiting; decisions admin/manager only (server + UI)
- [x] 4 Detail-dialog approve creates vendor only for Personnel + Vendor
- [x] 5 Remove false "Existing worker found"
- [x] 6 Stop 406 permissions request for non-admins
- [x] 7 44px tap targets (header, apply language switch, footer links)
- [x] 8 rules-of-hooks fixes (2 dashboards, 1 layout)
- [x] 9 Slow requests: per-conversation lookups batched, agencies lookup; indexes wait on repair
- [ ] 10 App no longer listens; publication change waits on repair (02)
- [ ] 11 RLS rewrite generated + verified offline (03, 656 policies); apply waits on repair
- [x] 12 Cron: one watchdog (18), one scheduled_close_punches
- [ ] 13 Prepared (02), neutral wording shipped; waits on repair
- [ ] 14 Prepared (02); waits on repair
- [x] 15 Notification pruning monthly + capped badge
- [x] 16 Uptime alert (owner: save alert phone, add outside monitor)
- [ ] 17 Server functions prepared (01); card not built; waits on repair
- [ ] 18 Opt-out storage prepared (01); link + send checks not built; waits on repair
- [ ] Verify 390/1280, role matrix, tests, typecheck, security scan, publish, confirm live

# Phase 15 part 2 (done 2026-12-11)
- [x] Migration history repair
- [x] Applied 01 (0138), 02 without the per-address limit (0139), 03 as an in-database rewrite (0140)
- [x] Indexes (0141): invoice lines, invoices, attendance, punch-link events, time entries, application attempts
- [x] Device check for the two other onboarding token writes (0142 text consent, contact-verification)
- [x] Closed-site review card on Home (desktop + phone); admin ends, manager reads. Live: 12 people on 3 closed sites, NOT ended (owner's call)
- [x] One-click unsubscribe: signed link + List-Unsubscribe headers + postal address on the job invite; /unsubscribe page EN/ES; opted-out people skipped
- [x] Verified 390/1280, tests, scan (0 critical), published
- [ ] Owner decision: per-address attempt limit on the contact checker (left out; platform has no rate-limit primitive)

# Phase 16 — first-day check-in, short texts, availability, location, preferences
- [x] A texting rules: start date, assignment day, own shift, dated wording, staff exempt flag (7 office staff set), per-person report date — live
- [x] B (core) check-in engine in the 10-minute job, per-site switch DEFAULT OFF (0143): timeline 48/24/14/12, last-minute adds, same-day fills, quiet hours, delivered-only unassign, call list, Keep anyway (2h), Confirmed by phone, Can't make it, Request to be put back, On my way + ETA, per-person date move re-confirm, onboarding required, staff panel on the site roster, sign-in texts only to checked-in people
- [x] C (core) short one-segment texts EN/ES for all 8 events (hyphen instead of en dash; Spanish without á/í/ó/ú so they stay one segment), in-app notice per message
- [x] D (part) emails: booked, check-in open, last call, unassigned from project — in Settings → Emails, EN/ES
- [x] Proven on a made-up site with a pretend clock and test sink (no one contacted); fixtures removed
- [ ] B rest: standby list + auto-offer, reliability count/flag, site-wide date move + cancelled messages (templates exist), 3+ day break / new rotation, conflict with another active assignment, Booked/Checked-in counts on dashboards and customer view, move prompt considers check-in
- [ ] C rest: Settings → Messages editor, opening-near-you sender, day-of "today" text wired to the sign-in job, worker Messages inbox page
- [ ] D rest: .ics on booked, date changed / cancelled / opening emails, Twilio status callback, bounce→text and failed-text→email fallback, delivery shown on the profile
- [ ] E communication preferences; F availability; G opt-in location; H wiring (invite ranking, map, workforce, activity log views, demob)
- [ ] Owner: switch check-in on per site when ready (Roster tab → First-day check-in)

# Phase 17 — company senders, Email inbox, deliverability (after repair, Phase 15 part 2, Phase 16)
- [x] reply. and jobs. subdomains registered with the email provider; exact DNS records in docs/proposals/phase17/dns-records.md (owner adds at GoDaddy)
- [x] SPF / DMARC findings recorded
- [ ] 1 Sender addresses + per-template sender picker (admin only)
- [ ] 2 Inbound webhook (signed), private attachments, Email inbox page, threaded replies, unmatched auto-reply
- [ ] 3 Bulk subdomain sending + one-click unsubscribe (needs Phase 15 opt-out), plain-text parts, company address, ramp-up cap, DMARC report summary, Email health card + alerts
- [ ] 4 Verify with test sinks, 390/1280, tests, scan, publish

# Urgent phone fix (2026-12-11)
- [x] Manager bottom bar, Menu sheet, Home tiles, wider Search
- [x] Phone applicants list: paged cards, counts, server search, detail on open (10.3 MB → 14 KB first load)
- [ ] Not exercised: pressing Approve / move and site prompts on live people; manager account

# Speed fixes (2026-12-11)
- [x] Desktop applications list paged by the database (50 at a time, tab counts, search): 10.4 MB → 0.8 MB
- [x] People screens no longer load the full vendors list (1.4 MB → 74 KB); vendors list drops bank numbers and signatures
- [x] Uptime check: one single-row read per run, heartbeat write every other run
- [x] Scheduled-job run history older than 7 days removed (39,181 rows)
- [x] Workforce list columns, batched name/photo lookups and the capped bell count were already live from Phase 15 part 1 (re-measured)
- [ ] Daily automatic trim of scheduled-job history: the platform blocks jobs that touch that history; trimmed by hand for now
- [ ] Offered, not done: move the three onboarding signature images out of the person record into private storage; page the vendors list

# Small fixes (2026-12-11)
- [x] Application Details on phone: stacked contact fields, tap-to-call / mailto, left subtitle, stacked responses, Approve/Reject row + More menu, full-screen above the bottom bar
- [x] Sex required on the application; shown to staff in Application Details; copied to the worker where empty
- [x] Shirt and boot size required in onboarding (on the first screen, not two extra screens); sizes on profile, Sizes column and count on project and site rosters; worker edits own sizes in Settings
- [x] Returning people: Finish your profile card asks Sex, shirt, boot (apply after code, worker app home, portal); in-app only
- [ ] Not exercised in a browser: a new applicant submitting, the onboarding screen, a worker account

# Applicants list improvements (2026-12-11)
- [x] Page size 10/20/40/50/100 (phone 20, desktop 50, remembered per device), "1–20 of 136", Previous/Next, reset to page 1 on tab, search or size change; same selector on the desktop list
- [x] Photo on each card and desktop row: one request per page, 96px copies (~1.6 KB each), lazy-loaded, initials fallback
- [x] Site chips per card (active/pending, "+N more"), one request per page
- [x] Assign to site from the card menu and Application Details (admin/manager): posting's site, same project, other projects (confirm); approved only; no texts or emails
- [ ] Not exercised: a real assignment or unassignment pressed in the browser on a committed record (rule proven in a rolled-back run; buttons proven against a stand-in answer); a read-only staff account in the browser

# Send next step + day-one arrival link (2026-12-11)
- [x] After assigning: preview per message type and language, editable wording, Send or Skip; never automatic; several people at once from the desktop list; reopen from Assign to site → On now → Send next step
- [x] Owner decision: the message is an arrival confirmation, not clock-in. No street address and no punch link; site, city, date, report time with zone and one personal link. Not onboarded: onboarding link first, arrival link after
- [x] Arrival page (/arrive/…): code on this phone first; site, report time, POC, Start route (Apple/Google by device, address never printed), opt-in location with ETA (Mapbox, day one only, page open only, latest position only), "I've arrived" with GPS + signature, off-site reason flagged for review
- [x] Arrival stored separately from clock in/out; counts as first-day check-in; roster shows Not started / On the way · ETA / Running late · ETA / Arrived ✓ (in geofence)
- [ ] Not exercised: a real text or email leaving; Spanish page on a saved record; iPhone Safari (Apple Maps hand-off, location prompt); a manager (non-admin) account
- [ ] Owner decision pending: ad-hoc rate limit for the arrival page (the platform has no standard one)
- [ ] Gaps: email only goes out for onboarding and for sites with first-day check-in; texts held by quiet hours are not queued; Roster → Text site details still sends the address and punch link (unchanged); worker_messages not yet on the worker profile
- [x] Owner simplification: live GPS tracking, the automatic ETA and the routing lookup removed. Arrival page reuses the shared first-day buttons (typed arrival time); roster shows "On my way · ETA" and "Arrived ✓". Checked with made-up people at 390/1280, removed afterwards.
- [x] Final arrival link: Start route records leaving (time + one optional point), map app preference (Google/Apple/Waze), estimated adjustable ETA, commute saved per person per site, leave-by reminder under the per-site check-in switch, roster Left / Running late / Not left yet / Arrived. Checked with made-up people, a pretend clock and no real sends.
- [ ] Not exercised: leave-by text (only the email path ran in the test), quiet-hours fallback, a real phone opening Waze/Apple Maps, later-day trips in the browser.

# Opt-in travel pay (2026-12-11)
- [x] Worker switch (off by default, EN/ES, shown only when the home estimate is over the threshold) on the arrival page and the worker profile; off stops new trips, recorded trips stay
- [x] Two taps each way: Start route → I've arrived; after clock-out "Heading home?" → "I'm home"; an unfinished trip closes itself after 4 hours, flagged, never paid automatically; "Clock in now?" after arriving opens the usual punch page
- [x] Settings → Travel pay (admin, off until set): threshold, pay basis, rate, daily cap, overrides per project or site
- [x] Travel lines on the site Roster and Time tabs: Pending → approve / adjust minutes / reject; flags (over 1.5× estimate, over 10 miles from home, overlaps clock, no end, missing point)
- [x] Approved travel goes out as its own "Travel Time" line on agency bills made from time and as its own payment in weekly payroll
- [ ] Not exercised: creating a real agency bill or running weekly payroll with approved travel (rules unit-tested only); the worker profile card with a real worker sign-in; the return-trip link after a real clock-out on the punch page; a manager (non-admin) account; a fresh security scan
- [ ] Gaps: people with no home location on file never see the switch; the return-trip link after clock-out needs an arrival link to have been sent; travel is not on the customer sheets or the weekly timesheet grid (it is its own list); QuickBooks category mapping for "Travel Time" is the owner's to set

# Commute wording correction (2026-12-11): workers never see pay
- [x] One neutral question on the arrival page for everyone (EN/ES), Allow / Don't allow; a no is remembered on that assignment; profile switch renamed "Commute logging"
- [x] Allowed = one point per tap; declined or unanswered = times only; trips logged for everyone, shown to the worker as "Commute" with times only
- [x] Workers can no longer read trip records directly; staff see only trips over the threshold as Travel lines; Settings → Travel time (admin)
- [x] Checked at 390 with two made-up workers (allow EN, decline ES, trip home), removed afterwards
- [ ] Not exercised: the profile "Commute logging" switch with a real worker sign-in; the "Heading home" link after a real clock-out on the punch page; a real phone
- [ ] Owner to confirm: "I've arrived" still reads location once for the on-site check even after "Don't allow" (otherwise every arrival would need a typed reason)

# People tab: Recruiting | Assigned (2026-12-11)
- [x] Segmented switch at the top of the project People tab, default Assigned, remembered per device, counts in each label
- [x] Recruiting: Postings & applications per site, "No site yet" last with Link to site, full titles, Duplicate badge (same title on the same site), counts new / needs info / approved / pending onboarding; people on a site roster are not listed; "Approved – not assigned" with Assign to site
- [x] Assigned: site rosters grouped by location (active, then pending onboarding) with sizes and check-in status, then the existing project roster and crews
- [x] Viewed at 390 / 768 / 1280 on a real project (viewing only)
- [ ] Not exercised: pressing Link to site or Assign to site from this tab (both reuse the existing actions); a non-manager account (sees Assigned only)
- [ ] The earlier People-tab message this one refines never arrived in this chat; built from this message alone

# Three owner-approved items (2026-12-11)
## A) Vendors list paging
- [ ] 50 per page, 10/20/40/50/100 selector, server-side search and type filters, no bank numbers or signatures in the list query
## B) Merge the owner's named duplicate personnel pairs
- [ ] Reversible merge (soft-archive with merged_into_id, before/after audit snapshot, admin Undo merge, no hard deletes), tested on made-up records
- [ ] Preview for the named pairs: primary choice, contacts kept, roster kept, overlapping time listed (Luis Urdaneta week 11/16)
- [ ] Run on the named pairs only; never Leegor Guevara, Kobe Dunn / Kobe Augustin, or name-only matches
- [ ] "Confirm your contact info" on next login; nobody contacted; QuickBooks untouched; report the merged list
## C) Contract labor / agency / customer / office staff
- [ ] One derived type from existing links
- [ ] Recruiting messages only to contract labor and applicants, enforced in every sender
- [ ] Agency/customer: project notices only while on the roster; no W-9/direct-deposit onboarding or reminders; "Employed by …" on the profile
- [ ] Commute logging and travel time only for contract labor
- [ ] Workforce type filter; Vendors tabs with "Needs review" badge
- [x] B merges run on 13 owner-named pairs (4 were already merged on 11/23); Urdaneta overlap week left for staff review; Leegor Guevara and P-2555574 untouched
- [x] C recruiting gate, person types, vendor tabs live
- [ ] Owner: decide the Luis Urdaneta 11/17-11/21 overlapping hours (89.75 h still on archived P-2600203)

## AI assistant (Claude, three audiences)
- [x] Staff assistant, worker help, applicant help, Settings, watcher every 30 minutes
- [ ] Summarize admin@ mail into the bell: waits on the reply.fairfieldrg.com inbox (owner DNS)

# Project postings summary (2026-12-11)
- [x] No separate Staffing tab (owner changed it): summary lives in People → Recruiting; one line on Locations and Event overview opens it
- [x] Blocks per location, "No site yet" with confirmed Link to site, full titles, Possible duplicate badge, rows open filtered Applications
- [x] Applications: Project and Location filters, ?project= / ?location= / ?posting= links (desktop and phone)
- [x] Project tab bar scrolls on phone with the open tab in view
- [ ] Owner: 3 open "Water Barrier installation personnel" postings (84 / 0 / 0 applications), "Operators forklift. Tele handlers" open with 0, "Weleka FL Tiger Dam" closed; nothing changed
- [ ] Spanish tab name "Personal": office screens are English only today

# Leave-by text in quiet hours — owner decision
- [x] Per-site switch (check-in panel) and per-person roster option, both default off; 3-hour and 4 AM limits, one reminder per shift; who/when logged. Pretend-clock runs on a ZZ TEST site passed (off, person on, site on, wait until 4 AM, once per shift); nothing sent, fixtures removed.
- Not exercised: a real text in quiet hours, a non-manager trying to change a switch, the desktop roster menu.

# Three owner answers (Dec 11)
- [x] 1 Sign-in page link preview: generic Fairfield Response Group card (same picture as apply links); verify + publish.
- [x] 2 Onboarding progress saved on the server: draft table + device-checked save/get/clear, encrypted sensitive fields, signatures kept once a step is done, Saved timestamp, Start over, 30-day purge, watcher names the step; test with ZZ TEST records at 390px; publish.
- [x] 3 Agency/customer personnel: project notices only while active or pending on that project's/site's roster, enforced in every sender (texts, emails, in-app); tests with made-up records; publish.

# Staffing Agency Portal (plan approved Dec 11)
- [x] Phase 1: agency accounts (email code, FF-admin invites), agency task orders with agency rates, versioned terms + e-signature, Vendor → Agency tab, site page list. Tested with ZZ TEST agencies only.
- [x] Phase 2 core: agency Team page (own people incl. the existing DOM people, add a worker with duplicate check, copy personal profile link, what each profile misses), FF review list for matches
- [ ] Phase 2 rest: emergency contact, certifications, ID upload and languages on the worker profile; per-worker requirement checklist against the task order; optional FF-sent invite text
- [ ] Phase 3: proposals up to headcount, FF review queue with bell notice, approve → site roster, unassign requests
- [ ] Phase 4: hours per day/week, weekly statements at the agency rate, invoice → FF approval → vendor bill
- [ ] Owner answers still open: plan questions 2 and 4–10
- Not built in phase 1: agency uploading its own COI/W-9 (FF adds them under vendor Documents), a PDF copy of signed terms, switching off the old hours-only link
- [x] Owner answers (Dec 11): agency admins sign in with email code + phone code, coordinators email only; no MSA (task order is the agreement), "Additional terms" box shown only when filled, signing optional ("Unsigned"), priority = phase 2 team onboarding
- [x] Owner correction (Dec 11): no master agreement; the task order is the agreement and its current version must be signed before anyone can be proposed (server rule + portal/staff wording); tested with a made-up agency, nothing kept
- [x] Owner priority change (Dec 11, later message): signing optional again ("Unsigned", no block); step 1 FF side: "Agency: name" on profile, site day list/roster, People → Assigned and Workforce list with agency filters; "Agency team" list on the vendor Agency tab. View-only check at 1280/390.
- [ ] Waiting on owner: confirm which signing rule stands (21:09 "must be signed" vs 21:11 "does not block for now")
- [x] Agency hours shared like the customer account: portal "Hours & timesheets" reusing Customer Ops Attendance / Missing signatures / export with agency-scoped hours-only functions; read-only roster. Server check on DOM data (rolled back), stubbed browser check at 1280/390.
- [ ] Waiting on owner: should agencies see clock-in/out times like Patriot does (currently hidden per answer 9)?
- [x] Owner addition (Dec 12): agency worker photo is the biometric face photo with its own separate consent (existing wording/version); agency exit lists the photo for admin review at once; agencies never see photos. Tested EN/ES at 390px with ZZ TEST records, all removed.
- [x] Owner additions (Dec 12, 04:05): required project text + email consents on the agency worker form; one agency badge on roster/People/attendance/timesheets/approvals/personnel page; Agency + Pay type columns and filters; pay separation enforced in the database (pay runs, per diem, travel pay, individual bills, bills from time) with messages naming the agency; exports split FF vs agency. Tested with ZZ TEST records, all removed.
- [ ] Not checked in a browser (no staff sign-in available): badge and filters on staff screens, the export files, a real pay run
- [x] Owner decision (Dec 12, 04:44): subcontractor worker = employer is a company vendor that isn't the person (no head count); portal switch relabelled "Agency portal enabled"; reimbursements and expenses blocked naming the subcontractor. Classification before/after identical (DOM SOLUTIONS, 17). Checked with made-up records undone in the same step.
- [x] Owner decision (Dec 12, 04:51): location check-in required for subcontractor/agency workers (form: Allow only; arrival link: GPS required on Start route and I've arrived, turn-on steps + Text the office; earlier "Don't allow" asked again). Direct hires unchanged. Phone-width EN/ES check with stubbed data; form rule checked with made-up records undone in the same step.
- [ ] Not checked: the arrival link against a live made-up assignment end to end (server refusals covered by the shared rule test only)
- [x] Owner decision (Dec 12, 04:59): signature texts on "mark on site" off for every site; per-site switch stored with the site, relabelled, confirmed on turn-on and logged. Checked with a made-up site undone in the same step, plus a look at the day list without saving.
- [x] Owner request (Dec 12, 05:03) 1: "Needs face-photo consent" for agency/subcontractor workers (photo prints on badge, never used for face ID until consent; asked again on their link)
- [x] Owner request (Dec 12, 05:03) 2: Applicants list Sort & filter (server-side across pages, filtered chip counts, remembered per device, Reset)
- [x] Owner decisions (Dec 12, 05:20): labels say "Subcontractor" (column, filters, tooltip, pay type, block messages; "Agency portal" kept); FRG adds and approves all hours: agency approve/dispute/submit removed and refused on the server, FF creates the weekly statement, agency views/downloads it and can send "Question about these hours". Checked with made-up records undone in the same step, plus a stubbed portal check at 1280/390.
- [ ] Not checked on screen: the FF "Create statement" button and the vendor Agency tab wording (server rule tested); agencies can still request a timesheet signature text for their own people from "Missing signatures" (owner to decide)
- [x] Owner decisions (Dec 12, 06:38): agencies keep "Request signature"; "A few details" card redesigned (Your details + Agreements box, no pants/gear/boot, Gender label, Save and continue, Terms required before check-in); agency form last step uses the same Agreements box. Checked with made-up data at 390 and 1280, EN/ES, light and dark.
- [ ] Not checked: the details card and check-in refusal against a live made-up assignment end to end (stubbed data only); photo capture row on the new card
- [x] Owner feedback (Dec 12, 10:01): consents made lighter and quieter on the assignment page and the agency form's last step (no tags, no Agree to all, no box, 12px rows, Terms as one line above the button and recorded on tap). Checked with made-up data at 390 and 1280, EN/ES, light and dark.

# Notification categories (owner, Dec 14 2026)
- [x] Category chips with unread counts, server-side filtering, address-bar view, scoped "Mark … read", Load more (50), per-category empty state, bell "Onboarding (n)" shortcut.
- Not checked: pressing "Mark onboarding read" or Delete on real notifications (the check was read-only); "Select all" covers the rows loaded so far.

# Staff app speed pass (owner, Dec 14 2026) — not published, for owner review
- [x] 1 Spreadsheet, PDF and map tools load on first use (five target screens no longer download them).
- [x] 2 Icons grouped into one file; screens preload at app start and on link hover/focus/touch. Shared app code was not grouped (it made the public apply page heavier).
- [x] 3 Role kept for the session; sign-in state memoized; screen code starts loading in parallel with sign-in. Data still waits for the role check.
- [x] 4 Photo links: one request per list, remembered 55 minutes, lazy images.
- [ ] 5 Dedupe: side panel totals and badge window no longer load on every screen. Still open: two self look-ups of the user's own rate, list columns on other screens, customers `select *` on People.
- [ ] 6 "Load more" on People and other large lists (needs filters, counts and search moved to the server first).
- [ ] 7 One combined request for the per-card onboarding warnings (needs a new database function; interval lengthened to 2 minutes meanwhile).
- [ ] 8 Central refresh map done and applied to every save; tab-return refresh on. Still open: optimistic edits with rollback; live updates (conflicts with the earlier "only conversations are live" rule and needs a database change) — waits on the owner.
- [x] 9 "New version available – tap to reload" bar.
- [x] 10 Before/after measured in a lab browser; all tests pass.

## Double onboarding submits (Dec 14 2026)
- [x] One-tap guard on the onboarding Submit button (also vendor and registration forms), link locked on the server, documents saved once, one "Onboarding Complete" notice per worker per 10 minutes, file size sent, Trash keeps a file another row still uses.
- [ ] Remove the existing duplicates (5 extra document rows for 2 workers, 54 extra notification rows for 9 workers) and then add a uniqueness rule on worker + file — waits on the owner's approval.
