import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { Router, type Express } from 'express';

import type { CookieConfig } from './auth/cookies.js';
import { createGoogleTokenVerifier } from './auth/google-verifier.js';
import type { GoogleTokenVerifier } from './auth/google-token-verifier.js';
import { createTokenService, parseDuration } from './auth/tokens.js';
import { allowedOrigins, env } from './config/env.js';
import { createEventBus, type EventBus } from './live/event-bus.js';
import { createEventController } from './live/events.controller.js';
import { createEventRouter } from './live/events.routes.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { createCsrfProtection } from './middleware/csrf.js';
import { errorHandler } from './middleware/error-handler.js';
import { notFound } from './middleware/not-found.js';
import { createRateLimiter } from './middleware/rate-limit.js';
import { requestContext } from './middleware/request-context.js';
import { requestLogger } from './middleware/request-logger.js';
import { createSecurityHeaders } from './middleware/security-headers.js';
import { createActivityController } from './modules/activities/activity.controller.js';
import { createActivityRouter } from './modules/activities/activity.routes.js';
import { createActivityScheduleService } from './modules/activities/activity-schedule.service.js';
import { createActivityService } from './modules/activities/activity.service.js';
import { createAnalyticsController } from './modules/analytics/analytics.controller.js';
import { createAnalyticsRouter } from './modules/analytics/analytics.routes.js';
import { createAnalyticsService } from './modules/analytics/analytics.service.js';
import { createAuthController } from './modules/auth/auth.controller.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAuthService } from './modules/auth/auth.service.js';
import { createBookingController } from './modules/bookings/bookings.controller.js';
import { createBookingRouter } from './modules/bookings/bookings.routes.js';
import { createBookingService } from './modules/bookings/bookings.service.js';
import { createCashController } from './modules/cash/cash.controller.js';
import { createCashRouter } from './modules/cash/cash.routes.js';
import { createCashService } from './modules/cash/cash.service.js';
import { getReady } from './modules/health/health.controller.js';
import { healthRouter } from './modules/health/health.routes.js';
import { createInvitationController } from './modules/invitations/invitation.controller.js';
import { createInvitationRouter } from './modules/invitations/invitation.routes.js';
import { createInvitationService } from './modules/invitations/invitation.service.js';
import { createNotificationController } from './modules/notifications/notifications.controller.js';
import { createNotificationPort } from './modules/notifications/notifications.port.js';
import { createNotificationRouter } from './modules/notifications/notifications.routes.js';
import { createPushController } from './modules/push/push.controller.js';
import { createPushRouter } from './modules/push/push.routes.js';
import { pushSender } from './modules/push/push.service.js';
import { createNotificationService } from './modules/notifications/notifications.service.js';
import { createPassController } from './modules/passes/passes.controller.js';
import { createPassRouter } from './modules/passes/passes.routes.js';
import { createPassService } from './modules/passes/passes.service.js';
import { createRegistrationTokenController } from './modules/registration-tokens/registration-token.controller.js';
import { createRegistrationTokenRouter } from './modules/registration-tokens/registration-token.routes.js';
import { createRegistrationTokenService } from './modules/registration-tokens/registration-token.service.js';
import { createSessionController } from './modules/sessions/sessions.controller.js';
import { createSessionRouter } from './modules/sessions/sessions.routes.js';
import { createSessionService } from './modules/sessions/sessions.service.js';
import { createSettingsController } from './modules/settings/settings.controller.js';
import { createSettingsRouter } from './modules/settings/settings.routes.js';
import { createSettingsService } from './modules/settings/settings.service.js';
import { createUserController } from './modules/users/users.controller.js';
import { createUserRouter } from './modules/users/users.routes.js';
import { createUserService } from './modules/users/users.service.js';
import { createWaitlistController } from './modules/waitlist/waitlist.controller.js';
import { createWaitlistRouter } from './modules/waitlist/waitlist.routes.js';
import { createWaitlistService } from './modules/waitlist/waitlist.service.js';

export interface BuildAppOptions {
  /** Injected Google verifier. Tests always stub this so no request reaches Google. */
  verifier?: GoogleTokenVerifier;
  /** Override the feature-router prefix; defaults to `env.API_BASE_PATH`. */
  apiBasePath?: string;
  /**
   * Injected live event bus. Tests provide their own so they can publish
   * deterministically; production gets one private in-process instance.
   */
  eventBus?: EventBus;
  /** Override `TRUST_PROXY`; tests use it to simulate distinct client IPs. */
  trustProxy?: boolean;
  /**
   * Override rate-limit defaults. Tests enable it and can inject a clock to
   * exercise window resets without waiting in real time.
   */
  rateLimit?: {
    enabled?: boolean;
    authMax?: number;
    authWindowMs?: number;
    qrMax?: number;
    qrWindowMs?: number;
    now?: () => number;
  };
}

/** Session cookie and token lifetimes derived from the validated environment. */
function sessionConfig(): CookieConfig {
  return {
    secure: env.COOKIE_SECURE,
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
    accessTtlMs: parseDuration(env.ACCESS_TOKEN_TTL),
    refreshTtlMs: parseDuration(env.REFRESH_TOKEN_TTL),
  };
}

/**
 * Build the Express app. Kept side-effect free (no `listen`, no DB connect) so
 * tests can drive it directly with Supertest.
 */
export function buildApp(options: BuildAppOptions = {}): Express {
  const app = express();
  const cookies = sessionConfig();
  const tokens = createTokenService({
    accessSecret: env.JWT_ACCESS_SECRET,
    refreshSecret: env.JWT_REFRESH_SECRET,
    accessTtlMs: cookies.accessTtlMs,
    refreshTtlMs: cookies.refreshTtlMs,
  });
  const verifier = options.verifier ?? createGoogleTokenVerifier(env.GOOGLE_CLIENT_ID);
  const authenticate = createAuthenticate(tokens);
  const eventBus = options.eventBus ?? createEventBus();

  const apiBase = options.apiBasePath ?? env.API_BASE_PATH;

  // Rate limiting is on in production and development; tests stay unthrottled
  // unless a suite opts in through `options.rateLimit.enabled`.
  const rateLimit = options.rateLimit;
  const rateLimitEnabled = rateLimit?.enabled ?? env.RATE_LIMIT_ENABLED ?? env.NODE_ENV !== 'test';
  const now = rateLimit?.now;

  const authRateLimiter = createRateLimiter({
    bucket: 'auth',
    enabled: rateLimitEnabled,
    max: rateLimit?.authMax ?? env.AUTH_RATE_LIMIT_MAX,
    windowMs: rateLimit?.authWindowMs ?? env.AUTH_RATE_LIMIT_WINDOW_MS,
    ...(now ? { now } : {}),
  });
  const qrRateLimiter = createRateLimiter({
    bucket: 'users:by-qr',
    enabled: rateLimitEnabled,
    max: rateLimit?.qrMax ?? env.QR_RATE_LIMIT_MAX,
    windowMs: rateLimit?.qrWindowMs ?? env.QR_RATE_LIMIT_WINDOW_MS,
    ...(now ? { now } : {}),
  });

  // In-app notifications are best-effort, so every producer receives the same
  // service and owns its own failure handling.
  const notificationService = createNotificationService();
  // One adapter instance feeds every best-effort inbox producer.
  const notificationPort = createNotificationPort(notificationService);

  // One pass ledger shared by bookings and the cancellation cascade so credit
  // consumption and refunds always use the same implementation.
  const settingsService = createSettingsService();
  const passService = createPassService({ notificationService, settingsService });
  // The attendance window reads the tenant's check-in grace from settings, so
  // bookings and the settings router share a single service instance.

  const registrationTokenService = createRegistrationTokenService(tokens);
  const authController = createAuthController(
    createAuthService({ verifier, tokens, registrationInvites: registrationTokenService }),
    cookies,
  );

  // The activity schedule reuses the session agenda so shared-pool availability
  // stays consistent with `GET /sessions`; both routers share the same instance.
  const activityService = createActivityService();
  const sessionService = createSessionService({
    passService,
    notificationService,
    notificationPort,
  });
  const activityController = createActivityController(
    activityService,
    createActivityScheduleService({ activityService, sessionService }),
  );
  const analyticsController = createAnalyticsController(createAnalyticsService());
  const passController = createPassController(passService, eventBus);
  const sessionController = createSessionController(sessionService, eventBus);
  const bookingController = createBookingController(
    createBookingService({
      passService,
      settingsService,
      notificationPort,
    }),
    eventBus,
  );
  const waitlistController = createWaitlistController(
    createWaitlistService({ settingsService }),
    eventBus,
  );
  const invitationController = createInvitationController(
    createInvitationService({ settingsService }),
  );
  const registrationTokenController = createRegistrationTokenController(registrationTokenService);
  const userController = createUserController(createUserService());
  const cashController = createCashController(createCashService());
  const settingsController = createSettingsController(settingsService);
  const notificationController = createNotificationController(notificationService);
  const pushController = createPushController(pushSender);
  const eventController = createEventController(eventBus);

  app.disable('x-powered-by');
  // Behind nginx the socket peer is the proxy; trust its X-Forwarded-For so
  // rate limits key on the real client instead of every visitor sharing one IP.
  if (options.trustProxy ?? env.TRUST_PROXY) {
    app.set('trust proxy', true);
  }
  app.use(createSecurityHeaders(apiBase));
  app.use(requestLogger);
  app.use(
    cors({
      origin: allowedOrigins(),
      credentials: true,
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
    }),
  );
  app.use(cookieParser());
  app.use(express.json());
  app.use(requestContext);

  app.use(createCsrfProtection(apiBase));

  const api = Router();
  api.use('/auth', createAuthRouter(authController, authenticate, authRateLimiter));
  api.use('/activities', createActivityRouter(activityController, authenticate));
  api.use('/analytics', createAnalyticsRouter(analyticsController, authenticate));
  api.use('/passes', createPassRouter(passController, authenticate));
  api.use('/sessions', createSessionRouter(sessionController, authenticate));
  // Booking and waitlist routers own both the session-scoped and self-scoped
  // paths, so each is mounted exactly once at the API-router root.
  api.use(createBookingRouter(bookingController, authenticate));
  api.use(createWaitlistRouter(waitlistController, authenticate));
  api.use('/invitations', createInvitationRouter(invitationController, authenticate));
  api.use(
    '/registration-tokens',
    createRegistrationTokenRouter(registrationTokenController, authenticate),
  );
  api.use('/users', createUserRouter(userController, authenticate, qrRateLimiter));
  api.use('/cash', createCashRouter(cashController, authenticate));
  api.use('/settings', createSettingsRouter(settingsController, authenticate));
  api.use('/notifications', createNotificationRouter(notificationController, authenticate));
  api.use('/push', createPushRouter(pushController, authenticate));
  api.use('/events', createEventRouter(eventController, authenticate));

  // Exactly one feature mount; an empty prefix serves proxy-stripped paths.
  app.use(apiBase === '' ? '/' : apiBase, api);

  // Probes live outside the prefix so platform checks never depend on it.
  app.use('/health', healthRouter);
  app.get('/ready', getReady);

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
