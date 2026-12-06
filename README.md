# Content Hub

A membership-based article and video application with an editorial studio and a
private reading workspace. Existing membership, payment simulation and optional
Google/Facebook sign-in integrations remain available.

## Editorial studio

Authenticated authors create article/video drafts, organize tags, and submit
complete content for review. Editors can review other authors' work, request
changes with a note, or approve after completing the accuracy, usage-rights and
accessibility checklist. An editor cannot approve their own content.

Approved content can be published immediately or scheduled. The due-publication
button processes up to 50 eligible items per request; there is no background
scheduler. Publishing atomically updates the catalog snapshot and audit history.
Reopening a published item creates a draft while readers continue seeing its
previously published text. Archiving hides its catalog snapshot.

Every mutation checks the expected revision. Concurrent or stale writes return a
conflict instead of silently replacing another revision. History includes actor
IDs, notes, snapshots and field comparisons. The queue displays up to 200 matching
items and can be filtered by status, kind, ownership and literal text search.

## Private reading workspace

Members can bookmark published articles/videos, organize named collections,
record a manual progress percentage, keep a position marker, and write private
notes. Re-saving a bookmark preserves its existing notes. Account ownership is
checked in the database; collection membership also has a composite foreign key.

Archiving a collection prevents new assignments while preserving existing notes.
The screen shows the latest 500 bookmarks. CSV export includes all of the account's
saved entries and escapes spreadsheet formula prefixes. Progress is self-reported;
the application does not measure watch time or comprehension.

Local note and collection forms retain their original revision during list
refreshes. Loading a newer server snapshot requires an explicit reload; unsaved
input is kept after conflicts or failed requests.

## Local setup

Use Node.js 22.18 or newer, pnpm, and a separately started PostgreSQL 16 development
database. The frontend uses Next.js 15.5.29, React 18.3.1 and TypeScript. The existing
Neon HTTP driver is retained for separately configured remote databases; loopback
URLs use the PostgreSQL driver directly. DATABASE_DRIVER=postgres also selects
that driver explicitly.

Install the pinned packages using an available package registry or mirror:

```sh
pnpm install --frozen-lockfile
```

Copy environment.example to your private .env.local. Supply your own database
connection and a fresh JWT secret of at least 32 characters. Load those variables
into your shell before using the standalone setup or role-management scripts.
Those scripts do not automatically read environment files.

```sh
pnpm setup:local
pnpm dev
```

The setup command applies schema scripts to a loopback database. It creates no
users, passwords or provider credentials. Register through the application at
http://127.0.0.1:3000, then grant an editor role explicitly to a separate local
account using its ID:

```sh
pnpm editorial:role --user-id USER_ID --role editor
pnpm editorial:role --user-id USER_ID --role editor --apply
```

The first command is a dry run. Authorization reads the current database role on
each request. Public registration always creates a free member with author access;
it cannot assign an editor role or paid membership from request fields.

Use a new disposable database when reviewing schema changes. Historical synthetic
fixtures remain in scripts/02-seed-data.sql, but setup does not apply them.
Migration scripts 06 and 07 contain the editorial and reading schema.

## Verification

```sh
pnpm typecheck
pnpm test
pnpm build
```

The default test command compiles the domain/repository modules and runs the
standalone tests. PostgreSQL integration tests require an explicit
EDITORIAL_TEST_DATABASE_URL pointing to a disposable loopback database named
contenthub_test_.... They reset fixture tables. Never use a database containing
records you want to retain.

Integration coverage includes current-role lookup, cross-account isolation,
simultaneous edits, atomic publish rollback, immutable public text during draft
editing, due-queue retries, video publication, note revision conflicts, archived
collections, and exports larger than the screen's 500-row limit. Test records use
reserved example addresses and synthetic content.

The application build and typecheck do not require private database credentials.
Authentication, editorial work, notes and catalog access need a running database
at runtime. Database-backed tests and browser checks use disposable local records;
live payment and OAuth providers are outside that test scope.

## Integration limits

The payment-status endpoint is still a development simulator, not a payment
gateway. Membership expiry, payment-provider verification and the older OAuth
account-linking flow need a separate production review. Google/Facebook sign-in
and hosted video playback require provider configuration and network access.

Application dependencies must be installed before startup. A network-restricted
workspace needs those pinned packages in its internal mirror; their availability
is not guaranteed by this repository. No package installation, browser download
or system provisioning occurs automatically at application startup.

Keep dependency trees, .env files, databases, caches, builds, logs, exports and
test artifacts outside source archives. Development binds to the loopback address.

## License

MIT. Existing third-party notices are retained in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The framework update follows the
[upstream 15.5.29 release](https://github.com/vercel/next.js/releases/tag/v15.5.29).
