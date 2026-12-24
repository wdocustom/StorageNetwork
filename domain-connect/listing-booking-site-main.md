# Description

Storage Network hosts booking sites for tote rental businesses. This template puts the booking site on a business's main address: a CNAME for `www`, and a permanent forward from the domain itself to `www`.

It uses REDIR301 for that forward, which is why the linter reports DCTL1038 as information. DNS providers without REDIR301 can use our `booking-site` template instead.

## Type of change

Please mark options that are relevant.

- [x] New template
- [ ] Bug fix (non-breaking change which fixes an issue in the template)
- [ ] New feature (non-breaking change which adds functionality to the template)
- [ ] Breaking change (fix or feature that would cause existing template behavior to be not backward compatible)

# How Has This Been Tested?

Please mark the following checks done
- [x] Template functionality checked using [Online Editor](https://domainconnect.paulonet.eu/dc/free/templateedit)
- [x] Template file name follows the pattern `<providerId>.<serviceId>.json`
- [x] resource URL provided with `logoUrl` is actually served by a webserver

# Checklist of common problems

Mark all the checkboxes after conducting the check. Comment on any point which is not fulfilled.
See [Template Quality Guidelines](../README.md#template-quality-guidelines) for details and rationale on each rule.

- [x] `syncPubKeyDomain` is set — **this is mandatory**; omitting it requires explicit justification in the PR description or the PR will be rejected
- [x] `warnPhishing` is **not** set alongside `syncPubKeyDomain` — the two must not appear together
- [x] `syncRedirectDomain` is set whenever the template uses `redirect_uri` in the synchronous flow
- [x] no TXT record contains SPF content (`"v=spf1 ..."`) — use the `SPFM` record type instead
- [x] `txtConflictMatchingMode` is set on every TXT record that must be unique per label or content prefix (e.g. DMARC)
- [x] no variable is used as a bare full record value (e.g. `@ TXT "%foo%"`) unless necessary — prefer `@ TXT "service-foo=%foo%"`; if bare, justify in the PR description
- [x] no bare variable is used as the full `host` label — the non-variable parts are fixed to limit misuse (e.g. `%dkimkey%._domainkey`, not `%dkimhost%`); if bare, justify in the PR description
- [x] no variable is used in the `host` field to create a subdomain — use the `host` parameter or `multiInstance` instead
- [x] `%host%` does not appear explicitly in any `host` attribute
- [x] `essential` is set to `OnApply` on records the end user may need to modify or remove without breaking the template (e.g. DMARC)

## Online Editor test results

<!-- 
  Required. Follow these steps in the Online Editor (https://domainconnect.paulonet.eu/dc/free/templateedit):
    1. Load your template and use "Check template" to perform extended schema and consistency check
    2. Fill in domain/host as well as variable values
    3. Click "Test apply template"
    4. Click "Copy Markdown" and paste the link below
    5. If necessary repeat steps 2-4 with different group setups and/or domain/host configuration
-->

**Editor test link(s):**

[Test storage-network.app/booking-site-main example.com/@](https://domainconnect.paulonet.eu/dc/free/templateedit?token=H4sIAPU%2BLWsC%2F%2B1VUW%2FaMBD%2BK5YltIcSCIEGGmlSaUFat7WrOrZqqhAy8QFug53ZBkoR%2F33nZEDasvVlD6vU8BAn%2Fu7LfXf34RW1ME0TZoFGK5pqNRcc9BmnETVWaTYGT4JdKH1XYWlKy1vIBZtiCP2ag8hFDkKAAT0XMWQUQ6XuhBx7RljwpkzI3f7v%2BJMcQRwCN%2BegjVCSRrUyTdRYfdMJgibWpiaqVvdkVHUo7%2BlGKsdIxsHEWqQ2I6SXM2sIIxqkZQkZzoyQYMw7Q55IIMNCSkRJIjDO5U4Y5xpDIrJYLEiqhHSEltgJZNgyYZJnT1xleAyEZERGSi%2BY5oZY5SKdSqYFGybQeZRgyZGUooyhkJ7EQrk09rfDLGV8kqj4jkYjlhjI31zOhp9g2cnS%2BGMnHfAKuNAQ2xegCFGogEY3K2qXqWvc6UX7vItbE2UsPubC8qL01FZNZT%2BftdjWeuj76%2FKW8KrbObuq%2B7Ud57FDMj0GW5gB%2FFClNPrJZalK1%2F11mT4oCYNdgn3s%2B0YM3DOcbajEarpjxdVYq1k6EBt8yjSbGjf%2Fm8ibR6H9TewNdetsVHFtMoRnlQVDXSZiLJWGgcE7szONIKtn2JHpLLFiwHAItq94PMBKJEtM3OAu0j2vrMwdkleWM8tcewrffKm2ZTrgsVMlnBXDuDFq%2BmHTO2yw0GsE4HvDVgyeH4781rDV4nG9VbD3X%2F4BXjL4rs44wOg2wZyH28mCLQ1dFzre3ok83kmsBc2Kj7%2FaRsurkILXXjVR9Kp0FEz4XEvRggV%2FVOl%2FKqtfRne%2F%2BerNV2%2B%2B%2Bre%2BcocgmwMfMAcL%2FCD0aoEXNHq1w6hxFPlHldpho9VsHfh%2B5PuuT2BsLnaF52TxhKQH57e39%2B2T6%2BAH%2B8BCHsjuaWfZ7t1%2Frn85uG4H3x%2Bqlx%2Fnaac3GXXf0%2FUvUklGDa8KAAA%3D)

[Test storage-network.app/booking-site-main example.com/shop](https://domainconnect.paulonet.eu/dc/free/templateedit?token=H4sIAAE%2FLWsC%2F%2B1V72%2FaMBD9VyxLaB9KID8oLZEmja5sqrqiirVauwpFJjbBItiZ7cAY4n%2FfOSkQOrp%2Bm1apIIGce%2Fdy7%2B5essKGzbKUGIbDFc6UnHPK1AXFIdZGKpIwRzCzkGraIFmG61tIn8wgBX8tQahfggCgmZrzmBUUIymnXCSO5oY5M8LFLv6Yf1YikEVAcM6U5lLg0KvjVCbyVqUAmhiT6bDZPFBR06Kcp4FMJEBGmY4Vz0xBiK9zoxFBiglDUjTKNRdM63caPZGARpWSkBSIQ56tHRFKFaSEaLFYoExyYQkNMhNWYOuICFqcqCzwkMjSMRpLtSCKamSkzbQqieJklLLzvQJrlqQWFgyV8gQ0ypZxeBx6KeKzVMZTHI5Jqll55TofXbLleVHGs5O0wAGjXLHYvAAFiAQFOHxYYbPM7OA%2B9rtXPQhNpDZwLIWVTbmRWzWNw3zGwFiDtuuu61vCQe%2F8YhC43o7zg0USlTBT2QG4UaM2%2FkFFrYnXw3Ud%2F5KCRbsChzD3jRj2k8Bus0YsZztWPZG2hETJPIv4Jicjisy09cAm%2B2EvfbjJfygJ4FysrD0XKMdIwzS2FfFESMUiDf%2FE5ApARuUwmVmeGh4RWIbtJRpH0JF0CQI0RIHuzw6L0ilW%2BGPtlBhilVRu%2FFKj6ziisZXHrS9936de22857hh%2BWn4cOJ1OJ3BG3vGpRzruyHNJxet%2FeRy85Pb9psNGg%2F04sabupguy1HhdWYHuTu2%2BUs8%2Fabjw9TaSXo0i%2BDwnKgxfnZyKRw9KqprURhoVCzXxfyxxWIeHwJv13qz3Zr1%2Fbj37KiVzRiNiob7rtx3Pd%2FzWjXcctjqh7zWCwDv1jo9cN3RdOzemTal6BW%2Fb6nsWt%2Fqzm9bRp%2FY0SL6cqAv3%2Fizo3blX6o7f9kh%2B%2BTk46n6j6fd%2BkN%2B%2Fx%2BvfqlDqBP0KAAA%3D)
<!-- paste the links from "Copy Markdown" here -->
<!-- REQUIRED: at last one test with domain apex and one test with subdomain (host set). EXCEPTION: if hostRequired=true, apex test is not required.
<!-- paste multiple links if more test conducted. At least 1 per template file included in the PR -->
