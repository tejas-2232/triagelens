# Incident response

## What counts as an outage

An outage is when the dashboard, API, or login is unavailable for many
customers at once: 502 Bad Gateway or 503 Service Unavailable errors, pages
that never load, or reports that everyone on a team is affected. Treat any
report of a platform-wide outage as P1 and page the on-call engineer.

## Severity levels

P1 means the platform is down or data is at risk for many customers. P2 means
a feature is degraded or slow, or a single customer is blocked. P3 covers
questions, cosmetic issues, and problems with an easy workaround.

## Customer communication during incidents

Link customers to the status page and post updates there at least every 30
minutes during a P1. Do not promise a resolution time. After the incident,
send the customer the public postmortem when it is published.

## Webhook and delivery delays

Webhooks, email notifications, and scheduled jobs can be delayed when queues
back up. Deliveries arriving late by more than 10 minutes count as degraded
service (P2). Delayed webhooks are retried automatically for 24 hours, so
customers do not need to resend events.
