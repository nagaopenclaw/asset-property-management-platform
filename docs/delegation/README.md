# Delegation Notes

Preferred runtime payloads:
- `sml-auto-0001-core-leasing.json`
- `sml-auto-0002-finance.json`
- `sml-auto-0003-automation.json`
- `sml-thai-rent-finder-copy-template.json`

Reason:
- large monolithic generation requests were unstable on the current SML Gateway routing stack
- smaller artifact-specific payloads are more reliable and easier to validate

Raw files:
- `0001_core_leasing.raw.txt`
- `0002_finance.raw.txt`
- `0003_automation.raw.txt`

These raw files are historical gateway outputs from an early split-generation attempt. They are reference artifacts only, not the canonical schema. The canonical baseline is the hand-hardened SQL in `db/migrations/` and `db/seeds/`.
