# Access Console

Access Console is a full-stack user administration workspace. It combines a self-service account portal with an administrator directory, activity reporting, and audit history.

## Features

- Register, sign in, verify email, reset or change passwords, and manage active sessions.
- Enable time-based one-time passwords with an authenticator app.
- Manage user roles and account status, invite users, soft-delete and restore accounts, and apply bulk actions.
- Search, filter, sort, and paginate users on the server. Import invitation CSVs and export filtered reports.
- Review live registration and sign-in trends, role distribution, account activity, and audit events.
- Update profiles and pictures, read account notifications, and control public registration as a super admin.
- Browse a separate, read-only portfolio deployment seeded with synthetic records.

The interface supports desktop and mobile, light and dark themes, and a command palette on Ctrl+K or Command+K.

## Dashboard screenshots

Screenshots show synthetic data from the local test database.

![Desktop dashboard](docs/dashboard-desktop.png)

[View the mobile dashboard](docs/dashboard-mobile.png)

## Architecture

```mermaid
flowchart LR
    Browser[React / Vite] -->|Same-origin HTTPS| API[Express REST API]
    API -->|Mongoose| Atlas[(MongoDB Atlas)]
    API -->|SMTP or HTTPS| Email[Brevo]
    Git[GitHub] -->|Build and deploy| Render[Render Web Service]
    Render --> API
```

React, Vite, Tailwind CSS, Lucide, and Recharts power the UI. Express serves the compiled React application in production. A single origin keeps the API and UI behind the same HTTPS host and lets the browser use first-party cookies.

## Local setup on Windows

Install Node.js 24. Use `npm.cmd` in PowerShell to call the Windows executable directly, without changing the execution policy.

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd run dev
```

Copy the example only when creating a new file. In a second terminal, run `npm.cmd run client`, then open `http://localhost:5173`. Vite proxies `/api` requests to port 5000. To run the compiled application with `npm.cmd start`, first run `npm.cmd run build`, set `APP_ORIGIN=http://localhost:5000` in `.env`, and open port 5000.

### Environment variables

| Variable | Purpose |
| --- | --- |
| `MONGO_URI` | Atlas Drivers connection string for the application database. |
| `JWT_SECRET` | Random secret of 32 characters or longer. Generate with the command in `.env.example`. |
| `APP_ORIGIN` | Exact browser origin used for verification links and CORS. |
| `PORT` | Backend port. Defaults to 5000 locally. |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_PORT` | Brevo SMTP login, SMTP key, and port for local email testing. |
| `SMTP_URL` | Optional alternate SMTP relay URI. |
| `BREVO_API_KEY` | Optional Brevo HTTPS API key. Preferred on Render Free. Takes precedence over SMTP. |
| `MAIL_FROM` | Sender address verified in Brevo. |
| `TRUST_PROXY` | Use `1` only when a single trusted reverse proxy is the only public entry point. |
| `DEMO_MODE`, `DEMO_EMAIL` | Enable the synthetic read-only deployment and identify its seeded demo account. |

In [Atlas](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/), create a database user scoped to the application database, add your development IP to the project IP access list, and open **Connect → Drivers → Node.js**. Paste the URI into your ignored local `.env`, fill in the encoded password, and include the database name in the URI path.

In [Brevo](https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP), verify the sender address and open **Settings → SMTP & API → SMTP**. Copy the SMTP login to `SMTP_USER`, generate an SMTP key for `SMTP_PASS`, and use port 587 locally. Use **API Keys** in the same settings area to obtain an HTTPS key for Render. Set secrets in the host's environment settings. After filling the local file, use `npm.cmd run check:services` to test the Atlas ping and provider authentication. Then register with an address you control, confirm the verification link, and request a password reset to check delivery.

To provision the first super admin, add `PROVISION_NAME`, `PROVISION_EMAIL`, and `PROVISION_PASSWORD` to the ignored local `.env`. Run `npm.cmd run provision`, then remove those three variables. This one-time command creates a new verified account. Choose an email you control.

## Access and security

| Role | Scope |
| --- | --- |
| Regular user | Own profile, photo, password, notifications, activity, and sessions. |
| Admin | Dashboard and audit access, regular-user invitations, directory, and management. |
| Super admin | Admin features plus role assignment and workspace settings. |

Administrators need a verified email. Managers cannot change their own role or account status through admin APIs. Super admin creation uses the local provision script. Passwords use bcrypt. Signed JWTs are kept in HTTP-only cookies and backed by individually revocable MongoDB session records. Password reset, role changes, status changes, and TOTP changes invalidate prior sessions. Recovery links expire after 30 minutes and are single-use. Credentials, raw tokens, and TOTP keys are excluded from public response fields and logs.

## API and tests

- `GET /api/health` reports whether MongoDB is ready. A missing or failing database returns 503 and leaves the HTTP process available.
- `/api/v1` is the versioned REST API.
- [OpenAPI specification](openapi.json) is served at `/api/openapi.json`. Regenerate it with `node scripts/generate-openapi.js` after API changes.
- `npm.cmd test` runs unit and API integration tests against a disposable real MongoDB instance. The test harness may download a compatible MongoDB binary on its first run.
- `npm.cmd run build` verifies the production frontend.
- `npx.cmd playwright install chromium` installs the browser. Run `npm.cmd run test:e2e` after building to exercise desktop and mobile flows.
- `npm.cmd audit --audit-level=moderate` checks the dependency lockfile. GitHub Actions runs the checks on pushes and PRs.

## Deployment and recruiter demo

The [Render Blueprint](render.yaml) defines one HTTPS web service for the API and React build. Connect the repository in Render after approving publication. Render supplies the HTTPS origin automatically. Set `APP_ORIGIN` only if you use a custom origin. Provide scoped Atlas and Brevo secrets, and add the service's [outbound IP ranges](https://render.com/docs/outbound-ip-addresses) to the Atlas access list. Render Free can cold start and is intended for portfolio previews. [Render Free limits](https://render.com/docs/free)

For a recruiter demo, configure a separate service or deployment with an Atlas database and database user reserved for synthetic data. Use a database name ending in `_demo`, set `DEMO_MODE=true` and `DEMO_EMAIL` to a synthetic email address, and run `npm.cmd run provision` locally using those same demo database settings with `PROVISION_NAME` set. Visitors can choose **Explore read-only demo**. No shared password is required. The demo API disallows registration, account changes, exports, and report downloads.

A live URL will be added after the owner approves publication and the hosted environment passes verification.

## Maintenance

Run CI on dependency and application updates. Back up Atlas before schema or data changes. Check the health route after deploying and review database connection or mail delivery events in Render logs. Rotate database and mail credentials in Render. Plan JWT secret rotation with users enrolled in TOTP because the current implementation derives TOTP encryption from that secret. Rotating it revokes existing sessions and requires a TOTP migration.

## Author

Abdul Subhan
