# KINGPIN OS
Your System. Your Workspace. Your Command Center.

## Run for daily use on Windows

Requirements: Node.js 20.6+ and Docker Desktop.

1. If you do not already have a `.env`, copy `.env.example` to `.env`. Keep your existing `.env` if you have one. Check that `POSTGRES_PASSWORD` matches the password inside `DATABASE_URL`, and keep the file private.
2. Start the local database: `npm run db:up`.
3. Install dependencies once: `npm install`.
4. Build the production version: `npm run build:production`.
5. Start the production app and local system agent: `npm run start:production`.
6. Open `http://localhost:4300`. In Edge, use **Settings and more > Apps > Install this site as an app** to add KINGPIN OS to Windows.
7. Keep the launch terminal open while using the app. Press Ctrl+C to stop the production app and any agent it started. An agent already running on localhost:4100 is reused and left running. Docker keeps the database running.

To start KINGPIN OS automatically when you sign in to Windows, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/install-startup.ps1` once. To turn this off later, run `powershell -NoProfile -ExecutionPolicy Bypass -File scripts/remove-startup.ps1`. The startup launcher starts Docker Compose and KINGPIN OS in the background, opens `http://localhost:4300`, and launches the installed WhatsApp app (or WhatsApp Web if the app is not installed).

The KINGPIN agent can propose opening a small allowlist of installed apps and creating CSV spreadsheets in `Documents/KINGPIN OS/Exports`. Each action requires confirmation. The local helper accepts only those specific requests; it does not expose a general shell or arbitrary file browser.

The production server hosts the built web app and API from one origin. It does not change your current database schema automatically. For a brand-new database, apply the checked-in schema with `npm run db:deploy` before the first production start. For your existing database, back it up first and do not run migrations until its schema has been checked against the baseline.

## Back up your data

With Docker Desktop and the database running, run `npm run backup`. It creates a timestamped PostgreSQL archive in `backups/` and prints a SHA-256 checksum. The folder is excluded from Git. Copy the archive to another drive or trusted backup location; a backup on the same PC alone will not protect against disk failure.

To restore an archive, first make a separate backup of the current database, then run `npm run restore -- "C:\path\to\kingpin-os-YYYYMMDD-HHMMSS.dump"`. The restore script requires you to type `RESTORE` and replaces the current database contents.

To inspect the database before marking the baseline as applied, set `DATABASE_URL` for the database you intend to keep and run:

```powershell
npx prisma migrate diff --from-url $env:DATABASE_URL --to-schema-datamodel server/prisma/schema.prisma --exit-code
```

Only if the command reports no differences should that existing database be baselined with:

```powershell
npx prisma migrate resolve --applied 20261006000000_init --schema server/prisma/schema.prisma
```

Then use `npm run db:deploy` for future migrations. Do not use `migrate resolve` on a database that does not already have the schema.

## Development mode

`npm run db:up`, `npm run db:migrate`, then run `npm run dev -w server` and `npm run dev -w apps/web` in separate terminals. Open `http://localhost:5173`.

## Public hosting

The local production launch is private to your PC at `localhost`. A public release needs a domain with HTTPS, a server-side database backup schedule, and a deployment host. Do not expose the local system agent or PostgreSQL port to the public internet. The system/network pages inspect the machine running the local agent, so their data is specific to the device where the agent runs.
