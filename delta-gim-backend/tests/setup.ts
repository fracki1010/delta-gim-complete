// Provide a valid environment before any module imports `config/env.ts`.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/delta-gim-test';
process.env.PORT ??= '4000';
process.env.CORS_ORIGIN ??= 'http://localhost:5173,https://deltagim.web.app';
// Legacy suites exercise root paths; the prefix contract has its own suite.
process.env.API_BASE_PATH ??= '';

// Auth configuration. Secrets are test-only, deterministic, and >= 32 chars.
process.env.GOOGLE_CLIENT_ID ??= 'test-google-client-id.apps.googleusercontent.com';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-000000000000000000';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-00000000000000000';
process.env.CSRF_SECRET ??= 'test-csrf-secret-00000000000000000000';
// Deterministic 32-byte key for health-data encryption in tests only.
process.env.HEALTH_DATA_KEY ??= Buffer.alloc(32, 7).toString('base64');
process.env.ACCESS_TOKEN_TTL ??= '15m';
process.env.REFRESH_TOKEN_TTL ??= '7d';
process.env.COOKIE_SECURE ??= 'false';
process.env.SUPER_ADMIN_EMAILS ??= 'admin@example.com';
// Give the bootstrap super admin a tenant so tenant-scoped routes are testable.
process.env.SUPER_ADMIN_DEFAULT_TENANT_ID ??= '64b7f0c2f1a2b3c4d5e6f701';
// Legacy suites assert the pending path for unknown identities. The
// self-registration suite opts in with `vi.hoisted` before importing `env`.
process.env.ALLOW_SELF_REGISTRATION ??= 'false';
