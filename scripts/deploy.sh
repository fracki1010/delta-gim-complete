#!/usr/bin/env bash
# Deploy delta-gim: build and push the API image, roll out Cloud Run, then publish
# the SPA to Firebase Hosting. Run from the repository root.
#
# The repository never hardcodes a project ID. Export the variables below in your
# operator shell before running:
#
#   export FIREBASE_PROJECT_ID=<gcp-project-id>
#   export GOOGLE_CLIENT_ID=<web-client-id>.apps.googleusercontent.com
#   export SUPER_ADMIN_EMAILS=<admin@example.com>
#
# Secrets (MONGODB_URI, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, CSRF_SECRET) live in
# Secret Manager; see docs/deployment.md.
set -euo pipefail

: "${FIREBASE_PROJECT_ID:?Set FIREBASE_PROJECT_ID to the GCP project that hosts Cloud Run and Hosting}"
: "${GOOGLE_CLIENT_ID:?Set GOOGLE_CLIENT_ID to the Google Web Client ID}"
: "${SUPER_ADMIN_EMAILS:?Set SUPER_ADMIN_EMAILS to the bootstrap administrator email(s)}"

# Cloud Run and Hosting rewrites require the Blaze plan. Fail fast instead of
# halfway through a deploy when the billing account is still closed.
BILLING_ENABLED="$(gcloud billing projects describe "${FIREBASE_PROJECT_ID}" --format='value(billingEnabled)' 2>/dev/null || echo False)"
if [[ "${BILLING_ENABLED}" != "True" ]]; then
  echo "ERROR: billing is not enabled for ${FIREBASE_PROJECT_ID} (billingEnabled=${BILLING_ENABLED})."
  echo "       Cloud Run + Hosting rewrites need the Blaze plan. Enable billing and rerun."
  exit 1
fi

REGION="${REGION:-southamerica-east1}"
SERVICE="${SERVICE:-delta-gim-api}"
REPOSITORY="${REPOSITORY:-delta-gim}"
TAG="$(git rev-parse --short HEAD)"
IMAGE="${REGION}-docker.pkg.dev/${FIREBASE_PROJECT_ID}/${REPOSITORY}/api:${TAG}"

echo "==> Building and pushing ${IMAGE}"
gcloud auth configure-docker "${REGION}-docker.pkg.dev" --quiet
docker build -f delta-gim-backend/Dockerfile -t "${IMAGE}" .
docker push "${IMAGE}"

echo "==> Deploying Cloud Run service ${SERVICE}"
gcloud run deploy "${SERVICE}" \
  --project "${FIREBASE_PROJECT_ID}" \
  --region "${REGION}" \
  --platform managed \
  --image "${IMAGE}" \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --concurrency 40 \
  --min-instances 0 \
  --max-instances 3 \
  --timeout 300 \
  --cpu-boost \
  --set-env-vars "NODE_ENV=production,API_BASE_PATH=/api,CORS_ORIGIN=https://${FIREBASE_PROJECT_ID}.web.app,COOKIE_SECURE=true,GOOGLE_CLIENT_ID=${GOOGLE_CLIENT_ID},ACCESS_TOKEN_TTL=15m,REFRESH_TOKEN_TTL=7d,SUPER_ADMIN_EMAILS=${SUPER_ADMIN_EMAILS}" \
  --set-secrets "MONGODB_URI=delta-gim-mongodb-uri:latest,JWT_ACCESS_SECRET=delta-gim-jwt-access:latest,JWT_REFRESH_SECRET=delta-gim-jwt-refresh:latest,CSRF_SECRET=delta-gim-csrf:latest" \
  --startup-probe "httpGet.path=/ready,initialDelaySeconds=5,periodSeconds=10,timeoutSeconds=3,failureThreshold=3" \
  --liveness-probe "httpGet.path=/health,initialDelaySeconds=15,periodSeconds=30,timeoutSeconds=3,failureThreshold=3"

echo "==> Building the frontend bundle (same-origin /api)"
VITE_GOOGLE_CLIENT_ID="${GOOGLE_CLIENT_ID}" npm run build --workspace delta-gim-front-end

echo "==> Publishing Hosting for project ${FIREBASE_PROJECT_ID} (full app config)"
firebase deploy --only hosting --project "${FIREBASE_PROJECT_ID}" --config firebase.prod.json

echo "==> Done: https://${FIREBASE_PROJECT_ID}.web.app"
