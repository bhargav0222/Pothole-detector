# Database

Prisma targets PostgreSQL with PostGIS. Models are `User`, `PasswordResetToken`, `Pothole`, `RoadIssue`, `Tender`, and `AdministrativeArea`. Spatial fields use `geometry(Point, 4326)` for report/issue locations; administrative boundaries are JSON.

Enums: `Role`, `ThemePreference`, `ReportStatus`, `TenderStatus`, `RoadIssueStatus`, and `DeduplicationState`. A `Pothole` belongs to a reporter and may reference a canonical `RoadIssue`; a road issue aggregates reports and AI analysis; tenders aggregate block-level verified potholes.

The schema file is authoritative. Do not infer current row counts from source files or paper tables.
