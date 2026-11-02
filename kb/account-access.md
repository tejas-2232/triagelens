# Account access

## Password resets

Password reset emails are sent from no-reply@acme.example and expire after one
hour. If the reset email never arrives, ask the customer to check spam and any
corporate email filters, then trigger a new reset from the admin console.
Never set or read out a password on the customer's behalf.

## Two-factor authentication

Customers who lose their two-factor (2FA) device can sign in with a backup
code. Without backup codes, support must verify identity with the account
owner before disabling 2FA. Verification requires the billing email and the
last invoice number.

## Locked accounts

Accounts lock for 30 minutes after ten failed login attempts. Support can
unlock an account early only after confirming the request came from the
account's verified email address.

## Changing the account owner or email

Only the current account owner can transfer ownership or change the login
email. If the owner has left the company, a Business plan admin can request a
transfer with written approval from the company domain.
