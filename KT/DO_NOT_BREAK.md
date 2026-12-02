# Do Not Break

- Do not overwrite or rename the current hashed model without preserving a versioned copy and manifest.
- Do not silently merge one-class, two-class, and three-class evaluation results.
- Do not change label order: `pothole`, `crack`, `unpaved_or_heavy_damage`.
- Do not expose the AI service or webhook without API-key/network protection.
- Do not remove PostGIS geometry or change coordinate order.
- Do not remove offline evidence queue behavior.
- Do not treat heuristic severity as measured physical depth.
- Do not commit secrets, development fallback credentials, uploads, or database dumps.
- Do not edit historical experiment outputs to make them agree with a paper.
