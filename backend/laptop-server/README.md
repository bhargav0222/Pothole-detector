# Private Wi-Fi Laptop Server

This server is for testing the phone on the same Wi-Fi as this laptop. It stores users, reports, GPS, motion metadata, and uploaded photos/videos locally in SQLite.

It deliberately does not run AI inference yet. Every upload is saved with `pending` status until the trained YOLOv12s model is installed.

## Start

```powershell
cd backend/laptop-server
powershell -ExecutionPolicy Bypass -File .\run.ps1
```

With the current laptop Wi-Fi address, the mobile API address is:

```text
http://192.168.100.5:4000/api/v1
```

Keep both devices on the same Wi-Fi. This is private-network HTTP only; it is not an internet-facing production server.

## Test account

```text
Mobile: 9999999999
Password: Citizen@123
```

## Stored data

- SQLite database: `data/pothole-reporter.sqlite`
- Uploaded media: `uploads/`

Back these two locations up before changing laptops. The production migration will replace this server with Express + PostgreSQL/S3 but preserve the mobile API paths.
