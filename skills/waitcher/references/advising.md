# Advising: propose monitoring, review monitoring

Modes: **Advise** when there is no `waitcher.json` or the user asks what to monitor. **Review** when `waitcher.json` exists or the user asks to review monitoring (`/waitcher review`, `$waitcher review`). **Optimize from history** (last section) tunes existing monitors. All end in decisions for the user and none writes, deploys, pauses or deletes anything by itself.

A proposal is advice. Write `waitcher.json`, tests or `MONITORING.md` only after the user approved the proposal, as approved (including their edits and cuts).

## Advise

1. **Current state.** Before proposing, read what exists as far as the session allows: `waitcher doctor`, `waitcher monitor list`, `waitcher alert channel list`, `waitcher alert policy list`. Compare the repository with the running monitors and prefer extending one over adding a duplicate. A read that fails or is not allowed (not signed in, no permission) is `unknown`, not empty: say so, finish the local part and name the missing evidence.
2. **Allowance.** Run `waitcher doctor`. Signed in, read its `allowance`: `monitors.left`, `scripts.left`, `scripts.dailyRuns.left`, the minimum intervals (`checks.minInterval`, `scripts.minInterval`, `visual.minInterval`), `monitorTypes`, `secondRegion` and `alerts`. Not signed in: size the proposal for the free Starter plan (10 monitors, checks every 30 minutes or slower, 1 API, browser or visual monitor every 2 hours or slower, 12 script runs a day) and say it will be refitted after the user runs `waitcher auth login`. When only script slots are full, still propose useful simple checks. If no monitor slots remain, review existing monitors before proposing replacements. Missing usage is unknown.
3. **Inventory.** Read the repository, without network calls beyond what it names, and list what it deploys. Every row cites the file (and line) that proves it; mark anything you inferred as `guess`. Cover:
   - deployed origins per environment (deploy config, DNS and proxy files, README, CI);
   - user journeys: sign-in, sign-up, checkout or payment, and the one action the product exists for;
   - HTTP APIs and health endpoints, with what a correct answer contains;
   - scheduled and background jobs (cron, queues, backups, workers) with their period: heartbeat candidates;
   - TLS certificates, DNS records that must keep their values, TCP services (database, mail, SSH);
   - remote MCP servers and AI endpoints the product ships;
   - downloads and machine-read files (install manifests, feeds, `llms.txt`, sitemaps);
   - third-party services whose outage breaks a journey (auth, payments, email), marked as not the user's;
   - existing E2E tests that already express a journey, and the test accounts or seed data they use;
   - what you looked for and could not find (no production URL, no test account).
   The inventory reports what exists and proposes nothing. You may hand this list to a read-only helper agent as its brief; before using its answer, open two or three of the files it cites.
4. **Ask** at most three questions the repository cannot answer: which failure costs most (money, data, trust), how fast the user must hear about it, who must be told and by which channel (skip what `alert channel list` and `alert policy list` already answer), whether a test account exists for journeys behind sign-in.
5. **Rank** by cost of failure and by how silently it fails. A page that returns 500 is loud and found fast. A checkout that renders but cannot pay, a backup that stopped, a certificate ten days from expiry, an install manifest that serves the wrong version are silent: rank them higher than their traffic suggests.
6. **Fit to the allowance.** Use the cheapest type that catches the failure: `http` with a content assertion before `api`, `api` before `browser`, `certificate` for TLS, `heartbeat` for anything that runs on a timer, `dns` and `tcp` for records and ports, `mcp` for a remote MCP server (handshake and tool list; a tool call only if it reads), `ai` with rules on the answer before graded checks. API, browser and visual monitors are scarce (`scripts.left`, `scripts.dailyRuns.left`): spend them on the top-ranked journey, and on Starter prefer one browser journey over a visual check unless the look is what fails, and list the script monitor you did not choose under `notCovered`. Never propose an interval below the plan's minimum. Never propose a check that writes, buys or sends anything real: for checkout or payment stop before the charge (open the product, the cart or the first valid step), and list the payment stage under `notCovered` as not verified. Leave out what is cheap to lose and loud when broken. Every surface in the inventory ends up either proposed or in `notCovered` with a reason. When the best set does not fit, propose the set that fits and list the rest under `notCovered` with what would make room (a larger plan by name, or a monitor the user could delete); never suggest switching accounts.
7. **Detection time and alerts.** For each row compute the time to detect a continuous outage: with interval T and `failureThreshold` N (the type's default is in `monitor init`), detection takes about (N-1)T to NT plus run and confirmation time. Show a range, never an SLA; at threshold 2 and minimum intervals that is roughly 30 to 60 minutes for HTTP and 2 to 4 hours for browser. Resolve the route per monitor the way the server does (a rule scoped to the monitor, else its project or environment, else the account rule): a project rule that lists only `recovered` means no incident alert for that monitor even when an account default exists. For each row show events, channels, who else the rule covers (other environments and monitors) and whether the channel is verified, each marked `proposed` or `read from the account`. Never state that email or any channel is the default unless a read showed it. Never change an account-wide rule; propose a rule scoped to this project and environment on existing channels, with its impact.
8. **Present and stop.** Show the proposal as a table: rank, what fails and what it costs, key, type, target, interval, main assertions, what it needs (secrets, test account, runtime install), and its share of the allowance. Then the `notCovered` list with reasons, the questions, and the totals against the allowance. Wait for the user to approve, edit or cut.
9. **Write.** After approval: `waitcher config init` (or edit the existing file) with one entry per approved row and its `key`; tests for script rows as in [authoring](authoring.md), reusing the existing E2E test the row names. If the user agrees, write `MONITORING.md` next to `waitcher.json`: the approved table and the `notCovered` list with reasons, so a later review does not raise accepted gaps again. Then validate, plan, apply paused and verify alerts as in [deploy](deploy.md#verified-setup): nothing is sent or activated without consent.

Keep the proposal in the conversation in this shape, so the write step is mechanical (it is a convention for you, not a file the CLI reads):

```json
{
  "mode": "advise",
  "allowance": { "plan": "starter", "monitorsLeft": 10, "scriptMonitorsLeft": 1, "scriptRunsLeft": 12 },
  "inventory": [
    { "id": "checkout", "kind": "journey", "what": "Reach the order review step", "evidence": ["src/routes/checkout.ts:41", "e2e/checkout.spec.ts"] }
  ],
  "proposed": [
    {
      "rank": 1, "surface": "checkout", "failure": "Customers cannot reach the order review step", "cost": "high",
      "key": "checkout", "type": "browser", "target": "/checkout", "interval": 7200,
      "assertions": ["order summary and total visible before payment"], "secondRegion": null, "alert": { "events": ["incident", "recovered"], "channel": "from alert channel list, or proposed", "source": "proposed", "detectsWithin": "2-4 hours at threshold 2, plus execution" },
      "needs": ["secret CHECK_SHOP_PASSWORD", "waitcher runtime install --browser"],
      "uses": { "monitors": 1, "scriptMonitors": 1, "scriptRunsPerDay": 12 }, "reuses": "e2e/checkout.spec.ts"
    }
  ],
  "notCovered": [
    { "surface": "payment", "reason": "needs-credentials", "detail": "A purchase needs an approved sandbox" },
    { "surface": "search", "reason": "allowance", "detail": "Would be a second script monitor", "unlockedBy": "pro" }
  ],
  "questions": ["Is there a test account for checkout?"],
  "totals": { "monitors": 1, "scriptMonitors": 1, "scriptRunsPerDay": 12 }
}
```

`kind`: origin, journey, api, job, certificate, dns, tcp, mcp, ai, download, dependency. `cost`: high, medium, low. `notCovered[].reason`: allowance, not-observable, needs-credentials, third-party, low-cost-of-failure, local-only, user-declined. `secondRegion` applies to http and certificate checks when doctor's `allowance.secondRegion` is true: `null` keeps the default, `false` opts out.

## Review

1. Run `waitcher doctor` (allowance, alerts reach, pending plan changes), `waitcher monitor list` and `waitcher report daily`.
2. Run the advise inventory, then compare it with `waitcher.json` and `MONITORING.md`.
3. Report findings in this order, each with its evidence and one proposed decision:
   - **silent**: running monitors that notify nobody (doctor's `alerts` check);
   - **gaps**: surfaces with no monitor and no recorded reason, and surfaces added since `waitcher.json` last changed (`git log` on their paths);
   - **weak**: checks that pass while the product is broken: status only on a page that renders errors as 200, `HEAD` on an API, a browser test that never asserts the outcome;
   - **noisy**: monitors in `report daily` items, or flapping or losing coverage in `recent`. First decide whether the product, the test or the execution (runner, probe) is at fault: a daily item can be a real incident or lost coverage, not noise. Propose a threshold, timeout or assertion change from the history, with the detection delay it adds, never a removal to get green;
   - **idle**: monitors paused with no run in 14 days, heartbeats that never received a signal, monitors outside `waitcher.json`; paused monitors still count toward the plan, so propose resume, delete or adopt as the user's choice;
   - **stale**: monitors whose target path or test no longer exists in the repository;
   - **allowance**: unused script monitors a ranked gap could take, schedules close to `scripts.dailyRuns.limit`.
4. Review changes nothing. The user picks; each change goes through `deploy plan` and `deploy apply` as usual.

## Optimize from history

For a noisy, slow, costly or drifting monitor base every proposal on numbers: `waitcher monitor history --id ID` (13 months of daily runs, failures, p50 and p95), `waitcher monitor drift --id ID`, `waitcher incident list` and `incident evidence`, `waitcher report history`. State the sample (days, runs) and what it cannot show.

- Failures that matched real incidents: the check works. Do not loosen it; fix the product or add the missing assertion.
- Failures with no incident, different each time: propose a timeout from p95 plus margin, a higher `failureThreshold` or a sturdier assertion, and show detection time before and after.
- Slow drift: compare the day it began with `git log` and `waitcher deployment list`; the cause stays a hypothesis.
- Unused cost: a longer interval or fewer monitors, with what stops being detected.
- Never lower coverage silently or raise a limit. Each change goes through `deploy plan` and `deploy apply` as its own decision.
