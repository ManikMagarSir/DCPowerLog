# DCPowerLog

Daily inspection checklist and Level 1 troubleshooting records for the Main Data Center.

The paper form **Main Data Center – Daily Inspection Checklist with Level 1 Troubleshooting, REV. 05** is built as a web app. Staff sign in with an official `@timesglobal.com.np` email and a one-time code sent by email.

## What it does

- **Email sign-in.** Staff enter their official email. The API sends a 6-digit code by SMTP. Codes are single-use, expire in 10 minutes, allow 5 attempts, and have a 60-second resend wait.
- **Full REV. 05 form.** 15 sections, 78 checklist items, 16 daily readings, generator rotation and service tables, corrective actions, safety rules, and the first-level action and escalation record.
- **Draft and submit.** A staff member can save a draft, submit it, and edit it again if a verifier returns it.
- **Verify or return.** A Verifier or Admin reviews a submitted record and can verify it or return it with a comment. People cannot verify their own inspection.
- **Search and print.** Filter records by date, status, and search text. Open a read-only record and print it.
- **Roles.** Admin users can change roles on the Users & roles screen. `ADMIN_EMAILS` gives the first Admin account.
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
  src/                    API routes, auth, validation, SMTP mail, seed
  templates/rev05.json    REV. 05 checklist, safety rules, troubleshooting
frontend/                 React + TypeScript app
  src/pages/              List, new, form, view, reference, admin pages
  public/favicon.svg
docker-compose.yml        web, api, mongo, and local test mailbox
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
   - `ADMIN_EMAILS` — the official email of the first Admin, for example `your.name@timesglobal.com.np`. Use a separate email for each Admin, joined by commas.
   - The real mail settings (see **Mail settings** below) before you use real sign-in codes.

3. Start the app.

   ```bash
   docker compose up --build -d
   ```

4. Open the app at `http://localhost:3000`.

   For local testing, `SMTP_HOST=mailpit` sends sign-in codes to the local test mailbox, not to real email. Open `http://localhost:8025` to read the code.

5. Sign in with the Admin email. On the first sign-in, enter your full name. Use **Users & roles** to promote other staff to Verifier or Admin.

To stop the app, run `docker compose down`. Data stays in the `mongo_data` volume. To remove the data too, run `docker compose down -v` (this deletes all records).

The API port `8080` and the test mailbox port `8025` are bound to `127.0.0.1` only. The web app uses `WEB_PORT` (default `3000`).

## Mail settings

Sign-in codes are sent by SMTP. Put the mailbox address and password only in `.env`. Do not commit `.env` or put secrets in a command.

| Variable | Purpose |
|---|---|
| `SMTP_HOST` | SMTP server name. Example: `smtp.gmail.com` or your mail provider's host. |
| `SMTP_PORT` | Server port. Port `587` usually uses STARTTLS. Port `465` uses TLS. |
| `SMTP_TLS` | `starttls`, `tls`, or `none`. Use `starttls` for port 587 and `tls` for port 465. |
| `SMTP_USERNAME` | Mailbox address or SMTP username. |
| `SMTP_PASSWORD` | Mailbox password or app password. |
| `SMTP_FROM` | From address on the sign-in email. Use an address the SMTP account may send as. |

Example for a server on port 587 with STARTTLS:

```env
APP_ENV=production
COOKIE_SECURE=true
SMTP_HOST=smtp.your-mail-provider.example
SMTP_PORT=587
SMTP_TLS=starttls
SMTP_USERNAME=dcpowerlog@timesglobal.com.np
SMTP_PASSWORD=your-mail-password-or-app-password
SMTP_FROM=dcpowerlog@timesglobal.com.np
```

Example for port 465 with TLS:

```env
SMTP_HOST=smtp.your-mail-provider.example
SMTP_PORT=465
SMTP_TLS=tls
```

Notes:

- When `APP_ENV=production`, the API will not start if `SMTP_HOST` is empty, `mailpit`, `localhost`, or `127.0.0.1`. This stops the local test mailbox from being used for real sign-in codes.
- The Mailpit service in `docker-compose.yml` is for local testing only. It does not send real email.
- Set `COOKIE_SECURE=true` when users open the app over HTTPS. Keep it `false` only for local HTTP testing.
- If a code email cannot be sent, the API returns an error and does not keep the code. Check the API log with `docker compose logs api`.

### If SMTP is not configured in local development

When you run the API directly without `SMTP_HOST`, the code is written to the API log. This is for local development only. Production mode requires a real SMTP host.

## Sign-in and roles

- Only emails ending with `@timesglobal.com.np` are accepted. Change `ALLOWED_EMAIL_DOMAIN` if the domain changes.
- A new email creates a **Staff** account after the first correct code. The full name is optional and can be entered on the first sign-in. If left blank, the API makes a name from the email address.
- An email in `ADMIN_EMAILS` gets the **Admin** role when it signs in.
- **Admin** can manage user roles and can verify or return inspections.
- **Verifier** can verify or return submitted inspections.
- **Staff** can create, edit, and submit their own inspections. Staff can view all records.
- A verifier cannot verify their own inspection. An Admin cannot change their own role. At least one Admin must remain.
- Sessions are stored in MongoDB and use an HttpOnly, SameSite=Lax cookie. Session length is set by `SESSION_HOURS` (default 12).

## Inspection rules

- Every checklist item needs **OK** or **Not OK**.
- A **Not OK** item needs a remark or action.
- If any item is **Not OK**, at least one first-level action and escalation record is required in section 11.
- An escalation record needs equipment ID or fault code, initial readings, action taken, result, and who was notified. If the result is **Unresolved**, it also needs a ticket or pending action, an owner, and a target date.
- All 16 daily readings are required. Enter the real value. Use `N/A` with a reason only when needed.
- The four corrective action fields are required. Enter `None` when there is nothing to report.
- Selecting **OK** / **Not OK** on the form is a visual check only. Follow the safety rules.
- Submitted records are locked. A Verifier or Admin can verify or return them with a comment. A returned record goes back to the owner for edit and resubmit.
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

Keep backup files private. They contain staff names, emails, and inspection records.

## Local development without Docker

Requirements: Node.js 24+, Rust toolchain, and a local MongoDB server on port 27017.

Backend:

```bash
cd backend
cp ../.env.example ../.env
cargo run
```

For a local run without Mailpit, set `SMTP_HOST=` (empty) in `.env` for development and read the code from the API log. Do not do this with `APP_ENV=production`. Also set `MONGODB_URI=mongodb://localhost:27017`.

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

- Put the web app behind an HTTPS reverse proxy or an internal load balancer. Set `COOKIE_SECURE=true` in production.
- Do not expose port `8025` (Mailpit) or port `8080` (API) to untrusted networks. They are bound to `127.0.0.1` in the Compose file.
- Keep `.env` readable only by the service account. Do not commit it.
- Set a strong, unique `SMTP_PASSWORD`. Prefer an app password when the mail provider supports one.
- Limit network access to the server and database. MongoDB has no authentication in the provided Compose file. Use a private Docker network and host firewall, or add MongoDB authentication for a shared host.
- Review the Admin list and user roles regularly. Remove leavers by changing their role to Staff, or remove their account from MongoDB if needed. Sessions expire after `SESSION_HOURS`.
- Keep the host, Docker images, and base images up to date. Rebuild after updates.
- The API validates every submission on the server. Do not bypass it with direct database edits.
