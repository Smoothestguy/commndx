# Staffing Agency Portal

## Goal
Agencies (first: DOM SOLUTIONS) sign in, accept a task order with rates and terms for a site, build their team, propose workers, and after FF approval see status, hours, statements and submit invoices. FF stays in control of every roster change and every dollar.

## What exists today and is reused (checked in the app and database)
- Vendor sign-in area at `/vendor` (login, invite acceptance, bills, settings) with one login per vendor (`vendors.user_id`, `get_vendor_id_for_user`). No vendor has a login yet (0 vendor-role users).
- `vendor_invitations`, `vendor_documents` (COI, W-9, agreement), vendor logo, vendor bills with QuickBooks mapping and a "submitted by vendor" marker.
- Hours-only token page `/agency/:token` (`agency_portal_tokens`, `agency_portal_overview`, `agency_portal_week`). One link exists, none live.
- Agency join links (`project_join_tokens.vendor_id`) and `personnel_agency_provenance` (4 records).
- Personnel type rule (`personnel_kind`), roster notice rule, 7-day signature exception, attempt limits, personal-link phone codes, EN/ES worker pages, sizes, languages, certifications, emergency contacts, documents, photo consent.
- Site roster (`location_assignments`, pending then active), site texts, arrival link, check-in, timesheet signatures, weekly hours export.
- DOM SOLUTIONS today: 14 people linked by `vendor_id`, none with a login, vendor type "contractor" (it counts as an agency only because it has more than one person).

## How the rates relate
```text
Customer pays FF      -> customer task order rates + project rate bracket bill rate   (never shown to agencies)
FF pays own labor     -> rate bracket default pay / assignment pay rate               (never shown to agencies)
FF pays the agency    -> NEW: rate per position on the agency task order              (agency sees only its own)
```
- The agency rate is a third, separate number stored only on the agency task order.
- Each agency position may point to a rate bracket so FF admins/managers see margin (customer rate minus agency rate). That link is never sent to the portal.
- Agency screens read through dedicated server functions with fixed field lists, never the rate bracket or customer task order tables.

## Phases
Each phase is tested with made-up agencies and workers only, nothing sent to real people, checked at 390px, then published on its own.

### Phase 1: Accounts, agency task order, terms acceptance (large)
- Mark a vendor as a staffing agency explicitly, so a new agency with no people yet is treated as one.
- FF admins invite agency users: Agency admin and Agency coordinator. Several users per agency.
- Sign-in with a one-time code; attempt limits apply. Portal lives under the existing `/vendor` area with agency sections and the agency's own logo.
- FF creates an agency task order per site: positions, headcount, agency rate, OT multiplier, per diem, lodging, mob/demob, shifts, dates, payment terms, timesheet cadence, required company documents, per-worker requirements.
- Issuing freezes a numbered version. The agency admin accepts with typed name, title and drawn signature; the signed copy is stored privately with a fingerprint. Any later change creates a new version that needs a new acceptance; old versions stay.
- Nobody can be proposed until the current version is accepted and required company documents are on file.
- FF screens: Vendor → Agency tab (portal users, task orders, terms status); site page shows agency task orders.

### Phase 2: Agency team and worker profiles (medium)
- Team list in the portal: existing linked people appear automatically.
- Agency adds a worker or sends an invite by link or text. The worker completes a profile behind a phone code: name, phone, photo (with the existing photo consent), sex, shirt and boot size, languages, certifications, emergency contact, ID upload, EN/ES.
- No FF W-9, direct deposit or onboarding reminders for these people.
- New people are created only through the existing duplicate check. If a match is found with someone outside the agency, the agency is told only "FF will review" and FF decides; the agency never learns that person exists.
- Existing 14 DOM people: no merge, no new records, history untouched. They already carry the agency link; each gets a "complete your profile" link the agency can send. Missing phone numbers are listed for FF to fix.
- Requirement checklist per worker (met / missing).

### Phase 3: Proposals, approval, roster (large)
- Agency assigns workers to a position up to headcount; each becomes Proposed.
- FF bell notice and review queue (Vendor → Agency and site page): approve or reject per person with a reason, requirements shown.
- Approve places the person on the site roster as agency personnel: pending until requirements are met, then active. All existing site texts, arrival, check-in and roster rules apply from there.
- Agency can withdraw a proposal or request an unassignment; FF confirms. Unassignment uses the existing flow.
- Site page: proposed / approved / active counts per agency task order.

### Phase 4: Hours, statements, invoices (largest)
- Portal: roster status, arrival/check-in, hours per day and week for the agency's people at its sites only.
- Weekly statement per task order at the agency rate (regular, OT, per diem, lodging, mob/demob), built only from FF-approved hours, versioned when hours change.
- Agency submits an invoice from a statement. FF approves, then it becomes a vendor bill through the existing vendor bill and QuickBooks mapping. No automatic payment. Closed accounting periods and closed weeks are respected.
- FF screens: statements and invoices per agency.

## Access and security
- Agency users reach data only through agency-scoped rules and server functions keyed to their own vendor: own people, own task orders, own rates, own sites.
- Never visible to an agency: customer rates, other agencies, FF contract labor, other sites, SSN/ITIN/bank/tax data of anyone (those columns are already ungranted and stay that way), internal notes, ratings.
- Coordinators: team and proposals. Agency admin also: terms acceptance, users view, statements and invoices.
- FF office staff rules unchanged; agency logins never count as office staff.
- Every invite, sign-in lock, acceptance, proposal, decision, unassign request, statement and invoice action is written to the audit log with who and when.
- Existing token links: the hours-only page stays read-only and is switched off for an agency once it has accounts; agency join links remain as "join my team" only.

## Technical details
New tables (all with row rules, no anonymous access):
- `agency_portal_users` (user, vendor, role, invited_by, status, revoked_at)
- `agency_task_orders` (vendor, location, number, status draft/issued/accepted/closed, dates, shifts, payment terms, cadence, allowances, current version)
- `agency_task_order_positions` (label, headcount, agency_rate, ot_multiplier, optional rate_bracket_id for FF only)
- `agency_task_order_versions` (immutable snapshot, hash, PDF path) and `agency_terms_acceptances` (version, signer, title, signature path, time, device)
- `agency_requirements` (company documents and per-worker items per task order) with worker results derived from existing certification/document/contact tables
- `agency_proposals` (position, person, status proposed/approved/rejected/withdrawn/unassign_requested, reason, decided_by, roster entry)
- `agency_statements` (task order, week, version, totals, status) and `agency_invoices` (statement, status, resulting vendor bill)
Changes to existing: `vendors.is_staffing_agency`; `personnel_kind` honours it; `vendor` role given to agency users for portal routing; helper functions `agency_vendor_for(user)` and `agency_role_for(user)`; existing `get_vendor_id_for_user` left as is.
Rules follow project standards: security-definer functions revoked from public, initplan auth checks, explicit WITH CHECK, soft delete for financial rows, trigger-guarded status changes, additive migrations only.

## Risks and how the plan handles them
- Rate leak: agency views never touch customer tables; a test asserts no bill-rate field in any portal response.
- Co-employment and liability: terms, background-check attestation and PPE wording are stored as the owner supplies them; the app records acceptance, it does not write legal text.
- ID uploads and photos of agency workers: private storage, short-lived links, FF staff only plus the worker.
- Project profit: current profit figures leave vendor bills out of cost, so agency labor would not count as cost unless decided (see questions).
- Size: four phases, each usable alone; phase 4 depends on FF's hour approval already in place.

## Open questions for the owner
1. Sign-in code: email code only, or email plus a phone code as a second step? (Phone codes cost a text each.)
2. Should an agency see its existing people's phone numbers and emails already in FF records, or only what the worker or agency enters from now on?
3. Legal text: who supplies the MSA/terms wording, and is one standard text per agency enough or does each task order carry its own?
4. OT: weekly over 40 hours as today, or defined per task order? Does per diem follow "per day worked" as on customer task orders?
5. Should agency labor cost count in project profit (today vendor bills are excluded)?
6. May one site have several agencies at once, and may one worker belong to two agencies?
7. Can the agency see FF's rejection reason, or a generic "not approved"?
8. Invoice: one per week per task order, or agency-chosen ranges? Who approves: manager or accounting?
9. Does the agency see exact punch times or only daily hours (today's rule is hours-only)?
10. Should agency workers get their own login later, or stay on personal links with phone codes?

## Optional ideas
- Agency COI expiry reminders to the agency admin.
- Agency scorecard (fill rate, no-shows) for FF only.
