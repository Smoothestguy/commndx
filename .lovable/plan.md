# Phase 15, part 2 — repair the change record, apply the prepared database changes, build the two remaining items

## Why this is a plan and not already done
This chat is in plan mode, where nothing can be changed. Approving this plan starts the work; there is no other prompt to wait for.

## What was checked just now
- The repair is available and unchanged: it restores the three Phase 13 entries in the record of database changes and renumbers the email-templates entry after them. It touches only that record. No data, tables or rules change.
- The prepared changes are saved and intact (three files in docs/proposals/phase15, plus the snapshot of the 791 access rules taken before any rewrite).
- The saved code is at "Phase 15 hardening (part 1)", with nothing uncommitted.

## Steps, in order

1. Run the repair, then re-check that the record is consistent. If the repair is refused again, stop and report exactly what it says; nothing else is applied.
2. Confirm the Phase 13 placement functions are present in the live database (the repair check listed two it could not see). If any is truly missing, report before going further.
3. Apply the prepared changes as four separate database changes, each verified before the next:
   - a. Move prompt for another site in the same project; the closed-site review functions; the email opt-out flag.
   - b. Onboarding requires the verified phone on every save and on the final submit (including the text-consent and contact-verification paths noted as still open); the old onboarding function is removed; the contact checker gives one uniform answer with a per-visitor limit; the five unused live-update feeds are removed (the three conversation feeds stay).
   - c. The 656 access rules rewritten so role checks run once per request. Re-take the snapshot afterwards and run the before/after comparison; any difference in logic means it is reversed.
   - d. Indexes and narrower list reads for the slow screens (applications, people lists, notifications by person).
4. Prove it with made-up people only, removed afterwards:
   - Onboarding with the link alone is refused; with the verified phone it completes.
   - Approving someone active on site A for site B shows Move here / Keep both / Cancel; the on-site-now rule still holds.
   - Returning-applicant flow still works through the code step; the contact checker answers the same for known and unknown contacts.
   - Role check on key tables for admin, manager, staff, worker and signed-out.
   - Before/after timings on the same 18 screens, and the table-scan counts.
5. Build the "Active on closed sites" card on the Locations page: admin only, per row and bulk "End assignment as of closeout date", confirmation, history kept, nobody ended automatically.
6. Build one-click unsubscribe for the job invite email: a link that sets the email opt-out, a confirmation page with undo, every email send skips opted-out people, the reply-to address stays.
7. Check everything at 390px and 1280px, run the full tests, typecheck and security scan, confirm saved code matches the live build, publish, and confirm the live build contains the changes.

## Things you should know before approving
- No texts or emails go to real people. Test sends go only to the test address or the signed-in admin.
- Step 3b changes onboarding for people mid-way: anyone who opened their link on a phone that never entered the code will be asked for the code before their next save. That is the intended fix.
- Required security emails (verification codes, onboarding links someone was just approved for) will still be sent to a person who unsubscribed from job emails, unless you want the opt-out to block those too. Default: opt-out blocks job invites and reminders only.
- Removing the old onboarding function is not reversible without re-creating it; step 4 confirms nothing calls it first.

## Technical details
- Repair: lov_database--migration_history inspect → repair with the fresh plan id (kind recover_journal; restores journal 0134–0136, renames 0134_email_templates.sql to 0137).
- 3a = 01_move_sites_closed_sites_optout.sql; 3b = 02_onboarding_device_gate_returning_contact_realtime.sql plus the device gate on onboarding_sms_consent(p_record=>true) and record_onboarding_contact_verification; 3c = 03_rls_initplan.sql, verified with scripts/rls/initplan.py verify; 3d = new CREATE INDEX statements chosen from EXPLAIN on the slow reads.
- DROP FUNCTION for the 28-/29-argument complete_personnel_onboarding overloads and ALTER PUBLICATION ... DROP TABLE may pause for your approval.
- Client already sends p_devices and the three-argument approval_other_jobs with fallbacks; the fallbacks are removed once the server side is confirmed.
- New SECURITY DEFINER functions: REVOKE ALL from PUBLIC/anon/authenticated, then explicit grants.
