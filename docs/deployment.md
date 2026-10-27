# Deployment Runbook

delta-gim runs as a Cloud Run backend behind Firebase Hosting. Hosting serves the
Vite SPA from `delta-gim-front-end/dist` and rewrites `/api/**` to the Cloud Run
service with the prefix intact, so session cookies stay first-party.

## Current production topology

- **App:** `https://deltagim.web.app` — Firebase Hosting serves the Vite SPA from
  `delta-gim-front-end/dist`, built with `VITE_API_URL=https://delta.padexa.online/api`.
- **API:** `https://delta.padexa.online` — the Docker stack on the user's server.
  Cross-origin calls authenticate with **Bearer tokens** (`Authorization`), so
  Safari/iOS third-party-cookie blocking does not apply.
- **Same-origin fallback:** `https://delta.padexa.online` also serves the SPA (built
  without `VITE_API_URL`, so `/api` stays relative) and keeps working.
- **Google OAuth:** the Web Client ID must list `https://deltagim.web.app` **and**
  `https://delta.padexa.online` under *Authorized JavaScript origins*.

### Deploying the Firebase SPA

```bash
VITE_API_URL="https://delta.padexa.online/api" \
VITE_GOOGLE_CLIENT_ID="<web-client-id>" \
npm run build -w delta-gim-front-end

firebase deploy --only hosting --config firebase.webapp.json --project deltagim
```

- `firebase.webapp.json` is the real SPA config (no `/api` rewrite; the bundle calls
  the API cross-origin).
- `firebase.json` is the legacy redirect config; `firebase.prod.json` is the
  Cloud Run variant (not used).
- The backend must allow `https://deltagim.web.app` in `CORS_ORIGIN`
  (comma-separated list).

## Prerequisites

- Firebase project on the Blaze plan, same GCP project as Cloud Run.
- `firebase login`, `gcloud auth login`, and Docker running locally.
- Artifact Registry repository (create once):

  ```bash
  gcloud artifacts repositories create delta-gim \
    --repository-format=docker \
    --location=southamerica-east1
  ```

- Bind the Hosting project once (never commit the resolved binding):

  ```bash
  firebase use --add      # alias: production, project: <real-project-id>
  firebase use production
  ```

- Operator shell values for the script: `FIREBASE_PROJECT_ID`, `GOOGLE_CLIENT_ID`,
  `SUPER_ADMIN_EMAILS`. `scripts/deploy.sh` fails fast when any is missing.

## Secrets

Create these Secret Manager secrets and grant the Cloud Run runtime service
account `roles/secretmanager.secretAccessor`:

| Secret name             | Value                     |
| ----------------------- | ------------------------- |
| `delta-gim-mongodb-uri` | MongoDB Atlas SRV URI     |
| `delta-gim-jwt-access`  | Access-token signing key  |
| `delta-gim-jwt-refresh` | Refresh-token signing key |
| `delta-gim-csrf`        | CSRF signing key          |

Public values travel as plain Cloud Run env vars (`API_BASE_PATH`, `CORS_ORIGIN`,
`COOKIE_SECURE`, `GOOGLE_CLIENT_ID`, TTLs, `SUPER_ADMIN_EMAILS`). Never commit
secret values, and never bake them into the image or `firebase.json`.

## Atlas network posture (MVP)

- Dedicated user `delta_gim_app` with `readWrite` on `delta_gim` only; TLS enforced.
- Cloud Run egress IPs are dynamic, so the MVP allowlist is `0.0.0.0/0`.
- Hardening path: Serverless VPC connector + Cloud NAT static IP, then narrow the
  allowlist to that IP.
- Rotate the Atlas password immediately if a connection URI is ever exposed.

## Budget guard

In Billing → Budgets & alerts, create a project-scoped monthly budget with email
alerts at 50%, 90%, and 100%. `--max-instances 3` in `scripts/deploy.sh` is the
runtime cost guard.

## Deploy order

Backend first so the Hosting rewrite always has a live target:

```bash
# 1. Backend: build + push image, deploy Cloud Run (max-instances 3)
FIREBASE_PROJECT_ID=... GOOGLE_CLIENT_ID=... SUPER_ADMIN_EMAILS=... ./scripts/deploy.sh

# 2. Verify readiness before publishing the SPA
curl -fsS "https://delta-gim-api-<hash>-<region>.a.run.app/ready"

# 3. Frontend + Hosting (also run by the script after the backend step)
VITE_GOOGLE_CLIENT_ID="$GOOGLE_CLIENT_ID" npm run build --workspace delta-gim-front-end
firebase deploy --only hosting --project "$FIREBASE_PROJECT_ID"
```

Leave `VITE_API_URL` unset for production: the bundle targets same-origin `/api`.
A production build without `VITE_GOOGLE_CLIENT_ID` still ships, but the login page
renders an explicit configuration error instead of a non-functional button.

## Rollback

| Layer     | Action                                                                                                       |
| --------- | ------------------------------------------------------------------------------------------------------------ |
| Hosting   | `firebase hosting:rollback --project "$FIREBASE_PROJECT_ID"`                                                 |
| Cloud Run | `gcloud run services update-traffic delta-gim-api --to-revisions <previous>=100 --region southamerica-east1` |
| Cost stop | `gcloud run services delete delta-gim-api --region southamerica-east1`                                       |
| Code      | Revert the offending commit, then redeploy                                                                   |

If secret leakage is suspected, disable the affected secret version and rotate
the credential before the next deploy.
