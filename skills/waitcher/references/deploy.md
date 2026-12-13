# Repository deploys

Read when the user keeps monitors in a repository with `waitcher.json`. The core workflow is in SKILL.md; this file holds the details. `waitcher doctor` confirms that the server supports deploys.

## The file

```json
{
  "schemaVersion": 1,
  "project": "Shop",
  "environments": {
    "production": { "baseUrl": "https://shop.example" },
    "staging": { "baseUrl": "https://staging.shop.example" }
  },
  "defaults": { "interval": 1800, "timeout": 15 },
  "monitors": [
    { "key": "home", "type": "http", "path": "/", "settings": { "contains": "Shop" } },
    { "key": "tls", "type": "certificate" },
    { "key": "checkout", "type": "browser", "entry": "monitoring/checkout.e2e.ts", "timeout": 45 },
    { "key": "orders-api", "type": "api", "entry": "monitoring/orders.e2e.ts",
      "settings": { "envNames": ["CHECK_ORDERS_TOKEN"] } },
    { "key": "nightly-export", "type": "heartbeat", "environments": ["production"],
      "heartbeat": { "graceSeconds": 300, "completionSeconds": 900 } }
  ]
}
```

- `config init` starts with two example monitors (`home`: HTTP 200 on `/`; `tls`: certificate expiry). Keep, change or remove them.
- Environment names match case-insensitively: `production` in the file is the project's default `Production` environment.
- HTTP `settings`: `method`, `expectedStatus`, `contains`, `jsonPath` with `jsonValue` (both or neither; `monitor validate`, `config validate` and the server refuse one alone), `maxLatency` (ms), `requireHttps` (fails unless redirects end on an `https:` URL; personal accounts may then use an `http://` target, so it checks the HTTP to HTTPS upgrade), `headers`, `body`; certificates: `certificateMinDays` (default 14). `waitcher monitor init --type TYPE --file x.json` writes a complete example of any type.
- A 30-minute interval suits HTTP, certificate and browser checks alike; certificates rarely need more often. Personal accounts follow their plan: checks every 30 minutes on starter, 5 on pro and 1 on business at the shortest; script monitors have a count, a shortest interval and runs a day that the running schedules must fit together (starter: one, every 2 hours or slower). Read `limits.minInterval` and `limits.isolatedScripts` in `system capabilities` before planning.
- Entries are ordinary monitor definitions plus `key`, optional `environments` and optional `path` (resolved against `baseUrl`). Script and certificate targets default to `baseUrl`; heartbeats use the key as their label.
- Never set `enabled`, `script`, `scriptFile`, `schemaVersion`, `context` or `demo` in entries.
- Script tests read `process.env.TARGET_URL` (API) or call `app.open("/")` (browser), so one test serves every environment.
- The directory holding `waitcher.json` must have `e2e`, `@e2e-dev/web` (browser) and `esbuild` installed at the exact versions `waitcher runtime install` prints; `waitcher runtime install` sets them up and keeps the project's generation (ask before `--yes`); `waitcher runtime upgrade` moves the project and, through its deploys, its checks to another generation (see Runtime upgrades in the skill, [runtime updates](https://waitcher.dev/docs/runtime)). Do not let dependency bots move these three packages. Tests can import project files, JSON and Node builtins. CLI 0.2.48 also bundles reviewed pure JS packages from installed node_modules. Declare exact package-lock.json versions on each repository API/browser entry, e.g. `"dependencies":{"npm":{"ms":"2.1.3"}}`. Include transitive imports, at most 20 names. Avoid native modules, install hooks and links. Review dependency code before giving it secrets. A built script must fit 50,000 characters.

## Plan and apply

- `config validate --env NAME --verify [--key KEY]` runs that environment's api, browser, http, certificate, tcp, dns and mcp entries locally without an account; `notVerified` lists visual and heartbeat entries, which run only hosted. `deploy plan --env NAME [--verify]` changes nothing. `changes` lists `create` (with `review`: resolved target, interval, timeout and checks), `adopt`, `update` (with `fields`), `unchanged`, `delete`, `orphaned` and `invalid` per key. An `--env` the file does not declare, or one at a local address, is refused before any request. In an environment at a local address, tcp, dns and mcp entries are local-run only: hosted ones never reach a private address, even for the password administrator, and `config validate --verify` notes them.
- `deploy apply --env NAME --based-on BASED_ON` applies the whole environment or nothing. `ok:false` exits 2 and writes nothing. A stale `--based-on` is `CONFLICT`: plan again and show the new plan.
- The repository owns definitions; the server owns pause and resume. Managed monitors refuse edits through `monitor apply` or the web (`MANAGED_BY_CONFIG`); change the file instead.
- Undeclared monitors stay as `orphaned` warnings. `--prune` deletes them and their history; use it only with the user's consent.
- Deploy versions come from the Git commit (`-dirty` when `waitcher.json` has uncommitted changes). A configuration deploy is not a product release: runs show `context.deployment` only for markers recorded with `waitcher deployment record`.
- `--smoke` runs each created, adopted or updated monitor once on the server after apply. A failed smoke leaves the deploy applied and exits 4; follow `next` to `run diagnose`. On a personal account only the first monitor's smoke starts (one manual run per 10 minutes, a limit deploys share); the rest are `skipped` with the retry time, which is not a failure. Each smoke entry has `status` and `outcome` (`passed`, `failed` or `unknown`, as `run wait` prints it). A smoke still running at `--timeout` is `timeout` (exit 5, like `wait_timeout`) and one whose result could not be read is `unknown` without `coverage` (exit 1): follow both with `run wait --id RUN_ID`, never start them again.
- A plan or apply refused only for the plan's monitor allowance exits 6 (`QUOTA_EXCEEDED`). The allowance counts every monitor, paused ones and monitors outside this file included, so pausing frees no room for a new monitor and `--prune` (which deletes only undeclared monitors of this file) rarely helps: ask the user which monitors to delete, or whether to move to a larger plan. Pausing frees room only for resuming: resuming a paused monitor is refused while the plan's running count is full. A move to a smaller plan pauses what it does not allow, never deletes it; `waitcher account activity` (`billing.monitors_paused`) names each one with its reason: `interval` (slow it down to resume), `grading` (a graded AI check on Starter: remove its grading), `count`, `agent` (over the plan's agent checks), `script` or `runs`.
- A smoke run that lost coverage (a probe, runner or queue reason in `coverage`) is `unknown`, exits 1 and opens no incident: it says nothing about the target; follow its `next`: a transient reason is run again (`run start --id MONITOR_ID --wait`), a configuration or budget reason is fixed first (`waitcher explain` its coverage reason, `rerunNow`); `run wait` and `run start --wait` report such a run as `outcome: "unknown"` the same way.
- Ctrl-C during `deploy apply` leaves its outcome unknown: the error's `next` is `deploy plan` for the same environment, which shows whether it was applied ("Nothing to apply").
- `secret set` refuses an environment at a local address and an empty value before any request: local runs read `CHECK_*` values from the shell. A team member cannot set secrets; the plan's `next` names the secrets for an owner or admin to set.
- Heartbeats: after apply, create the credential (`heartbeat credential`), install it in the job and send a test event while the monitor is paused; paused events are recorded as tests (`test_running`, `test_passed`, `test_failed`) and start no timing; the 20 newest test runs are kept, and an event for an older test `runId` is refused with a 409 saying it was not recorded, so give every run a new `runId`. `heartbeat status` shows `state` and `nextExpectedAt: null` while paused. Then `monitor resume`.

## Secrets

Scripts list `CHECK_*` names in `settings.envNames`. Values live per project environment on the server:

```sh
printf %s "$VALUE" | waitcher secret set --env staging --name CHECK_ORDERS_TOKEN --value-stdin
waitcher secret list --env staging
```

In Windows PowerShell pipe the same way: `$env:VALUE | waitcher secret set --env staging --name CHECK_ORDERS_TOKEN --value-stdin` (the trailing newline is dropped).

Ask the user for each value, or tell them the command to run themselves. Never echo, log or commit it. A plan reports `SECRET_MISSING` with the missing names. `--verify` runs with your local environment, so set the same `CHECK_*` variables in the shell (bash: `export CHECK_NAME=...`, PowerShell: `$env:CHECK_NAME = "..."`, CMD: `set CHECK_NAME=...`; never in files) or skip `--verify` for that monitor and rely on `--smoke`.

Listed values of at least 6 characters appear as `<secret:CHECK_NAME>` in reports, traces and logs; screenshots, video and transformed values are not masked. For a password or token typed into a page, prefer `fill(secrets.get("CHECK_NAME"))` (`import { secrets } from "e2e"`) over `process.env`: the value stays out of the test code and the run refuses `app.screenshot()` after that fill, so take screenshots before it or drop them. Read `process.env.CHECK_NAME` for values the script sends itself, such as API headers, and for any value shorter than 6 characters: the framework does not register those as secrets, so `secrets.get` of one stops the run with `SECRET_UNAVAILABLE` naming the variable and its length (never the value), and evidence shows it unmasked. Never log a value or assert on it.

## Adopting existing monitors

When a plan warns `ADOPTION_CANDIDATE`, an existing unmanaged monitor looks like the entry. Show it to the user (`waitcher monitor get --id ID`). If it is the same check, plan and apply with `--adopt KEY=MONITOR_ID`: it keeps its ID, history and pause state and takes the file's definition. Otherwise ignore the warning; apply creates a separate monitor.

## Rollback

`waitcher deploy list --project-id ID` shows deploys; `restorable:true` marks the latest 10 per environment. `waitcher deploy rollback --id DEPLOY_ID --dry-run` shows the plan, then run it with `--based-on`. Secrets are not rolled back. A rollback targets the deploy's project and environment by ID, even after a rename. A plan with `PROJECT_RENAMED` means `project` in waitcher.json is the old name of a renamed project: ask the user before changing it to the new name the message gives, then plan again; never work around it with a new project name. Tell the user to revert the repository too, or the next apply reintroduces the change.

## CI

`waitcher ci init [--env production] [--file waitcher.json]` writes `.github/workflows/waitcher.yml`: review pull requests, plan and apply on pushes to the main branch. It installs the CLI from the server with a checksum and signs in with the `WAITCHER_TOKEN` repository secret. Create that token with read and write permissions (add run for `--smoke`) and `"projectId"` set to the project's ID (from `deploy plan`'s `project.id`) using `waitcher token create`, so CI cannot touch other projects, and let the user store it with `gh secret set WAITCHER_TOKEN`. Signed in with a project token, read `authorization.projectName` from `waitcher auth status` and use it as `waitcher.json`'s `project` (`config init --project-name NAME`); such a token changes monitors only through `deploy apply`, so do not try `monitor apply`. Set the `WAITCHER_SERVER` repository variable for a non-default server. Pull requests run `ci changes` without signing in. Keep `release record` and `release verify` in the application deploy job after the new version goes live. Report the latest check per active monitor, including pending and lost coverage.

For review without deployment use `waitcher ci init --mode review`. A manual run on the default branch uses a read-only `WAITCHER_READ_TOKEN`. Use `waitcher ci audit --env production` locally for readiness and unmatched routes. Treat file hints for logs, metrics, tracing, errors and runbooks as leads. Ask for production evidence before claiming any of these work.

### Python entries

Use `waitcher runtime images` and check availability. Managed API entries accept `entry: "probe.py"` with `settings.image` set to `python-aws`, `gcp`, `azure` or `kubernetes`. Exit zero for success. For small pure Python packages, list reviewed portable wheel files by project-relative path with lowercase SHA-256 values in `dependencies.pip`. Pin all imports, up to 20 wheels within the 50,000 character generated script. Never run setup scripts. See [the guide](https://waitcher.dev/docs/runtime) for an example. Use a [customer collector](customer-collector.md) for a numeric check with arbitrary packages or a private target.

## Verified setup

A deploy that applied is not a working alert. After `deploy apply` (new monitors paused), establish each fact separately and report it by state: `unknown` (could not read), `none`, `proposed`, `configured`, `tested`, `confirmed`.

1. **Plan alerts.** `deploy plan` returns `alerts` per key: detection range (from interval and `failureThreshold`, before run and confirmation time), the rule that applies (monitor, then project, then account; the first rule found wins even when it lacks the event), the simulated `incident` and `recovered` reach (`notified`, `paused`, `nobody`) with its channels, and the `impact` on other environments and monitors. `effective: "simulated"` sends nothing. Show it with the changes. `alerts.read: false` or `alertsRead: false` means unknown, never "nobody" or "fine". A rule that covers `recovered` but not `incident` is `nobody` for failures: propose a monitor rule when a project spans environments, otherwise a reviewed project rule, show its `impact`, and never edit the account rule or another project's. Staging must not page the production on-call; check `impact.otherEnvironments`.
2. **Readiness.** `waitcher readiness --env NAME [--file waitcher.json]` is read only (it sends nothing, resumes nothing, runs nothing; exit 0 means a report, read `ready`). Per monitor `state` has `paused`, `hosted` (`none`, `passed`, `failed`, `no_measurement`, `running`, `unknown`), `route` and `channelTest` (`delivered`, `pending`, `failed`, `untested`, `unknown`), plus `blockers` and exact `next`. `ready` needs deployed and running, a passing hosted run on the current configuration, an incident route to an enabled channel and a successful latest test on at least one current routed channel. Different blockers need different steps: `PAUSED` (resume only with consent), `NO_HOSTED_RUN` (one smoke run, which on a personal account is one manual run per 10 minutes, so others stay `skipped`, not failed), `ROUTE_NOBODY`, `ROUTE_CHANNEL_DISABLED` (the user decides the rule), `CHANNEL_TEST_FAILED` (read `alert attempts`), `CHANNEL_UNKNOWN` or `ROUTE_UNKNOWN` (permission or read failure; team members ask an owner or admin). Never call a blocked setup ready.
3. **Channel test.** `waitcher alert channel test --id ID --yes` sends one real notification and runs no monitor. Ask first, naming the channel and where it lands, and send once per chosen channel. Then `alert deliveries` and `alert attempts --id DELIVERY_ID`. A provider success means accepted, not read; the test proves the channel, not the rule. Rerunning setup does not resend without new consent.
4. **Activation.** `monitor resume` (or `--activate-new`) only after the user agrees; then read the schedule and the first hosted result with `monitor list` and `monitor history --id ID`, and repeat `readiness`.
5. **Report** per key: hosted result, route, channel test, detection range, and the gaps (payment stage not covered, other environments, unread alerts).

Repeating setup on an unchanged state creates no duplicates, writes nothing and sends nothing: plan says "Nothing to apply", `readiness` only reads.

## Changes, previews and releases

For a pull request or branch run `waitcher ci changes --base origin/main` with the actual base branch, then read the full diff from the merge base. Separate uncommitted changes from the pull request. File hints can miss dependencies. List only the risks the diff touches (an API response changed under an unchanged 200, a route or selector a browser test uses, a cron period, an origin, a certificate or DNS file), name the monitor in `waitcher.json` that covers each and the missing or stale assertion. A diff with no such risk, such as styling, gets no remarks. Start with suggestions only; edit tests or `waitcher.json` after approval. On a preview, `deploy plan --env preview --verify` and local runs are fine; do not route a preview to production notifications and do not apply to production from a branch.

After the application itself deploys, record it: `waitcher release record --project-id ID --env NAME --revision SHA [--request-key KEY]` (project id from `deploy plan`'s `project.id`, SHA from the deployed commit, `--request-key` makes a retry the same record). It needs a token with write permission for that project, accepts no secrets, and makes the application deployment appear among the `changes` of an incident's evidence. A monitor configuration deploy (`deploy apply`) and an application release are separate events; a release near the first failure is a lead, never a proven cause. Add the command to the CI job that deploys the application, after the deploy succeeded.

## Runtime upgrades

Checks run on the runtime generation the project pins; only a deploy moves them. When the user asks to upgrade, doctor names a newer generation, or you see `RUNTIME_VERSION_ENDING` or `RUNTIME_VERSION_MISMATCH`: run `waitcher runtime upgrade` and repeat until `stage` is `current` (`--to ID` picks another supported generation). Each call reports one stage with `steps`. In `upgrade`, `changes[]` names what changed, the lines it may affect (`matches`) and a `fix`; `previews[]` shows how each hosted check did on the target. Before `--yes` (it installs packages and Chromium) show `install.steps` and wait for agreement. Fix the scripts, run `config validate --env NAME --verify`, show the diff, then plan and apply each environment the `deploy` stage lists. Checks made in the web app move with `waitcher runtime move --id MONITOR_ID` once their preview passed (`waitcher runtime trials` lists the command for each in `next`; the runtime mail's prompt starts there); so do visual checks of a `waitcher.json` with no api or browser entries, which pin no runtime (the `move` stage lists the commands, and a deploy keeps their generation). After a generation ends, checks that did not pass their preview are paused (`RUNTIME_ENDED`) until the project upgrades and deploys. Never upgrade unasked.
