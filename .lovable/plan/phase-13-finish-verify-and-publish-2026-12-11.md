# Phase 13 — finish, verify and publish

## Where things stand

Done and confirmed this session:
- Database changes are applied (two additive changes): staffing requests can be tied to a site, site rosters have a "pending onboarding" state, one server rule places an approved person on the project roster and the site roster, onboarding completion activates pending people, and reversing an approval removes its pending entry.
- Screens are built and not yet saved to history or published: "Which site?" prompt on every approve path (single and bulk), Site picker in the Staffing request wizard, five-tab location page (Roster, Positions & task orders, Time & sign-in, Lodging & assets, Documents) on desktop and phone, Roster board with filled/needed per position, Pending onboarding group with "Copy onboarding link", "Recruit for open slots", project page with People tab and Open postings strip, pending counts on location cards, "Staffing request" wording.
- Build is clean and 718 tests pass.

Not done yet: backfill, browser checks, saving, publishing.

## Steps

1. Backfill (one-time, no texts or emails)
   - Link the two requests of "LTS Base Camp - Pensacola" to its only active site, Garner-5018.
   - Place its one approved person (damien Reed, onboarding complete) on that site as active.
   - Leave every request on "November FL Flood" unlinked, as you specified, because that project has six active sites.
2. Linking a request later
   - When a request is given a site in the wizard, show a preview ("N already-approved people are not on this site's roster yet") and add them on confirmation. Skips anyone already on the site, taken off the site or project before, or demobilized.
3. Browser checks with made-up project, sites, applicants and people only, with outbound texts and emails blocked, at 390px and 1280px
   - Approve on a site-linked posting: project roster + site roster as Pending onboarding; not counted as staffed.
   - Finish onboarding for the test person: becomes active.
   - Posting with no site on a two-site project: "Which site?" appears; site choice, "Project roster only" and Cancel.
   - Bulk approve with one combined question.
   - Phase 12 move prompt still appears.
   - Wizard Site picker required; locked when opened from a location; "Recruit for open slots" prefill; "Open existing posting".
   - Location tabs, old links redirecting, project People tab, ?tab=recruiting redirect, Open postings strip.
   - Remove all test data afterwards.
4. Save the work and publish, then confirm the live site serves the new version.
5. Report: what changed, backfill counts, the West Palm Beach list, unlinked requests, what was not exercised, publish status.

## What the backfill will and will not do

Only one project has exactly one active site, so the automatic backfill adds one person in total.

West Palm Beach #5052 gets nobody automatically. Its posting, "West Palm Beach Traffic Barriers", sits on "November FL Flood" (six active sites). The site that matches is "Palm Beach-Traffic Barrier Set Up #5052" (General Labor 50, Forklift Operator 3). If you link it there, these 17 people would be added:
- Active (onboarding complete): Edgardo Flores, Giovanny Jadotte, Jakobe Dunn, Justin Gainer, Michelson Gedeon, Ray Mendez (Forklift Operator)
- Pending onboarding: Argeo Hernandez, Gardy Smith (Forklift Operator), Hashley Paul (Forklift Operator), Jose Serrano, Joshua Scott, Kobe Augustin, Lazaro Paula Hernandez, Leon Padilla, Manyder Faudoas, Mikey Bonforte, Vontavius Vann
- Skipped: duane gott (was removed from this project earlier)

Requests that stay unlinked until you pick a site (all on November FL Flood): November Florida Floods 2026 (13 approved), Operators forklift. Tele handlers (0), Tiger Dam Sanford Florida (5), Water Barrier installation personnel (21), Weleka FL Tiger Dam (0), West Palm Beach Traffic Barriers (18).
Requests on projects with no active site also stay unlinked (Hurricane Isaias, FL East Coast Floods 11.26, and closed or archived projects).

## Decisions made, for your awareness

- Join-link approvals stay active immediately (those people clock in the same day); they are not held as pending.
- A site that is full for a position (task order limit) does not take the person; they go on the project roster only and staff see a warning.
- Approving still sends the onboarding email, as it does today; nothing new is sent. Say so if you want that changed to a manual click.
- The old project Recruiting screens were removed; the Recruiting center keeps every posting action.

## Technical details

- Applied: `0134_phase13_site_linked_requests_and_roster_placement`, `0135_phase13_move_join_and_request_backfill` (`project_task_orders.location_id`, `location_assignments.source_application_id`, status check incl. `pending`, `_place_on_site`, `place_approved_application`, `approval_site_options`, `request_roster_backfill`, activation and un-approve triggers, `ensure_approved_join_roster`, `approve_join_request` restore, `move_personnel_on_approval` incl. pending).
- Pending rows carry a closed date window (`unassigned_at` in the past), so readers filtering `status='active'` or a date window skip them; no reader uses `status <> 'unassigned'`.
- Step 1 runs as a data change: update the two Pensacola requests, then `_request_roster_backfill` for each.
- Step 2: wizard calls `request_roster_backfill(request, dry_run)` after a site change.
- Uncommitted files: `src/lib/approvalPlacement.ts`, `rosterGroups.ts`, `SitePickPrompt`, `LocationRosterBoard`, `OpenPostingsStrip`, `useOpenPostings`, `LocationDetail`, `ProjectDetail`, `TaskOrderWizard`, `useStaffingApplications`, `useLocationStaffing`, `BulkDecisionButtons`, location card components, tests, `src/AGENTS.md`.
