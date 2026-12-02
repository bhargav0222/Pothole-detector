# Technical Debt

- Duplicate local/AWS backend and AI packages can drift.
- Model provenance, dataset license, and a single canonical evaluation manifest are incomplete.
- Git history is unavailable in the current repository state.
- Production deployment state is not verifiable locally.
- Legacy local validation makes a binary verified/rejected decision and may not persist all AI details.
- Dataset artifacts include mixed annotation history and class/split variants.
- Automated tests and end-to-end AI integration checks should be expanded before release.
