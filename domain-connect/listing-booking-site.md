# Description

Storage Network hosts booking sites for tote rental businesses. This template points one address on a business's domain (such as `www` or `book`) at its booking site, with a single CNAME.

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

[Test storage-network.app/booking-site example.com/www](https://domainconnect.paulonet.eu/dc/free/templateedit?token=H4sIAOk%2BLWsC%2F%2BVTbU%2FbMBD%2BK5YltE00IW36QiNNGgy0TWOoK4wPQ1XkxtdgmtjBdpp1Vf%2F7zgmFljH4AfuUnO957uW5uxW1kBcZs0CjFS20WggO%2BgunETVWaZaCJ8FWSs99VhS09QA5ZzlS6EUDIucNCAEG9EIkUIeYKjUXMvWMwPgPrnvqceMk984FaCOUpFG7RTOVqh86Q9CNtYWJDg6eKebAobynjkKmGIyDSbQobB2QjpSQ1hAlgTDONRj3TxjRIC3LyLQ0QuLjG0O4ypmQ5G1VVS3iqvd9%2Fx1hlgjkP%2BmVTJ80wLRg0wxOdnLvOe9eROwNbCeSqIEr4nmRzVImx5lK5jSascxA8zIqp19heVKX%2BM%2F5OOAYuNCQ2FegN8rYMdyViMVhWV1iHqQpzQ2NrlfULgs3p4%2FnR99O7%2BFofnBLUAt6qR7685%2FPYC3OMOwHwXqybtHfOID4McEEx7QpEH4x3ELwE5U%2FZsIhoJFqVRax2FAKpllu3LJuyNc77MmGfl3z0azHg6apQZ5VFgx19YhUKg2xwS%2BzpYaNBnmZWRGzij0%2B8STGjrIllm%2FQi%2BH%2B1kc2a91UzZllTvitnK9p1KIxT1xjwp0O6%2FV5EM6GXmc2SLxu2O55wyDEv24Y9gbh9HCWDLbO8YWLfeEgd4TGxcR7EMyd3VFWsaWh6%2FWkhaL%2FL726ZWEL4DFzyE7Q6XvtjtfpXrZ7Ufcw6g38YBiGw95%2BEERB4PoBY5vuV7hP25tEx7fL%2FPMguK3yi7OfoyT4dDXK0pOuHor9%2BferMzVe3JnwtJrn%2FcP3dP0HvNNVF4cFAAA%3D)

`hostRequired` is true, so there is no apex test.
<!-- paste the links from "Copy Markdown" here -->
<!-- REQUIRED: at last one test with domain apex and one test with subdomain (host set). EXCEPTION: if hostRequired=true, apex test is not required.
<!-- paste multiple links if more test conducted. At least 1 per template file included in the PR -->
