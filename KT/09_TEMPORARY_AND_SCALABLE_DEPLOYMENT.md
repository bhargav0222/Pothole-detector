# Temporary Mobile Deployment And Full-Scale Plan

Audit date: 2026-09-06. This document separates the immediate demonstration path from the future public-scale architecture.

## A. Temporary path: Elastic IP test deployment

This path is for controlled APK testing only. It uses HTTP and must not be presented as a secure public production deployment.

### AWS friend checklist

1. Keep the API EC2 Elastic IP fixed at `32.199.22.201`.
2. Ensure Express listens on `0.0.0.0:4000`, not only `localhost`.
3. Allow TCP `4000` in the API EC2 security group for the test period.
4. If Ubuntu firewall is enabled, allow TCP `4000` there too.
5. Confirm the API process is running and check:

```bash
sudo ss -lntp | grep 4000
curl http://127.0.0.1:4000/api/health
```

6. Confirm the private AI service:

```bash
curl http://172.31.26.131:8001/api/v1/health
```

7. Confirm RDS migrations are applied:

```bash
npx prisma migrate deploy
```

8. Restart the API after deployment and watch logs during a mobile request.
9. Keep ports `8001` and `5432` private.

### Owner checklist

1. Install the latest APK at `mobile/android/app/build/outputs/apk/release/app-release.apk`.
2. On the same phone, open `http://32.199.22.201:4000/api/health` in a browser.
3. If health fails, report the failure to the AWS friend; do not rebuild the app yet.
4. If health succeeds, test registration, login, image upload, report creation, AI validation, personal reports, and map loading.
5. Test single-device login by signing in on two devices with the same account.

The APK configuration is:

```env
EXPO_PUBLIC_API_URL=http://32.199.22.201:4000/api/v1
```

### Temporary-path limitations

- HTTP is not appropriate for sensitive public traffic.
- One API EC2 and one AI service can become a bottleneck.
- There is no demonstrated 1,000-device capacity until a load test is completed.
- AWS public IPv4 and infrastructure usage are billable; “free forever” is not guaranteed.

## B. Full scalable production architecture

```text
Mobile APK
   |
HTTPS :443
   |
AWS WAF -> Application Load Balancer
             |
      Auto Scaling API instances
             |
      RDS Proxy -> RDS PostgreSQL/PostGIS
             |
       S3 presigned uploads
             |
       SQS AI job queue
             |
  Auto-scaled private AI workers
             |
        Results/status store
```

### API tier

- Put the API behind an Application Load Balancer.
- Use HTTPS on port `443` with a managed certificate.
- Run at least two stateless API instances in separate availability zones.
- Move uploads directly to S3; do not stream large videos through API disk.
- Store secrets in AWS Secrets Manager or SSM Parameter Store.
- Use health checks and automatic replacement through an Auto Scaling Group.

### Database tier

- Use RDS PostgreSQL with PostGIS in private subnets.
- Use Multi-AZ for failover.
- Add RDS Proxy or a controlled connection pool to avoid connection exhaustion.
- Keep spatial indexes and migration history under version control.
- Configure automated backups and a tested restore procedure.
- Add read replicas only when read load requires them.

### AI tier

- Keep AI workers private; never expose port `8001` publicly.
- Put inference jobs on SQS instead of making every API request wait for the model.
- Store job status and results in the database.
- Scale worker count according to queue depth and GPU/CPU utilization.
- Keep the model version and SHA-256 in every result.
- Use a timeout, retry limit, and dead-letter queue for failed jobs.

### Data isolation

- Keep every report linked to the authenticated `reporter_id`.
- Filter citizen report queries by the authenticated user ID.
- Restrict admin queries by role middleware.
- Keep `session_version` validation enabled for one active device session.
- Road-issue deduplication may aggregate evidence from several users for the same physical location, but it must not change report ownership.

### Operations and security

- Use CloudWatch logs, metrics, alarms, and API access monitoring.
- Add WAF rules, rate limiting, request-size limits, and structured error logging.
- Use least-privilege IAM roles for EC2, S3, and deployment services.
- Patch operating systems and dependencies on a scheduled basis.
- Use CI/CD with migrations and health checks before traffic is switched.
- Load-test with realistic image uploads and AI queue behavior before claiming capacity.

## C. Scale validation plan

Run staged tests with 10, 50, 100, 500, and 1,000 virtual users. Measure:

- Login success rate and latency
- API p50/p95/p99 latency
- Upload success rate and S3 latency
- Report creation latency
- AI queue wait time and processing time
- RDS CPU, memory, connections, and lock waits
- API CPU, memory, restarts, and error rate
- Number of lost, duplicated, or cross-user-visible reports

Define acceptance targets before testing. A useful starting point is zero cross-user data exposure, zero lost accepted uploads, HTTP 5xx below 1%, and an agreed p95 latency target for each workflow.

## D. Migration sequence

1. Stabilize the temporary single-EC2 path and collect logs.
2. Register a domain and configure HTTPS.
3. Put the API behind an ALB and deploy two API instances.
4. Move secrets to managed secret storage.
5. Confirm RDS backups, Multi-AZ, and connection pooling.
6. Move AI calls to SQS-backed private workers.
7. Run staged load tests and fix bottlenecks.
8. Change `EXPO_PUBLIC_API_URL` to the HTTPS API URL and rebuild the APK.
9. Perform a two-device data-isolation test and a failure-recovery test.

## Faculty explanation

The temporary deployment validates end-to-end functionality through a fixed AWS API endpoint. The scalable design separates concerns: the load balancer distributes API traffic, RDS provides durable spatial data, S3 handles media independently of API compute, and an asynchronous queue allows AI workers to scale with demand. Authentication and user-scoped queries preserve data isolation while spatial deduplication combines only evidence belonging to the same physical road issue.
