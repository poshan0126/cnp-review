# Security: business logic

Read when the code handles money, quotas, plans, coupons, workflows, approvals or exports. Each item is a question to settle in code.

## State and workflow

- Can a step be called out of order, repeated, or skipped by calling a later endpoint directly?
- Is each transition conditional on the current state, in the same statement that writes the new one?
- Can a cancelled, expired, refunded or deleted object still be acted on?
- Does an approval bind to the exact operation executed? Check that amount, recipient and payload cannot change after approval.
- Are draft, preview, scheduled and archived objects readable through list, search, export or direct ID?

## Numbers and quantities

- Negative, zero, fractional, huge and non-numeric quantities, prices and counts.
- Rounding direction, currency mix-ups, integer overflow in totals.
- Is the price or discount recomputed on the server at commit, or trusted from the client or an earlier step?
- Are limits checked per request while the total is unbounded across requests?

## One-time and limited actions

- Coupons, credits, invites, trials, referral rewards, votes: is redemption atomic (unique constraint or conditional update)? Two parallel requests must not both succeed.
- Is the limit keyed on something the actor controls: email alias, device ID, a new account?

## Payments

- Is a payment event bound to the order, amount, currency and account it pays for?
- Is the webhook verified, and is replay of an old event rejected?
- Can the client mark an order paid, or pick the success URL?
- Refund larger than the charge; refund after chargeback; credit granted before settlement.

## Plans and entitlements

- Is the plan checked on the server for each gated action, including API and bulk paths?
- After downgrade or expiry: do existing resources, tokens, seats and scheduled jobs keep working past the limit?
- Seat and usage counts under concurrent requests.

## Time

- Client-supplied timestamps or time zones in expiry, eligibility or ordering.
- Windows evaluated at start and not at commit. Actions at the boundary second.
- Scheduled actions that run with the scheduler's rights after the creator lost access.

## Oracles and enumeration

- Different responses, status codes, timing or side effects (email sent, lock applied) for existing vs missing users, objects or codes.
- Sort, filter or search on a field the caller cannot read: it leaks the value one comparison at a time.
- Counts, autocomplete and error messages that reveal other tenants' data.

## Bulk, import and export

- Export and report endpoints that skip the per-object checks of the normal read path.
- Import that sets owner, role, tenant or price fields. Formula injection in CSV exports opened in spreadsheets.
- Bulk endpoints that check the first item only.

## Second-order use

- A value stored safely and used later in another context: a display name in an email template, a filename in a shell job, a stored URL fetched by a worker.
- Property-level access: can the caller read or write single fields (role, balance, verified, owner) through a general update or a GraphQL field?
