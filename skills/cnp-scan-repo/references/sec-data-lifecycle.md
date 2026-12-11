# Security: data isolation and lifecycle

Read when the system has multiple tenants, caches, search, deletion, backups or analytics.

## Tenant isolation

- Is the tenant filter applied by a shared layer, or by each query? List the queries that go around the layer: raw SQL, admin tools, jobs, reports, migrations.
- Tenant ID taken from the session, not from the request.
- Shared resources keyed without the tenant: cache keys, file paths, queue names, search indexes, rate-limit buckets, idempotency keys, temp files.
- Background jobs and scheduled tasks that load objects by ID with no tenant check.
- Cross-tenant references: can tenant A attach, link, mention or copy tenant B's object by ID?

## Derived copies

- Search indexes, caches, analytics stores, exports, thumbnails, previews, logs, backups and vector stores hold copies. Does each respect the permission of the source?
- Is a copy updated when the source's permission changes or it is deleted?
- CDN and signed URLs: lifetime, scope, and whether they outlive access removal.

## Lifecycle

- Create: default visibility and default sharing.
- Share: invites and share links can be revoked and expire, and their role cannot be raised by the recipient.
- Transfer: ownership change removes the old owner's rights.
- Remove: a removed member loses sessions, API keys, tokens, webhooks, scheduled jobs and integrations.
- Delete: soft-deleted objects are unreachable through every read path. ID reuse does not hand old data to a new owner.
- Restore and import: restored data keeps its original tenant and permissions.

## Personal data

- Personal data in logs, error reports, analytics events, URLs and third-party calls.
- Masking that can be reversed: unsalted hashes of small value spaces, encoding presented as protection.
- Data collected for one purpose and used for another.
- Retention and deletion requests reaching every copy.

## Storage

- Buckets and blobs: public access, listing, write by unauthenticated users, predictable names.
- Encryption keys stored beside the data. Key reuse across tenants or environments.
- Database users with more rights than the service needs.
