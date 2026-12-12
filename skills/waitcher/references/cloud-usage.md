# Hosted cloud usage and cost monitors

Turnkey hosted checks of a cloud bill, with no collector on the user's side: `waitcher monitor init --template cloudflare-usage|aws-cost|gcp-cost|azure-cost --file monitoring/NAME.monitor.json` (CLI 0.2.48) writes a paused `api` monitor and its script. Waitcher schedules it every 6 hours, keeps the run history, opens an incident after two failed runs in a row and alerts. Provider credentials are write-only encrypted `CHECK_*` environment secrets. The scripts use only `fetch` and `node:crypto` (no provider CLI or SDK), call only fixed provider origins (the target, plus BigQuery or Azure Resource Manager for the two-step GCP and Azure reads) and never follow redirects.

| Template | Reads | Credential (least privilege) | Fails when |
| --- | --- | --- | --- |
| `cloudflare-usage` | Container memory, GiB-seconds per UTC day, billing usage API (v1, alpha) | `CHECK_CF_ACCOUNT_ID`, `CHECK_CF_BILLING_TOKEN`: an API token limited to Billing Read for one account | The newest completed day is above 2x the 7 day median and 250 GiB-s higher |
| `gcp-cost` | Daily `cost` (before credits) from the Cloud Billing export table in BigQuery, in the export's currency | `CHECK_GCP_SERVICE_ACCOUNT_KEY` (service account JSON key with BigQuery Data Viewer on the export dataset and Job User on its project), `CHECK_GCP_BILLING_TABLE` (`project.dataset.table`) | Newest completed day above 2x the 7 day median and 10 higher, or above `MAX` |
| `azure-cost` | Daily PreTaxCost (ActualCost) for one subscription, Cost Management Query API | `CHECK_AZURE_TENANT_ID`, `CHECK_AZURE_CLIENT_ID`, `CHECK_AZURE_CLIENT_SECRET` (app registration with only Cost Management Reader on the subscription), `CHECK_AZURE_SUBSCRIPTION_ID` | Same rule as GCP |
| `aws-cost` | Daily UnblendedCost in USD for the account, Cost Explorer `GetCostAndUsage` | `CHECK_AWS_ACCESS_KEY_ID`, `CHECK_AWS_SECRET_ACCESS_KEY`: an IAM user whose only permission is `ce:GetCostAndUsage` | Yesterday is above 2x the 7 day median and 10 USD higher, or above `MAX_USD` when set |

Thresholds are constants at the top of the script: edit them for the user's account. Do not change `target`: the script refuses any other origin except a loopback `http://` one, which only `run local` reaches.

## Steps

1. Run `monitor init --template ...` and show the user its `next`.
2. Ask the user to create the credential above and store each value with `waitcher secret set --env ENV --name NAME --value-stdin` (or `--value-file PRIVATE_FILE`). Never read, print, echo or pass a value as an argument; never put it in `waitcher.json`, Git or chat. A Billing Read token also sees invoices; the AWS key sees the whole account's cost data.
3. Match the project and environment from `waitcher.json` used for the secrets. Look up their IDs with `waitcher project list` and `waitcher environment list --project-id PROJECT_ID`. Set `context.projectId` and `context.environmentId` in the standalone manifest, or it uses the default environment. Run `waitcher monitor validate --file ...`, then `monitor apply --file ... --dry-run`, then apply after the user agrees, and enable it with `monitor resume` when they want it running. For repository deploys instead, add a unique `key`, replace `scriptFile` with a repository-relative `entry`, omit `schemaVersion`, `context` and `enabled`, and review `deploy plan` for that environment.
4. To try it before deploying, the user exports the `CHECK_*` values in their own shell and runs `waitcher run local --file ...`: that is one real provider read. Cost Explorer charges 0.01 USD a request (about 1.20 USD a month at 4 runs a day); the GCP query is billed as BigQuery analysis and may scan the whole export table if it is not partitioned; the script caps it at 10 GiB billed, and a larger export fails the run with PROVIDER_RESPONSE.

## Reading a result

Failures start with a code. Only `USAGE_BREACH` is a finding about usage; its message has the day, the value and the median. The others are problems with the check and need a different fix:

| Code | Meaning |
| --- | --- |
| `PROVIDER_AUTH` | The provider refused the credential: replace or widen it, do not investigate usage |
| `PROVIDER_UNAVAILABLE` | 429, 5xx, throttling or no answer: usually clears by the next run |
| `PROVIDER_RESPONSE` | Unexpected shape, account, currency, unit, period or duplicate rows: compare with the provider before trusting the check |
| `MISSING_DATA` | A required day has no reading yet; never treated as zero (Cloudflare falls back one day if the newest is not posted) |
| `CONFIG` | A secret is missing or malformed, or the target was changed |

The platform cannot record a script result as unknown, so these still count as failed runs; `failureThreshold` 2 absorbs a single transient one. AWS marks recent days as estimated, the GCP export and Azure lag by hours to a day, so the newest day may be partial and a spike may first appear smaller. Azure returns no row for a day without charges, which counts as `MISSING_DATA`.

## Limits

- Account totals only, one series per monitor. No per-service, per-app or per-customer attribution and nothing about the invoice.
- The hosted runner isolates each run in its own microVM within plan limits, not against hostile code. The script holds the credential while it runs and could send it to any public HTTPS host if edited, so review changes to it like code that holds a key.
- AWS, GCP and Azure templates need long-lived keys (IAM user key, service account key, client secret): hosted runs cannot use roles or workload identity. Rotate them and delete them with the monitor. Provider CLIs and custom images are not available in hosted runs; runners the customer hosts are a proposal (`docs/design/customer-runners.md` in the Waitcher repository), not a feature.
- Unconfirmed against real accounts: the Azure `api-version` pinned in the script (2025-03-01) and whether every account type returns the `PreTaxCost` column (otherwise `PROVIDER_RESPONSE`).
