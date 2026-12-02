# AWS Main API Package

This folder packages the existing Express API for AWS EC2. It is separate from the private Wi-Fi laptop server.

## Package the source

```powershell
powershell -ExecutionPolicy Bypass -File .\package_for_aws.ps1
```

The resulting `release` folder contains only Node source, Prisma schema, lockfile, and PM2 settings. It intentionally excludes local uploads, SQLite data, models, and `node_modules`.

## EC2 runtime

1. Copy `release` to `/opt/pothole-api`.
2. Copy `.env.example` to `/opt/pothole-api/.env` and add the real AWS RDS/S3 values.
3. Run `npm ci`, `npx prisma generate`, `npm run build`, then `npx prisma migrate deploy`.
4. Run `pm2 start ecosystem.config.cjs`.

Before production video uploads, update the mobile upload path to use private S3 signed/multipart uploads rather than the local-disk `uploads` route. This folder is deployment packaging, not a separate copy of the Express application.
