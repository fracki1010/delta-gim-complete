// Provide a valid environment before any module imports `config/env.ts`.
process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/delta-gim-test';
process.env.PORT ??= '4000';
process.env.CORS_ORIGIN ??= 'http://localhost:5173';
