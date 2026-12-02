# Bug And Fix Log

Only evidenced items are listed here.

- Training log reports duplicate labels removed for one image; investigate the source annotation if reproducing the run.
- Training log reports mixed segment/box annotations; the run used boxes and removed segments. Keep detect and segment datasets separate in future runs.
- Map directory lookup has a documented development fallback to Nominatim when the administrative directory is unavailable.
- Mobile authentication contains a development-only fallback when API configuration is absent; ensure production builds provide the API URL.
- Local and AWS code paths are duplicated variants; changes must be versioned across both or explicitly documented as variant-specific.

No unsupported claim of a production bug fix is made here.
