# Eval datasets

- `triage.jsonl` (51 cases) is the golden set: the baseline the CI gate will
  compare against.
- `holdout.jsonl` (30 cases) is a held-out set of different tickets, labeled
  the same way. It is never used to write or tune prompts, so its scores show
  how a prompt does on tickets it wasn't shaped around. A test checks it shares
  no source tickets or near-duplicate wording with the golden set.

```bash
npm run eval -- --prompt v2          # golden set
npm run eval:holdout -- --prompt v2  # held-out set
npm run db:seed:holdout              # add the held-out tickets to the app (safe to re-run)
```

Seeded holdout tickets use the case id as the customer email
(`holdout-bug-03@customers.example`), so a ticket in the UI can be matched to
its expected labels.

Each file has one case per line:

```json
{
  "id": "billing-01",
  "subject": "...",
  "body": "...",
  "expected": { "category": "billing", "priority": "p2", "citation": "kb/refund-policy.md#section-2" },
  "tags": ["billing", "duplicate-charge"],
  "source": { "type": "polaris", "ticketId": "TCK-010919", "original": { "topic": "billing", "type": "billing", "priority": "high" } }
}
```

- `expected.citation` is the KB section a correct answer must cite, or `null`
  when no KB section covers the ticket (the `citation_present` scorer skips
  those cases).
- The first tag is always the expected category. `hard` marks cases that are
  ambiguous or mix intents (delays vs. outages, upgrades that "block" work,
  cancellations caused by a bug).
- `source` records where the ticket came from. For adapted tickets,
  `original` keeps the source dataset's labels for comparison.

## Labeling rules

Labels follow this repo's KB, not the source dataset:

- Priority uses `kb/incident-response.md#section-2`: p1 when the platform is
  down or data is at risk, p2 when a feature is degraded or a single customer
  is blocked, p3 for questions, cosmetic issues, and problems with a workaround.
- Sync lag and late scheduled reports are `outage`/p2 per
  `kb/incident-response.md#section-4`; a connector reported as broken is `bug`.
- Suspected account compromise is `account`/p1. Feature requests are `other`.

## Sources and license

55 of the cases (37 in `triage.jsonl`, 18 in `holdout.jsonl`) are adapted from
[Polaris Support Tickets — Synthetic Dataset (v2)](https://huggingface.co/datasets/VladislavMarinovich/polaris-support-tickets-v2)
by Vladislav Marinovich, licensed under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Changes: the
product name Polaris is replaced with Acme Cloud and plan names Growth and
Enterprise with Team and Business; missing subjects were written; every ticket
was relabeled with this repo's categories, priorities, and KB citations. The
remaining cases (`"source": {"type": "handwritten"}`) cover topics Polaris
lacks, such as password resets, 2FA, and known bugs from the KB.

Because of the share-alike terms, both `.jsonl` files are distributed under
CC BY-SA 4.0.
