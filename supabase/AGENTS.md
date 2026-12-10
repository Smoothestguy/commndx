# Database rules
- Public views: never call functions revoked from anon (inline the rule instead) and grant SELECT only. Why: one revoked helper silently removed the apply form's position list, and write grants on an owner-rights view bypass table RLS.
