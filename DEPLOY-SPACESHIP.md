# Deploy Auereo on Spaceship

This guide deploys the Node.js identity service at `https://auereo.xyz` and
stores users, sessions, verification codes, OAuth grants, projects, API keys,
and audit data in the MySQL/MariaDB database included with Spaceship hosting.

## Before starting

The cPanel **Setup Node.js App** page must load successfully. If it displays:

```text
Module unavailable: No such user (rsynbcazpm)
```

ask Spaceship support to provision CloudLinux Node.js Selector for cPanel user
`rsynbcazpm`. The application cannot run until Spaceship fixes that hosting
account service.

## 1. Create the database

1. Open **Spaceship → Hosting Manager → Manage → cPanel**.
2. Open **Manage My Databases**.
3. Create a database named `auereo`.
4. Create a database user named `auereouser` with a unique, generated password.
5. Add that user to the database and grant **ALL PRIVILEGES**.
6. Copy the complete names cPanel displays. They will normally resemble:
   - Database: `rsynbcazpm_auereo`
   - User: `rsynbcazpm_auereouser`
7. Save the database password in a password manager. Do not put it in a public
   file or JavaScript bundle.

Auereo creates the `auereo_store` table automatically on its first successful
database connection. The same schema is also available at
`database/schema.sql` for manual import with phpMyAdmin.

## 2. Create the Node.js application

1. Open **Setup Node.js App** in cPanel.
2. Select **Create Application**.
3. Choose the newest available Node.js version, preferably Node.js 20 or newer.
4. Set **Application mode** to **Production**.
5. Set **Application root** to `auereo-app`.
6. Select `auereo.xyz` as the **Application URL** and `/` as its route.
7. Set **Application startup file** to `server.js`.
8. Create the application.

The application root is intentionally outside the public domain folder. This
prevents `server.js`, deployment archives, and configuration files from being
downloaded directly.

## 3. Upload the production package

1. Open **File Manager**.
2. Open `/home/rsynbcazpm/auereo-app`.
3. Upload `auereo-spaceship-deploy.zip`.
4. Extract it directly into `auereo-app`.
5. Confirm the folder contains `server.js`, `package.json`,
   `package-lock.json`, `public/`, `database/`, and `scripts/`.
6. Remove the uploaded ZIP after extraction, or move it to cPanel Trash.

Do not upload `.env`, local `data/`, `node_modules/`, test accounts, or local
session files.

## 4. Add production environment variables

In the application page, add:

```text
NODE_ENV=production
PUBLIC_ORIGIN=https://auereo.xyz
AUEREO_STORAGE=mysql
AUEREO_DASHBOARD_CLIENT_SECRET=<long-random-secret>
DB_HOST=localhost
DB_PORT=3306
DB_NAME=<complete-cPanel-database-name>
DB_USER=<complete-cPanel-database-user>
DB_PASSWORD=<database-user-password>
DB_POOL_SIZE=5
DB_SSL=false
```

Use the complete prefixed database and user names shown by cPanel. Environment
variable values belong in **Setup Node.js App**, not `.env.example`.

For delivered email verification, also add:

```text
RESEND_API_KEY=<Resend-API-key>
EMAIL_FROM=Auereo <verify@auereo.xyz>
EMAIL_REPLY_TO=support@auereo.xyz
EMAIL_LOGO_URL=https://auereo.xyz/auereo-email-mark.png
```

Verify `auereo.xyz` in Resend and add the DNS records Resend provides before
using the `verify@auereo.xyz` sender.

Without Resend settings, production returns a provider-unavailable response
instead of exposing a verification code. Never set
`AUEREO_ALLOW_DEMO_VERIFICATION=true` on a public deployment.

## 5. Install and start

1. Click **Run NPM Install**.
2. Wait for `mysql2` and its locked dependencies to install.
3. Click **Restart**.
4. Open `https://auereo.xyz/api/v1/health`.
5. Confirm it returns:

```json
{
  "status": "operational",
  "service": "auereo-identity",
  "storage": {
    "driver": "mysql",
    "ready": true
  }
}
```

If startup fails, open the application log in cPanel. Database errors usually
mean the complete prefixed name, user, password, or privileges do not match.

## 6. Verify the production flow

Test these in order:

1. Create a new account with email.
2. Receive and submit the email verification code.
3. Sign in, refresh, and confirm the session remains active.
4. Sign out and confirm the session is revoked.
5. Create a Developer Portal project.
6. Add an exact HTTPS callback URL.
7. Integrate `/auereo-sso.js` and `<auereo-sign-in>`.
8. Complete OAuth authorization with PKCE.
9. Exchange the code, call UserInfo, refresh the token, and revoke it.

## 7. Production security

- Keep HTTPS active and use only `https://auereo.xyz` in `PUBLIC_ORIGIN`.
- Never place API keys, database passwords, or client secrets in `public/`.
- Revoke temporary cPanel access tokens after deployment.
- Rotate any Spaceship credentials that were shared in messages.
- Enable cPanel backups and periodically verify a database restore.
- Keep Node.js and npm dependencies updated.
- Use real email delivery before accepting public registrations.
- Restrict OAuth callback URLs to exact HTTPS locations.

## Official resources

- Spaceship Node.js setup:
  https://www.spaceship.com/knowledgebase/setup-nodejs-application-spaceship-hosting/
- Spaceship cPanel File Manager:
  https://www.spaceship.com/en-GB/knowledgebase/how-to-use-cpanel-file-manager/
- Connect a domain to Spaceship hosting:
  https://www.spaceship.com/en-GB/knowledgebase/connect-domain-to-spaceship-hosting/
- Spaceship SSL troubleshooting:
  https://www.spaceship.com/knowledgebase/fix-ssl-certificate-pending-status/
- cPanel database management:
  https://docs.cpanel.net/cpanel/databases/manage-my-databases/
- cPanel phpMyAdmin:
  https://docs.cpanel.net/cpanel/databases/phpmyadmin/
- Resend domain verification:
  https://resend.com/docs/dashboard/domains/introduction
