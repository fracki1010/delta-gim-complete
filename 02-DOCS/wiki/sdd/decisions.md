# SDD decisions — delta-gim

Append-only log. Each entry records the date, the options considered, and the reason.

## 2026-12-07 — Product specs live in openspec/

- **Decision:** product specs (behaviour and acceptance) are written in `openspec/specs/` and changed in `openspec/changes/`. They are not written under `02-DOCS/wiki/sdd/specs/`.
- **Options considered:**
  1. `openspec/` as the spec home (chosen). It already holds 14 product specs and its CI rules.
  2. `02-DOCS/wiki/sdd/specs/` as the spec home, the rsc default. It would split the product specs across two trees.
- **Reason:** the owner confirmed the existing product specs are still valid. The constitution (principle 9) already names `openspec/` as the spec home.
- **Applies to:** the `specify` skill and any later phase. Read `openspec/config.yaml` for the conventions. Use Given/When/Then and RFC 2119 keywords.
