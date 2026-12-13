# Operations Runbook

Short pages for routine checks and emergencies. Keep contact numbers and account locations in a secure place that is not in this repository.

## Daily routine (about 10 minutes)

**Before morning deliveries**
1. Open today's delivery list. Confirm it exists for each outlet and the count looks reasonable compared with active subscribers.
2. Check paused subscriptions are excluded and new ones are included.
3. Check the prep sheet or list shows the right products.

**End of day**
4. Confirm all deliveries are marked Delivered, Failed or Skipped. Resolve anything left as Prepared or Dispatched.
5. Check failed payments and pending payments from the day.
6. Compare the day's collections with the gateway dashboard.

## Weekly (about 1 to 2 hours)

- Reconcile payments, balances and deliveries on a sample of subscriptions.
- Review failed deliveries and their reason codes.
- Review message delivery failures and OTP problems.
- Check spending on every usage-billed service.

## Monthly

- Update the cost plan with actual bills.
- Apply security and dependency updates on staging, test, then release.
- Review plan prices, offers and the payday calendar (26th to 5th).
- Review template approvals and opt-outs.
- Confirm backups are running.

## Quarterly

- Restore a backup into a fresh database and compare balances.
- Review who has access to each account; remove anyone who no longer needs it.
- Rotate keys if anyone who knew them has left.

---

## Emergency pages

### E1. Payments are failing or not activating subscriptions
1. Check the gateway dashboard: is the gateway having an incident?
2. Check recent webhook deliveries in the gateway dashboard. Failed deliveries show the response code.
3. Check the app's error log for webhook errors (signature failures, database errors).
4. If payments succeeded but subscriptions did not activate, do **not** activate by hand until the cause is known. Use the gateway's payment list to find affected orders, then re-send the webhook from the dashboard (safe, because processing is idempotent).
5. Tell affected customers the payment is received and activation is being fixed.

### E2. Customers say their balance is wrong
1. Open the subscription's ledger and read the entries in order.
2. Compare with the delivery history. Look for a missing or duplicated confirmation.
3. Fix only with a reversing or adjustment entry that records a reason and actor. Never edit or delete ledger rows.
4. Record the cause so it can be prevented.

### E3. OTP messages are not arriving
1. Check the SMS provider dashboard for delivery status and wallet balance.
2. Check DLT template approval and sender ID status.
3. Test on more than one operator (Jio, Airtel, Vi).
4. If one provider is down, switch to the fallback provider if configured, or let customers log in with a retry later; staff can create subscriptions by hand meanwhile.

### E4. The daily delivery list did not generate
1. Check the scheduled job log.
2. Run the generator manually for today; it must be safe to run twice (no duplicate deliveries).
3. If the database is unreachable, use the last exported list as a fallback.

### E5. The site is down
1. Check the hosting platform status and the database status pages.
2. Check the most recent release; roll back if the problem started right after it.
3. Check the domain and DNS.
4. Tell customers through WhatsApp or the outlet counter if it lasts more than 30 minutes.

### E6. Suspected data exposure or leaked key
1. Rotate the affected key immediately (payment, messaging, database).
2. Review the audit log and access logs for unusual activity.
3. If personal data may have been exposed, get professional advice on notification obligations.
4. Record what happened and what changed.

### E7. Accidental data deletion or corruption
1. Stop further writes if possible.
2. Restore from the most recent backup into a separate database and compare.
3. Restore or copy back only the missing records; do not overwrite newer valid data.

## Contacts to fill in (store securely)

| Role | Name | Contact |
|---|---|---|
| Owner | | |
| Technical reviewer or freelancer on call | | |
| Payment gateway support | | |
| SMS and WhatsApp provider support | | |
| Hosting and database support | | |
| Accountant | | |
