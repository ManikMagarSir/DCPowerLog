# DCPowerLog

Daily inspection checklist and Level 1 troubleshooting records for the Main Data Center.

The paper form **Main Data Center – Daily Inspection Checklist with Level 1 Troubleshooting, REV. 05** is built as a web app. Admins create user accounts. Staff and verifiers sign in with a username and password.

## What it does

- **Username and password sign-in.** Admins create accounts with a username, official email, role, and password. Passwords are stored as Argon2 hashes. There is no self sign-up.
- **Two workspaces.** Staff and Verifiers get a personal workspace with their drafts, returned records, sign-offs, recent records, and (for Verifiers) a review queue. Admins use the **Users & accounts** screen to manage user accounts.
- **Full REV. 05 form.** 15 sections, 78 checklist items, 16 daily readings, generator rotation and service tables, corrective actions, safety rules, and the first-level action and escalation record.
- **Draft and submit.** A staff member can save a draft, submit it, and edit it again if a verifier returns it.
- **Verify or return.** A Verifier reviews a submitted record and can verify it or return it with a comment. People cannot verify or return their own inspection.
- **Search and print.** Filter records by date, status, scope, and search text. Open a read-only record and print it.
- **Users and accounts.** Admin can create accounts, change roles, and set or reset passwords on the Users & accounts screen. Admin accounts manage accounts only. They cannot open, create, edit, verify, or return inspections. The first Admin comes from the `ADMIN_USERNAME` and `ADMIN_PASSWORD` settings.
- **Reference page.** Safety rules and Level 1 troubleshooting sections 9 and 10 are always available.

The app records checks and shows the procedure. It does not control equipment. It never authorizes switching.

## Stack

| Part | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite |
| Web server | Nginx |
| Backend | Rust, Axum |
| Database | MongoDB 8 |
| Containers | Docker, Docker Compose |

## Project layout

```text
backend/                  Rust API
  src/                    API routes, auth, validation, seed
  templates/rev05.json    REV. 05 checklist, safety rules, troubleshooting
frontend/                 React + TypeScript app
  src/pages/              Dashboards, list, new, form, view, reference, admin pages
  src/theme.css           Deep red, white, and black visual theme
  public/favicon.svg
docker-compose.yml        web, api, and mongo services
Dockerfile.web            Builds the frontend and serves it with Nginx
Dockerfile.api            Builds the Rust API in a small runtime image
nginx.conf                Serves the app and forwards /api to the API
.env.example              Settings template
```

## Run with Docker Compose

Requirements: Docker Engine with Docker Compose v2.

1. Copy the settings file.

   ```bash
   cp .env.example .env
   ```

2. Open `.env` and set at least:
   - `ADMIN_PASSWORD` — a strong password for the first Admin account. It must have at least 8 characters. It is empty in the example file and is required for the first start. The old example placeholder value is rejected at startup.
   - `ADMIN_USERNAME` — the first Admin username. The default is `admin`.
   - `ADMIN_EMAIL` and `ADMIN_NAME` — the first Admin's official email and display name.

3. Start the app.

   ```bash
   docker compose up --build -d
   ```

4. Open the app at `http://localhost:3000`.

5. Sign in with the Admin username and `ADMIN_PASSWORD`. Open **Users & accounts** to create accounts for staff, verifiers, and other admins.

To stop the app, run `docker compose down`. Data stays in the `mongo_data` volume. To remove the data too, run `docker compose down -v` (this deletes all records).

The API port `8080` is bound to `127.0.0.1` only. The web app uses `WEB_PORT` (default `3000`).

## Settings

| Variable | Purpose |
|---|---|
| `APP_ENV` | App mode. Default: `development`. Set to `production` for a live deployment. |
| `ADMIN_USERNAME` | Username for the first Admin. Default: `admin`. |
| `ADMIN_PASSWORD` | Password for the first Admin. Required when no usable Admin account exists. Minimum 8 characters. The old example placeholder value is rejected at startup. |
| `ADMIN_EMAIL` | Official email for the first Admin. Default: `admin@timesglobal.com.np`. |
| `ADMIN_NAME` | Display name for the first Admin. Default: `Electrical Head`. |
| `ALLOWED_EMAIL_DOMAIN` | Allowed domain for account emails. Default: `timesglobal.com.np`. |
| `SESSION_HOURS` | Session length in hours. Default: `12`. |
| `COOKIE_SECURE` | Set to `true` when the app is served over HTTPS. Required when `APP_ENV=production`. |
| `MONGODB_URI` | MongoDB connection address. Docker Compose sets this for you. |
| `MONGODB_DB` | Database name. Default: `dcpowerlog`. |
| `WEB_PORT` | Host port for the web app in Docker Compose. Default: `3000`. |

- `ADMIN_PASSWORD` is used only to create the first Admin, or to upgrade a first Admin that has no password yet. It does not overwrite an Admin password that is already set.
- If the only Admin loses the password: unset that user's `passwordHash` field in MongoDB, restart the API with a new `ADMIN_PASSWORD`, and sign in again. Then reset the password in the app.
- Keep `.env` readable only by the service account. Do not commit `.env` or put secrets in a command.

## Sign-in and roles

- Accounts are created only by an Admin on **Users & accounts**. There is no self sign-up.
- Users sign in with a **username and password**. Usernames are not case-sensitive. Passwords need at least 8 characters and are stored as Argon2 hashes. The API never sends password hashes to the browser.
- Each account has a full name, username, official email ending with `@timesglobal.com.np`, role, and password.
- **Admin** can create accounts, change roles, and set or reset passwords. Admin accounts manage accounts only and cannot open, create, edit, verify, or return inspections.
- **Verifier** can create, edit, and submit their own inspections, view records, and verify or return submitted inspections.
- **Staff** can create, edit, and submit their own inspections. Staff can view all records.
- A verifier cannot verify or return their own inspection. An Admin cannot change their own role. At least one Admin must remain.
- A password reset signs that user out of all current sessions. If an Admin changes their own password, their current session stays signed in.
- Sessions are stored in MongoDB and use an HttpOnly, SameSite=Lax cookie. Session length is set by `SESSION_HOURS` (default 12). Expired sessions are rejected when used and removed by a periodic cleanup job.

### Upgrade from the email-code version

An older database created with email one-time codes is upgraded on startup:

- Existing users get a username from the part of their email before `@` (for example, `ram.shrestha`).
- The first Admin without a password is upgraded with `ADMIN_PASSWORD` from `.env`.
- Other existing users cannot sign in with a password until an Admin sets one on **Users & accounts**.

## Inspection rules

- Every checklist item needs **OK** or **Not OK**.
- A **Not OK** item needs a remark or action.
- If any item is **Not OK**, at least one first-level action and escalation record is required in section 11.
- An escalation record needs equipment ID or fault code, initial readings, action taken, result, and who was notified. If the result is **Unresolved**, it also needs a ticket or pending action, an owner, and a target date.
- All 16 daily readings are required. Enter the real value. Use `N/A` with a reason only when needed.
- The four corrective action fields are required. Enter `None` when there is nothing to report.
- Selecting **OK** / **Not OK** on the form is a visual check only. Follow the safety rules.
- Submitted records are locked. A Verifier can verify or return them with a comment. A returned record goes back to the owner for edit and resubmit.
- Saved versions use a version number. If two windows edit the same draft, the older save is rejected and the user must reload the record.

## Records, sites, and template

- The template is in `backend/templates/rev05.json`. The API loads it into MongoDB at startup under the template ID `main-dc-rev-05`.
- If the checklist text changes, make a new template ID and update the seed file. Do not change the ID of a template that existing records use. Existing records keep their own template revision.
- `DC / Site` is a text field. The default is `Main Data Center`, and it can hold another site name if needed later.
- `Shift`, `Handover to`, and inspection time can be changed while the record is a draft or is returned.
- The staff name and email come from the signed-in account. The sign-off is a typed name with the account email and timestamp. It is not a certificate-based digital signature.
- Photo attachments and offline use are not included in this version.

## Backup and restore

MongoDB data is stored in the `mongo_data` Docker volume. Make regular backups and test a restore.

Backup to a file:

```bash
docker compose exec -T mongo mongodump --archive --db=dcpowerlog > dcpowerlog-backup.archive
```

Restore into a running stack:

```bash
docker compose exec -T mongo mongorestore --archive < dcpowerlog-backup.archive
```

Keep backup files private. They contain staff names, emails, account records, and inspection records.

## Local development without Docker

Requirements: Node.js 24+, Rust toolchain, and a local MongoDB server on port 27017.

Backend:

```bash
cd backend
cp ../.env.example ../.env
# Edit ../.env: set a strong ADMIN_PASSWORD and MONGODB_URI=mongodb://localhost:27017
cargo run
```

Frontend:

```bash
cd frontend
npm install
npm run dev
```

Vite runs on `http://localhost:5173` and forwards `/api` to `http://localhost:8080`.

Checks:

```bash
cd backend && cargo check && cargo build
cd frontend && npm run typecheck && npm run build
```

## Production notes

- Put the web app behind an HTTPS reverse proxy or an internal load balancer. Set `APP_ENV=production` and `COOKIE_SECURE=true` in production. The API will not start when `APP_ENV=production` and `COOKIE_SECURE` is not `true`.
- Do not expose port `8080` (API) to untrusted networks. It is bound to `127.0.0.1` in the Compose file.
- Use a strong, unique `ADMIN_PASSWORD` for the first Admin, then create separate accounts for each person. Do not share one Admin account.
- There is no self sign-up. Create every account from **Users & accounts**.
- Sign-in is limited to 10 failed attempts for one username from one network address, 50 failed attempts from one network address, or 500 failed attempts across all accounts in 15 minutes. When a limit is reached, sign-in stays blocked until the 15-minute window ends. User names longer than 64 characters and passwords longer than 128 characters are rejected before sign-in is checked. Add rate limiting at the reverse proxy too if the app is reachable from a wider network.
- Limit network access to the server and database. MongoDB has no authentication in the provided Compose file. Use a private Docker network and host firewall, or add MongoDB authentication for a shared host.
- Review accounts and roles regularly. For a leaver, change the role to Staff and reset the password, or remove the account from MongoDB. Sessions expire after `SESSION_HOURS`.
- Keep the host, Docker images, and base images up to date. Rebuild after updates.
- The API validates every submission on the server. Do not bypass it with direct database edits.
