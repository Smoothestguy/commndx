# Phase 17 — DNS records for GoDaddy (read from the Resend API, 2026-12-11)

Resend domain ids: reply = 175b910e-e04d-4538-aa5b-53ec9fd326f9 (sending + receiving), jobs = fe0b4d1d-24fe-42b4-b2b0-8458339783f0 (sending).
Host column is what GoDaddy's "Name" field takes (zone fairfieldrg.com).

## reply.fairfieldrg.com
| Type | Name | Priority | Value |
|---|---|---|---|
| MX | reply | 10 | receive.forge.rmta.net |
| TXT | resend._domainkey.reply | | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQDDAoKV5v1vyJMx+Mvk5hLfTPKJOA/qSDoS8bmjQ4qtBb06E6CysU55lkQPpisUMBtcQpMmlhoURxrip+hNpscdjpUGWgpNpN0IJ5zm9ObYHKUIPs4cy2Ejp9PaTmBZsSveD5jNxBAZmP5sDySUzd3vmDX1cda52wYFuI61YRyG2wIDAQAB |
| MX | send.reply | 10 | feedback-smtp.us-east-1.amazonses.com |
| TXT | send.reply | | v=spf1 include:amazonses.com ~all |
| CNAME | rsend.reply | | send.forge.rmta.net |

## jobs.fairfieldrg.com
| Type | Name | Priority | Value |
|---|---|---|---|
| TXT | resend._domainkey.jobs | | p=MIGfMA0GCSqGSIb3DQEBAQUAA4GNADCBiQKBgQC62OnhSetk0ddkcumsrHZJr3lGel4VXXsEbu3Odq2t+ARaBrc7xp06fvA1F43yamXY6mTlUbb2boAY1Q1JFO8EO4pQaa8HKGpLvZVSsLQWnDsbKB2rS+PN/ARntdKPXoUazWEs6Cvctvtg0Fbou15u3To74nZ7Q3CgWV8KJ1NYpwIDAQAB |
| MX | send.jobs | 10 | feedback-smtp.us-east-1.amazonses.com |
| TXT | send.jobs | | v=spf1 include:amazonses.com ~all |
| CNAME | rsend.jobs | | send.forge.rmta.net |

## DMARC (edit the existing _dmarc TXT; add only after the reply MX above is live)
`v=DMARC1; p=none; rua=mailto:dmarc@reply.fairfieldrg.com; fo=1`

## Findings (live DNS, 2026-12-11)
- Root SPF: `v=spf1 include:dc-aa8e722993._spfm.fairfieldrg.com ~all` -> `v=spf1 include:_spf.google.com ~all` (Google included).
- send.fairfieldrg.com: `v=spf1 include:amazonses.com ~all`, MX feedback-smtp.us-east-1.amazonses.com; resend._domainkey verified.
- DMARC: `v=DMARC1; p=none;` (no rua).
- Root MX: Google Workspace. No DKIM key at google._domainkey (default Google selector) — confirm in Google Admin before tightening DMARC.
- Resend: no webhooks registered; root domain receiving disabled.
