# Auereo Identity

Auereo lets people use one account across participating apps. Users can review
what each app can access and revoke permission from their account dashboard.

- [Account](https://auereo.xyz/account/) — Verify your email, manage sessions,
  enable authenticator verification, review activity, and export your data.
- [Developer console](https://developer.auereo.xyz/developers/) — Register an
  OAuth client, configure its callback URL, and manage API keys and access logs.
- [Sign-in integration](https://auereo.xyz/docs/) — A participating app requests
  access to selected profile fields. After consent, its backend exchanges the
  authorization code for tokens. Keep the client secret on the backend.

## Architecture

The React and HeroUI frontend in `src/` builds into a static Appwrite Site.
Appwrite Account handles passwords, email verification, recovery and sessions.
The browser sends a short-lived Appwrite JWT to the Auereo API. The Function
adapter in `functions/auereo-api/src/main.js` forwards requests to `server.js`.
The API stores profiles, preferences, OAuth grants and audit records in the
private TablesDB table `auereo/auereo_store`.

See [APPWRITE-DEPLOY.md](APPWRITE-DEPLOY.md) for the production database, Auth, Appwrite Sites, and `auereo.xyz` deployment procedure.

## Run locally

Requirements: Node.js 20 or newer.

```bash
npm ci
npm run build
npm run dev
```

Open `http://localhost:3001`. Appwrite Account is used for authentication. Without
an `APPWRITE_API_KEY`, Auereo-specific local development data uses `data/store.json`.
The file is ignored by Git and is never included in a deploy.

The server loads `.env.local` or `.env` automatically without overriding variables supplied by your host.

## Transactional email

### Resend email

1. Add `auereo.xyz` in Resend and publish the DNS records Resend provides.
2. Create a Resend API key, then set `RESEND_API_KEY` only in your hosting environment.
3. Set `EMAIL_FROM=Auereo <verify@auereo.xyz>`, `EMAIL_REPLY_TO`, `EMAIL_LOGO_URL`, and `PUBLIC_ORIGIN=https://auereo.xyz`.
4. Restart the Node process after changing environment variables.

Appwrite Auth sends verification and recovery emails. Configure SMTP and templates in Appwrite Console. Resend remains optional for Auereo-specific security notices.

## Storage selection

Auereo chooses storage without requiring configuration:

| Runtime | Credentials | Storage |
| --- | --- | --- |
| Standalone Node.js | No complete DB settings | Local JSON |
| Standalone Node.js | `DB_HOST`, `DB_NAME`, `DB_USER`, and `DB_PASSWORD` | MySQL/MariaDB |

You can explicitly set `AUEREO_STORAGE` to `json` or `mysql`, but automatic
selection is safer for normal deployments.

The default compact-storage policy targets 5,000 accounts inside a 5 GB budget,
caps each user record at 64 KB, retains 50 account events and 100 project log
events, expires transient tokens automatically, and limits each user to 10
interactive sessions and 100 app connections. MySQL persistence upserts only
records whose content changed.

## Validate

```bash
npm run build
node --check server.js
curl http://localhost:3001/api/v1/health
```

See [DEPLOY-SPACESHIP.md](DEPLOY-SPACESHIP.md) for production deployment,
environment variables, custom-domain setup, verification providers, and troubleshooting.
