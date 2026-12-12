# Customer-side metric collector (Docker, any pip requirement)

Use this when the number must be measured on the customer's own infrastructure or needs Python packages the managed runner does not have. It feeds an existing metric monitor (heartbeat with `heartbeat.metric`, see `monitor init --type heartbeat --template metric`). Waitcher never runs this code.

## Steps

1. `waitcher collector init --output DIR` scaffolds `Dockerfile`, `collector.py`, `requirements.txt`, `.dockerignore` (allowlist) and `run.mjs`. It refuses to overwrite existing files and prints `next` commands as JSON.
2. Edit `collect()` in `collector.py` to return one finite number in the monitor's unit. List pinned pip packages in `requirements.txt`. Add apt build tools to the Dockerfile only if a package compiles.
3. `docker build -t waitcher-collector DIR`, then the offline check: `docker run --rm --network none --read-only --tmpfs /tmp waitcher-collector --test`. It runs the fixture path (`WAITCHER_COLLECTOR_TEST=1`; keep the scaffold's `if` branch in `collect()` that returns a fixed number without network or credentials) and sends nothing.
4. Reuse an existing push credential. If the owner requests issuance or rotation, the old token is revoked. Save the new one outside the build directory with `waitcher heartbeat credential --id ID --expected-revision N --output PRIVATE_FILE`, then `chmod 600`. Keep the monitor paused while testing; paused readings are tests.
5. Run: `docker run --rm --read-only --tmpfs /tmp --user "$(id -u):$(id -g)" -v /absolute/path/to/PRIVATE_FILE:/run/secrets/waitcher_token:ro -e WAITCHER_UNIT=UNIT waitcher-collector`. `--user` is needed because the CLI requires a mode 600 file that only its owner can read.
6. Repeat runs: schedule that command at the monitor interval (cron, Kubernetes CronJob, ECS scheduled task; best, since the platform restarts failures), or set `WAITCHER_INTERVAL_SECONDS` (a divisor of 86400 between 3600 and 86400) to loop inside the container. Active monitors take one reading per UTC period; a retry of the same run is not counted twice.

## Rules

- The token reaches the CLI only as a mounted file. The collector runs as the same user and can read this file. Trust the program and all dependencies. The collector gets a minimal environment (PATH, HOME, `COLLECT_*`, TZ). Pass the collector's own settings as `COLLECT_*` variables or mounted files; never put secrets in arguments or the image.
- Output is bounded and generic: the runner logs only success, "collector failed", "collector timed out" or "push failed". Collector stderr is hidden unless `WAITCHER_COLLECTOR_STDERR=1` (debugging only; it may print secrets).
- Limits: collector run 1 to 900 s (`WAITCHER_COLLECT_SECONDS`, default 60), push 30 s with 3 attempts. The server's answer is never executed or parsed.
- Never print or commit the token file, `.env` files or cloud credentials. `.dockerignore` allows only the five scaffold files.
- Exit codes: 0 ok, 1 collector or push failed, 2 bad configuration.
