# Deploy Auereo with Appwrite Sites

Auereo is configured for Appwrite project `6b2ebf4b00153a2d41f7` in Frankfurt. Appwrite Account owns passwords, verification, recovery, and sessions. The static Site calls the `auereo-api` Appwrite Function with short-lived Appwrite JWTs; the Function keeps Auereo-specific OAuth, developer, audit, profile, and preference records in the private `auereo/auereo_store` TablesDB table.

## 1. Add the production Web platform

In Appwrite Console, open **Auereo → Overview → Add platform → Web** and add:

- Name: `Auereo production`
- Hostname: `auereo.xyz` (hostname only, no `https://` and no path)

Also add `*.auereo.xyz` for first-party tools such as `developer.auereo.xyz`. Keep `localhost` separately for local development.

## 2. Create the server-only key and database

Open **Project settings → API keys → Create API key**. Name it `Auereo Site storage` and grant only database/table/column/index setup plus row read/write scopes. Copy it once. Never add it to browser code, Git, or HTML.

On your own terminal, in this project directory:

```bash
export APPWRITE_API_KEY='paste-the-new-server-key'
npm run appwrite:setup
unset APPWRITE_API_KEY
```

Setup is idempotent. It creates the `auereo` database, private `auereo_store` table, free-tier-compatible payload column, and unique bucket/key index. No client role receives direct table permissions. Raw passwords, OAuth client secrets, API keys, recovery codes, and one-time codes are never stored in this table; only salted password hashes or one-way token hashes are persisted where the local compatibility layer needs them.

Appwrite-managed encrypted columns require a paid plan. If the project is later upgraded, a fresh table can opt in by setting `APPWRITE_ENCRYPT_PAYLOAD=true` before setup. This setting cannot retrofit an existing column.

## 3. Harden Appwrite Auth

The security settings are declared in `appwrite.config.json`. Apply them after signing into the CLI:

```bash
appwrite login
appwrite push settings
```

This enables email/password and JWT auth; disables anonymous, phone, magic-link, and email-OTP methods; limits accounts to 5,000 and sessions to 10; enables session alerts; rejects dictionary/personal-data passwords; and keeps four password-history entries. The application also requires 8+ characters with upper/lowercase and a number.

In **Auth → Settings**, configure SMTP and customize Appwrite’s verification/recovery templates. Appwrite sends these messages; `RESEND_API_KEY` is optional for Auereo’s additional security notices.

## 4. Deploy the Site and API Function

From the project directory:

```bash
appwrite login
appwrite push sites --site-id auereo-web --with-variables --activate true
```

The Site uses Node 22, `npm ci`, `npm run build`, and output directory `public`. The build creates extension-free routes such as `/signin`, `/account`, and `/developers`.

Deploy `functions/auereo-api/src/main.js` as function `auereo-api`, with `npm ci` as its build command and Node 22. Give the function only these dynamic-key scopes:

- `databases.read`
- `tables.read`
- `rows.read`
- `rows.write`

Its allowed browser origins include `https://auereo.xyz`, `https://developer.auereo.xyz`, and the Appwrite Site preview domain. Do not put a server API key in Site variables or browser code.

## 5. Connect auereo.xyz and developer.auereo.xyz

Do not attach `auereo.xyz` under **Project settings → Custom domains**; that area is for the Appwrite API and will send the root domain to Appwrite Console. Attach both names under **Sites → Auereo → Domains**.

In Spaceship DNS, remove conflicting `A`, `AAAA`, `ALIAS`, or `CNAME` records for the same host, then add:

| Type | Host | Target |
| --- | --- | --- |
| CNAME/ALIAS | `@` | `appwrite.network` |
| CNAME | `developer` | `appwrite.network` |
| CAA (recommended) | `@` | `0 issue "certainly.com"` |

Spaceship must support CNAME flattening/ALIAS at the apex. Keep any CDN proxy disabled. Return to each pending Site domain in Appwrite and press **Verify**; Appwrite will issue TLS after DNS resolves.

`developer.auereo.xyz/` is routed to the Developer Console by the Site build. The same clean console is also available at `/developers` on the primary domain.

For first-party Appwrite session cookies, open **Project settings → Custom domains**, add `api.auereo.xyz`, and create the displayed CNAME in Spaceship. Once verified, change the endpoint in `src/appwrite-client.js`, `.env.example`, and `appwrite.config.json` to `https://api.auereo.xyz/v1`, rebuild, and redeploy. Keeping app and API under the same parent domain avoids third-party-cookie restrictions.

## 6. Verify production

1. `https://auereo.xyz/` loads the Site with a valid certificate.
2. `https://developer.auereo.xyz/` opens the Developer Console.
3. `https://auereo.xyz/signin`, `/signup`, and `/verify` load without `.html`.
4. Create an account and open the verification email; the callback returns to `https://auereo.xyz/verify`.
5. Sign in, change the display name, upload a small profile image, and reload.
6. Open Sessions and revoke another test session.
7. Create an OAuth project in Developer Portal, then reload to confirm persistence.
8. Test recovery in a private window.

If health reports `storage_unavailable`, check the Function's dynamic key scopes and table configuration. If Appwrite Auth rejects the browser, confirm `auereo.xyz` is registered as a Web platform hostname.
