# Jobs

Cron entry points. Each job is a protected route under `/api/jobs/*` that a Railway cron
service calls with `JOBS_SECRET`; see "Scheduled jobs" in `docs/loop-build-spec.md`.
Nothing is scheduled yet: jobs arrive with milestones 5, 9 and 10.
