# Project Relationships

`mobile` and `frontend` are clients of `backend`. `backend` owns authentication, reports, storage coordination, database writes, and admin workflows. `backend/ai` is the local inference dependency. `backend/ai_server` is a separate HTTP inference process. `backend/aws-*` and `transferable_to_aws_server` package related deployment snapshots and should not be assumed live. `final_paper_latex`, reports, runs, and root paper files are research/publication artifacts, not runtime dependencies.
