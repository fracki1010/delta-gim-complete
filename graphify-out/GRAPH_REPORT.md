# Graph Report - delta-gim  (2026-12-07)

## Corpus Check
- 410 files · ~211,892 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 19 file(s) not represented in the graph (top: (none) 10, .example 3, .conf 2)

## Summary
- 2848 nodes · 9247 edges · 116 communities (107 shown, 9 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 153 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Activities and booking model (back)
- Backend app bootstrap and config
- Team and role management (front)
- Front-end routing and pages
- Admin schedule tests
- Front-end routes and query setup
- Auth session and API (front)
- Activity catalog and appearance
- MUI theme and design tokens
- Member sessions and toasts
- Date and agenda utilities
- Analytics (back)
- Motion and activity detail UI
- Express app and event routing
- Passes and booking status
- Backend test seeds and helpers
- Activities API client
- Member and staff card components
- Activity controller (back)
- Notifications
- Community 20
- Community 21
- Community 22
- Community 23
- Community 24
- Community 25
- Community 26
- Community 27
- Community 28
- Community 29
- Community 30
- Community 31
- Community 32
- Community 33
- Community 34
- Community 35
- Community 36
- Community 37
- Community 38
- Community 39
- Community 40
- Community 41
- Community 42
- Community 43
- Community 44
- Community 45
- Community 46
- Community 47
- Community 48
- Community 49
- Community 50
- Community 51
- Community 52
- Community 53
- Community 54
- Community 55
- Community 56
- Community 57
- Community 58
- Community 59
- Community 60
- Community 61
- Community 62
- Community 63
- Community 64
- Community 65
- Community 66
- Community 67
- Community 68
- Community 69
- Community 70
- Community 71
- Community 72
- Community 73
- Community 74
- Community 75
- Community 76
- Community 77
- Community 78
- Community 79
- Community 80
- Community 81
- Community 82
- Community 83
- Community 84
- Community 85
- Community 86
- Community 87
- Community 88
- Community 89
- Community 90
- Community 91
- Community 92
- Community 93
- Community 94
- Community 95
- Community 96
- Community 97
- Community 98
- Community 99
- Community 100
- Community 101
- Community 102
- Community 103
- Community 104
- Community 105
- Community 106
- Community 107
- Community 108
- Community 109
- Community 110
- Community 111
- Community 112
- Community 113

## God Nodes (most connected - your core abstractions)
1. `AppError` - 112 edges
2. `buildApp()` - 98 edges
3. `@mui/material` - 97 edges
4. `MaterialSymbol()` - 96 edges
5. `mongoose` - 93 edges
6. `writeHeaders()` - 71 edges
7. `react` - 62 edges
8. `SchedulePage()` - 55 edges
9. `react-router` - 54 edges
10. `AuthProvider()` - 52 edges

## Surprising Connections (you probably didn't know these)
- `AuthUser` --references--> `RefreshSessionPayload`  [EXTRACTED]
  delta-gim-front-end/src/features/auth/types.ts → delta-gim-front-end/src/lib/api-client.ts
- `AppError` --calls--> `activityNotFound()`  [EXTRACTED]
  delta-gim-backend/src/errors/app-error.ts → delta-gim-backend/src/modules/activities/activity.service.ts
- `AppError` --calls--> `assertDefaultCoach()`  [EXTRACTED]
  delta-gim-backend/src/errors/app-error.ts → delta-gim-backend/src/modules/activities/activity.service.ts
- `AppError` --calls--> `resolveRange()`  [EXTRACTED]
  delta-gim-backend/src/errors/app-error.ts → delta-gim-backend/src/modules/analytics/analytics.service.ts
- `AppError` --calls--> `assertActive()`  [EXTRACTED]
  delta-gim-backend/src/errors/app-error.ts → delta-gim-backend/src/modules/auth/auth.service.ts

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Delta logo composition** — delta_gim_front_end_public_logo_delta_wordmark, delta_gim_front_end_public_logo_delta_yellow_delta_glyph, delta_gim_front_end_public_logo_delta_flanking_brackets [EXTRACTED 1.00]

## Communities (116 total, 9 thin omitted)

### Community 0 - "Activities and booking model (back)"
Cohesion: 0.07
Nodes (67): ActivityModel, activitySchema, Booking, BOOKING_CANCELLED_BY, BookingModel, bookingSchema, Pass, PASS_TYPES (+59 more)

### Community 1 - "Backend app bootstrap and config"
Cohesion: 0.06
Nodes (61): buildApp(), sessionConfig(), createTokenService(), parseDuration(), allowedOrigins(), connect(), disconnect(), READY_STATES (+53 more)

### Community 2 - "Team and role management (front)"
Cohesion: 0.05
Nodes (78): TeamPage, highestRole(), isSuperAdmin(), roleLabel(), AssignRoleDialog(), initialOf(), formatDate(), initialOf() (+70 more)

### Community 3 - "Front-end routing and pages"
Cohesion: 0.07
Nodes (57): ActivityDetailPage, BookingPage, DeferredRoute(), HelpPage, LoginPage, MisClasesPage, SchedulePage, SessionDetailPage (+49 more)

### Community 4 - "Admin schedule tests"
Cohesion: 0.04
Nodes (40): ACTIVITY, admin, COACH, coachUser, CROSS_ACTIVITY, FUNCIONAL_ACTIVE, FUNCIONAL_INACTIVE, json() (+32 more)

### Community 5 - "Front-end routes and query setup"
Cohesion: 0.07
Nodes (40): routes, AuthProvider(), createQueryClient(), activity, json(), member, renderAt(), scheduleFixture() (+32 more)

### Community 6 - "Auth session and API (front)"
Cohesion: 0.10
Nodes (37): AuthSession, bootstrapSession(), getCurrentUser(), isRefreshRejected(), loginWithGoogle(), logoutSession(), SessionUnavailableError, AuthTokens (+29 more)

### Community 7 - "Activity catalog and appearance"
Cohesion: 0.08
Nodes (44): ActivitiesPage, ACTIVITY_CATEGORY_ICONS, ACTIVITY_CATEGORY_LABELS, ACTIVITY_ICONS, ActivityColorSwatch, ActivityIconOption, CATEGORY_COLORS, ActivityCategory (+36 more)

### Community 8 - "MUI theme and design tokens"
Cohesion: 0.06
Nodes (36): @mui/material/styles, CssThemeVariables, Theme, ThemeOptions, theme, brandTokens, BrandTokens, admin (+28 more)

### Community 9 - "Member sessions and toasts"
Cohesion: 0.09
Nodes (42): MySessionsPage, ERROR_MESSAGES, ToastMessage, ToastProps, todayDateKey(), useBookOnBehalf(), BookMemberSessionDialog(), BookMemberSessionDialogProps (+34 more)

### Community 10 - "Date and agenda utilities"
Cohesion: 0.10
Nodes (45): addDaysToKey(), localDateKey(), parseDateKey(), startOfWeek(), toDateKeyFromParts(), agendaRange(), formatDayShort(), formatWeekMonths() (+37 more)

### Community 11 - "Analytics (back)"
Cohesion: 0.06
Nodes (32): AnalyticsController, createAnalyticsController(), tenantOf(), AnalyticsOverview, analyticsOverviewQuery, AnalyticsOverviewQuery, BookingMetrics, CapacityMetrics (+24 more)

### Community 12 - "Motion and activity detail UI"
Cohesion: 0.12
Nodes (36): staggerDelay(), Toast(), useActivities(), ActivityDetailPage(), describeCredits(), InfoItem(), InfoItemProps, ActivityFilter (+28 more)

### Community 13 - "Express app and event routing"
Cohesion: 0.16
Nodes (30): createEventRouter(), Express, Request, RequestContext, requestContext(), requireRole(), requireTenant(), BASE_HEADERS (+22 more)

### Community 14 - "Passes and booking status"
Cohesion: 0.09
Nodes (36): BookingStatus, EMPTY_SUMMARY, grantPass(), HistoryEnvelope, limitQuery(), listMyPasses(), listMyPassHistory(), listUserPasses() (+28 more)

### Community 15 - "Backend test seeds and helpers"
Cohesion: 0.07
Nodes (36): pastDate(), seedTenantSettings(), seedUser(), writeHeaders(), app, bookOnBehalfRequest(), bookRequest(), cancelRequest() (+28 more)

### Community 16 - "Activities API client"
Cohesion: 0.08
Nodes (37): ActivitiesEnvelope, ActivityEnvelope, createActivity(), deactivateActivity(), getActivities(), getActivitySchedule(), ListActivitiesOptions, updateActivity() (+29 more)

### Community 17 - "Member and staff card components"
Cohesion: 0.10
Nodes (39): UserStatus, AssignRoleDialogProps, HealthRecordFormDialogProps, HealthRecordSummaryProps, MemberPassesPanelProps, StaffCardProps, InvitableRole, getMyHealth() (+31 more)

### Community 18 - "Activity controller (back)"
Cohesion: 0.10
Nodes (30): ACTIVITY_CATEGORIES, ACTIVITY_COLOR_PATTERN, ActivityController, createActivityController(), isStaff(), STAFF_ROLES, tenantOf(), ActivityScheduleService (+22 more)

### Community 19 - "Notifications"
Cohesion: 0.08
Nodes (28): Notification, NOTIFICATION_READ_RETENTION_DAYS, NOTIFICATION_TYPES, NotificationModel, notificationSchema, SessionRuleModel, sessionRuleSchema, UserModel (+20 more)

### Community 20 - "Community 20"
Cohesion: 0.08
Nodes (29): RequireRoleProps, UserEnvelope, AuthProviderProps, AuthUser, Role, { apiFetch }, baseMovement, register (+21 more)

### Community 21 - "Community 21"
Cohesion: 0.09
Nodes (28): GoogleIdentity, INVITATION_STATUSES, InvitationModel, invitationSchema, RefreshToken, RefreshTokenModel, refreshTokenSchema, TenantCounter (+20 more)

### Community 22 - "Community 22"
Cohesion: 0.07
Nodes (34): ACCESS_TOKEN_TYPE, accessClaimsSchema, assertSecret(), DEFAULT_REGISTRATION_TTL_MS, hashToken(), PERMANENT_REGISTRATION_TTL_MS, REFRESH_TOKEN_TYPE, refreshClaimsSchema (+26 more)

### Community 23 - "Community 23"
Cohesion: 0.08
Nodes (23): EventBus, LIVE_TOPICS, LiveTopic, createEventController(), EventController, tenantOf(), WaitlistStatus, actorOf() (+15 more)

### Community 24 - "Community 24"
Cohesion: 0.08
Nodes (27): @react-oauth/google@^0.13.5, ErrorBoundary, ErrorBoundaryProps, ErrorBoundaryState, ErrorFallback(), RouteErrorBoundary(), AppProviders(), LiveEvents() (+19 more)

### Community 25 - "Community 25"
Cohesion: 0.11
Nodes (24): CASH_MOVEMENT_KINDS, CashMovement, CashMovementKind, cashMovementSchema, PaymentMethod, SalesRow, actorOf(), CashController (+16 more)

### Community 26 - "Community 26"
Cohesion: 0.10
Nodes (25): AccessTokenClaims, verifyWithSchema(), mapVerificationError(), AppError, createAuthenticate(), Express, Request, readBearerToken() (+17 more)

### Community 27 - "Community 27"
Cohesion: 0.09
Nodes (20): index.html (DELTA GIM entry page), #app-splash boot splash, Google Fonts (Space Grotesk, Lexend), #root React mount point, Splash safety-net timeout (8s), logo-delta.svg, App(), attemptChunkReload() (+12 more)

### Community 28 - "Community 28"
Cohesion: 0.12
Nodes (30): ClientsPage, MemberDetailPage, CreditBalanceTile(), DetailLine(), HealthRecordSummary(), MemberStatusRowProps, MEDICAL_STATUS_META, StatusMeta (+22 more)

### Community 29 - "Community 29"
Cohesion: 0.09
Nodes (22): Env, env, logger, Logger, requestLogger(), requestPath(), sanitizedPath(), createNotificationPort() (+14 more)

### Community 30 - "Community 30"
Cohesion: 0.10
Nodes (24): PAYMENT_METHODS, RefundBookingCreditInput, actorOf(), createPassController(), PassController, tenantOf(), creditKindOf(), CreditMovementType (+16 more)

### Community 31 - "Community 31"
Cohesion: 0.12
Nodes (26): MaterialSymbol(), MaterialSymbolProps, ACTIVITY_COLOR_SWATCHES, GreetingCard(), GreetingCardProps, WhatsAppBanner(), ContactCard(), FaqItem (+18 more)

### Community 32 - "Community 32"
Cohesion: 0.12
Nodes (32): AgendaFilters, cancelSession(), createSession(), deactivateSessionRule(), deleteSessionRule(), generateSessions(), getAgenda(), listSessionRules() (+24 more)

### Community 33 - "Community 33"
Cohesion: 0.10
Nodes (27): CREDIT_KINDS, CreditPackage, creditPackageSchema, DEFAULT_TENANT_TIMEZONE, TenantSettings, tenantSettingsSchema, BookingServiceDeps, createSettingsController() (+19 more)

### Community 34 - "Community 34"
Cohesion: 0.11
Nodes (32): SessionRule, addUtcDays(), buildRuleKey(), dateOnlyToUtcDate(), endOfNextUtcMonth(), endOfUtcMonth(), ensureInfiniteRules(), isBulkDuplicateKeyError() (+24 more)

### Community 35 - "Community 35"
Cohesion: 0.11
Nodes (23): Role, BOOKING_STATUSES, Invitation, actorOf(), BookingController, createBookingController(), tenantOf(), attendanceBody (+15 more)

### Community 36 - "Community 36"
Cohesion: 0.11
Nodes (27): SettingsPage, CREDIT_KIND_META, CreditKindMeta, CreditBalanceTileProps, CreditKind, SettingsEnvelope, updateSettings(), useUpdateSettings() (+19 more)

### Community 37 - "Community 37"
Cohesion: 0.09
Nodes (18): BuildAppOptions, GoogleTokenVerifier, assertVerifiedEmail(), createGoogleTokenVerifier(), GoogleIdTokenPayload, IdTokenVerifierClient, mapGooglePayload(), UNVERIFIED_EMAIL_MESSAGE (+10 more)

### Community 38 - "Community 38"
Cohesion: 0.15
Nodes (22): accessCookieOptions(), clearCookieOptions(), COOKIE_NAMES, CookieConfig, CookieOptionsInput, createCookieOptions(), csrfCookieOptions(), refreshCookieOptions() (+14 more)

### Community 39 - "Community 39"
Cohesion: 0.12
Nodes (27): ActivityCategory, SessionSource, SessionStatus, SessionController, agendaBoundary, cancelSessionBody, CancelSessionBody, createSessionBody (+19 more)

### Community 40 - "Community 40"
Cohesion: 0.12
Nodes (21): NotificationType, actorOf(), createNotificationController(), NotificationController, tenantOf(), CreateNotificationInput, DEFAULT_NOTIFICATION_LIMIT, ListMyNotificationsOptions (+13 more)

### Community 41 - "Community 41"
Cohesion: 0.14
Nodes (23): CREDIT_COLOR, CREDIT_MOVEMENT_LABELS, CreditHistory(), MOVEMENT_ICONS, signedCredits(), PassList(), STATUS_TONE, useUserPasses() (+15 more)

### Community 42 - "Community 42"
Cohesion: 0.10
Nodes (26): renderAt(), renderPage(), ada, json(), makePass(), member, movements, reception (+18 more)

### Community 43 - "Community 43"
Cohesion: 0.13
Nodes (23): Activity, CreditKind, ActivityLike, activateBooking(), chargeActivity(), ChargeActivityInput, ChargeResult, isNoCreditError() (+15 more)

### Community 44 - "Community 44"
Cohesion: 0.15
Nodes (21): attendanceClosesAt(), attendanceOpensAt(), toBookingView(), BOOKABLE_STATUSES, createBookingService(), bookForUser(), refundOrphanCredit(), isDuplicateKeyError() (+13 more)

### Community 45 - "Community 45"
Cohesion: 0.11
Nodes (18): MemberLayout, baseSx, BrandLogo(), BrandLogoProps, PageTransition(), PageTransitionProps, MEMBER_CONTENT_MAX_WIDTH, BOOKING (+10 more)

### Community 46 - "Community 46"
Cohesion: 0.10
Nodes (24): description, devDependencies, jsdom@^30.1.3, @testing-library/jest-dom@^7.0.1, @testing-library/react@^16.3.3, @testing-library/user-event@^14.6.8, @types/node@^26.6.5, @types/qrcode@^1.5.6 (+16 more)

### Community 47 - "Community 47"
Cohesion: 0.13
Nodes (22): BottomSheet(), BottomSheetProps, describeMutationError(), describeCredits(), durationMinutes(), formatSessionDate(), InfoItem(), InfoItemProps (+14 more)

### Community 48 - "Community 48"
Cohesion: 0.14
Nodes (20): listMyNotifications(), ListNotificationsOptions, markAllNotificationsRead(), markNotificationRead(), NotificationsEnvelope, EmptyState(), formatRelativeDate(), NotificationBell() (+12 more)

### Community 49 - "Community 49"
Cohesion: 0.15
Nodes (21): CashPage, paymentMethodLabel(), CASH_PRESET_LABELS, CASH_PRESETS, cashRangeForPreset(), ResolvedCashRange, startOfDay(), startOfMonth() (+13 more)

### Community 50 - "Community 50"
Cohesion: 0.14
Nodes (21): ProfilePage, activePassLabel(), aptoTone(), initialOf(), LoadingState(), ProfilePage(), ContactFields(), ContactFieldsProps (+13 more)

### Community 51 - "Community 51"
Cohesion: 0.16
Nodes (19): HealthRecord, UserController, HEALTH_RECORD_ROLES, healthContact, healthRecordBody, HealthRecordBody, healthText, listUsersQuery (+11 more)

### Community 52 - "Community 52"
Cohesion: 0.17
Nodes (21): AttendanceInput, bookOnBehalf(), bookSession(), cancelBooking(), listMyBookings(), markAttendance(), removeFromSession(), adjustAgenda() (+13 more)

### Community 53 - "Community 53"
Cohesion: 0.17
Nodes (20): AttendanceStatus, ConfirmDialog(), ConfirmDialogProps, attendanceError(), initialOf(), memberName(), removalDescription(), removalError() (+12 more)

### Community 54 - "Community 54"
Cohesion: 0.17
Nodes (20): UserStatus, AccessTokenInput, User, acceptInvitation(), Grant, grantFromRegistration(), profileOf(), ProvisionOptions (+12 more)

### Community 55 - "Community 55"
Cohesion: 0.19
Nodes (16): AvailabilityBadge(), AvailabilityBadgeProps, ClassCard(), ClassCardProps, formatTimeParts(), timeFormatter(), timeFormatters, TimeParts (+8 more)

### Community 56 - "Community 56"
Cohesion: 0.17
Nodes (13): RegistrationRole, RegistrationGrant, actorOf(), createRegistrationTokenController(), RegistrationTokenController, tenantOf(), createRegistrationTokenBody, CreateRegistrationTokenBody (+5 more)

### Community 57 - "Community 57"
Cohesion: 0.19
Nodes (13): InvitationStatus, createInvitationController(), InvitationController, tenantOf(), createInvitationBody, CreateInvitationBody, InvitableRole, invitationIdParams (+5 more)

### Community 58 - "Community 58"
Cohesion: 0.14
Nodes (14): resolveDefaultCoach(), DeleteRuleResult, SuspendSessionsResult, toSessionView(), countWaitingBySession(), enrichSessionView(), enrichSessionViews(), MAX_AGENDA_DAYS (+6 more)

### Community 59 - "Community 59"
Cohesion: 0.12
Nodes (14): BookingEnvelope, BookingsEnvelope, MutationSnapshot, Booking, BookingCancelledBy, StubOptions, activities, json() (+6 more)

### Community 60 - "Community 60"
Cohesion: 0.24
Nodes (14): decryptField(), encryptField(), parseFieldKey(), key(), openHealthRecord(), openMedicalExpiry(), RevealedUser, revealUser() (+6 more)

### Community 61 - "Community 61"
Cohesion: 0.16
Nodes (15): BookingCancelledBy, BookingStatus, ActivateBookingInput, BookingRecord, BookingLike, HistoryBookingLike, HistorySessionLike, limitMovements() (+7 more)

### Community 62 - "Community 62"
Cohesion: 0.20
Nodes (15): INVITABLE_ROLES, canReadHealthRecord(), HealthSummary, isoOrNull(), ListUsersQuery, MedicalState, medicalStatusOf(), toHealthRecordView() (+7 more)

### Community 63 - "Community 63"
Cohesion: 0.18
Nodes (14): CoachPage, CoachCardSkeleton(), CoachPage(), CoachSummary, countLabel(), formatNextClass(), initialOf(), summarizeCoaches() (+6 more)

### Community 64 - "Community 64"
Cohesion: 0.20
Nodes (10): HealthPage, PlaceholderPage(), PlaceholderPageProps, getHealth(), healthUrl(), useHealth(), HealthPage(), HealthResponse (+2 more)

### Community 65 - "Community 65"
Cohesion: 0.20
Nodes (14): EXPIRY_FORMAT, initialOf(), MedicalDialog(), MedicalDialogProps, medicalExpiryIso(), MemberCard(), MemberStatusRow(), toDateInputValue() (+6 more)

### Community 66 - "Community 66"
Cohesion: 0.12
Nodes (16): dependencies, @emotion/react@^11.14.0, @emotion/styled@^11.14.1, html-to-image@^1.11.13, @mui/material@^9.5.0, qrcode@^1.5.4, react@^19.3.1, react-dom@^19.3.1 (+8 more)

### Community 67 - "Community 67"
Cohesion: 0.15
Nodes (13): getAnalyticsOverview(), useAnalyticsOverview(), AnalyticsBookings, AnalyticsCapacity, AnalyticsCredits, AnalyticsMembers, AnalyticsOverview, AnalyticsPreset (+5 more)

### Community 68 - "Community 68"
Cohesion: 0.25
Nodes (5): createSessionController(), tenantOf(), GenerationResult, SessionView, SessionService

### Community 69 - "Community 69"
Cohesion: 0.15
Nodes (9): assetsDir, listJsFiles(), oversized, fontPath, globalCss, html, root, viteConfig (+1 more)

### Community 70 - "Community 70"
Cohesion: 0.14
Nodes (14): dependencies, cookie-parser@^1.4.7, dotenv@^18.0.8, express@^5.3.0, google-auth-library@^11.3.1, jose@^6.2.13, mongoose@^9.11.2, pino@^10.4.0 (+6 more)

### Community 71 - "Community 71"
Cohesion: 0.23
Nodes (10): apiBasePath, describeIssues(), envSchema, EnvValidationError, loadEnv(), MIN_SECRET_LENGTH, parseAllowedOrigins(), parseEnv() (+2 more)

### Community 72 - "Community 72"
Cohesion: 0.29
Nodes (13): computeWindowTotals(), dedupeWindows(), ensurePool(), isBulkDuplicateKeyError(), PoolRecord, PoolWindow, PoolWindowState, readWindowState() (+5 more)

### Community 73 - "Community 73"
Cohesion: 0.26
Nodes (6): actorOf(), createUserController(), tenantOf(), UserDetail, UserSummary, UserService

### Community 74 - "Community 74"
Cohesion: 0.22
Nodes (12): AnalyticsPage, DataTable(), DataTableColumn, DataTableProps, AnalyticsPage(), buildRange(), formatPercent(), formatStartsAt() (+4 more)

### Community 75 - "Community 75"
Cohesion: 0.25
Nodes (11): MemberSummary, getSessionWaitlist(), joinWaitlist(), leaveWaitlist(), listMyWaitlist(), WaitlistEnvelope, useLeaveWaitlist(), useSessionWaitlist() (+3 more)

### Community 76 - "Community 76"
Cohesion: 0.15
Nodes (13): devDependencies, mongodb-memory-server@^11.3.0, supertest@^7.3.1, tsx@^4.23.15, @types/luxon@^3.7.6, @types/node@^26.6.5, @types/supertest@^7.2.1, typescript@^5.9.3 (+5 more)

### Community 77 - "Community 77"
Cohesion: 0.27
Nodes (10): createCsrfToken(), signNonce(), verifyCsrfToken(), createCsrfProtection(), hasBearerAuthorization(), normalizePath(), requestOrigin(), SAFE_METHODS (+2 more)

### Community 78 - "Community 78"
Cohesion: 0.21
Nodes (7): NotificationPort, PromotionNotification, RemovedFromSessionNotification, SessionAvailableAgainNotification, InfiniteMaterializationOptions, SessionServiceDeps, PromoteNextWaiterInput

### Community 79 - "Community 79"
Cohesion: 0.27
Nodes (11): createCashMovement(), deleteCashMovement(), getCash(), MovementEnvelope, useCash(), useCreateCashMovement(), useDeleteCashMovement(), CashMovement (+3 more)

### Community 80 - "Community 80"
Cohesion: 0.18
Nodes (11): CASH_MOVEMENT_KIND_LABELS, PAYMENT_METHOD_LABELS, CASH_MOVEMENT_KINDS, CashMethodTotals, CashMovementKind, CashRegister, CashSaleEntry, CashTotals (+3 more)

### Community 81 - "Community 81"
Cohesion: 0.23
Nodes (11): CashMovementModel, app, BookingOptions, createActivity(), createBooking(), createPass(), createScheduledSession(), overviewRequest() (+3 more)

### Community 82 - "Community 82"
Cohesion: 0.20
Nodes (6): activities, AGENDA_KEY, apiError(), json(), member, stubBooking()

### Community 83 - "Community 83"
Cohesion: 0.20
Nodes (7): coach, json(), makeSession(), renderCoach(), stubConsoles(), upcomingSession(), WAIT

### Community 84 - "Community 84"
Cohesion: 0.18
Nodes (6): app, BASE_ACTIVITY, getSchedule(), postActivity(), ScheduleResponse, SeedSessionOptions

### Community 85 - "Community 85"
Cohesion: 0.18
Nodes (10): compilerOptions, module, moduleResolution, noEmit, outDir, rootDir, types, extends (+2 more)

### Community 86 - "Community 86"
Cohesion: 0.29
Nodes (6): getSessionRoster(), useSessionRoster(), FAST_INTERVAL_MS, LIVE_INTERVAL_MS, SLOW_INTERVAL_MS, { getAgenda, getSessionRoster }

### Community 87 - "Community 87"
Cohesion: 0.40
Nodes (7): assertRecurrenceHorizon(), generateOccurrences(), invalid(), MAX_RECURRENCE_DAYS, parseDateOnly(), RecurrenceOccurrence, RecurrenceRule

### Community 88 - "Community 88"
Cohesion: 0.27
Nodes (8): admin, json(), qrcode, queryClient(), renderSheet(), renderTeam(), stubTeam(), WAIT

### Community 89 - "Community 89"
Cohesion: 0.22
Nodes (8): description, @types/cors@^2.8.19, main, name, private, type, version, @types/cors

### Community 90 - "Community 90"
Cohesion: 0.28
Nodes (8): luxon@^3.7.2, AgendaBoundary, AgendaWindow, calendarDaysBetween(), expandAgendaWindow(), resolveTenantTimeZone(), startOfDay(), luxon

### Community 91 - "Community 91"
Cohesion: 0.33
Nodes (8): resolveMembers(), resolveRosterMembers(), RosterMember, hasMedicalAlert(), HealthRecordLike, MemberSummary, toHealthAlertSummary(), toMemberSummary()

### Community 92 - "Community 92"
Cohesion: 0.22
Nodes (8): compilerOptions, noEmit, outDir, rootDir, types, extends, include, ./tsconfig.json

### Community 93 - "Community 93"
Cohesion: 0.22
Nodes (6): vite@^8.3.4, vite-plugin-pwa@^2.0.0, @vitejs/plugin-react@^6.1.2, vite, vite-plugin-pwa, @vitejs/plugin-react

### Community 94 - "Community 94"
Cohesion: 0.22
Nodes (9): scripts, build, check:bundle-size, dev, lint, preview, test, test:watch (+1 more)

### Community 95 - "Community 95"
Cohesion: 0.22
Nodes (8): compilerOptions, jsx, lib, noEmit, types, extends, include, ../tsconfig.base.json

### Community 96 - "Community 96"
Cohesion: 0.25
Nodes (8): scripts, build, dev, lint, start, test, test:watch, typecheck

### Community 97 - "Community 97"
Cohesion: 0.39
Nodes (6): highestRole(), isRole(), ROLE_RANK, ROLES, USER_STATUSES, roleFilter

### Community 98 - "Community 98"
Cohesion: 0.39
Nodes (7): ensureQrToken(), generateQrToken(), isDuplicateKey(), QR_TOKEN_BYTES, QR_TOKEN_LENGTH, replaceQrToken(), writeQrToken()

### Community 99 - "Community 99"
Cohesion: 0.29
Nodes (6): admin, json(), renderTeam(), stubTeam(), USERS, WAIT

### Community 100 - "Community 100"
Cohesion: 0.25
Nodes (7): compilerOptions, lib, noEmit, types, extends, include, ../tsconfig.base.json

### Community 101 - "Community 101"
Cohesion: 0.52
Nodes (5): connectionState(), isDatabaseReady(), getHealth(), getReady(), healthRouter

### Community 102 - "Community 102"
Cohesion: 0.33
Nodes (6): EmergencyContact, emergencyContactSchema, HEALTH_CONDITIONS, HealthCondition, healthRecordSchema, HealthRecordView

### Community 103 - "Community 103"
Cohesion: 0.40
Nodes (4): Delta GIM logo (logo-delta.svg), Flanking curved brackets and horizontal bars (barbell/frame motif), Light 'DELTA' wordmark (near-white vector paths, 1600x600 canvas), Yellow (#F8C510) triangle/delta glyph

### Community 104 - "Community 104"
Cohesion: 0.50
Nodes (4): Barbell graphic with weight plates flanking wordmark, Dark background, white and yellow brand palette, Delta Gym logo (PWA icon 192px), Yellow triangle replacing A in DELTA

### Community 105 - "Community 105"
Cohesion: 0.50
Nodes (4): Barbell motif flanking wordmark, Dark background, white and yellow brand palette, Delta Gym logo (app icon 512px), Yellow delta triangle accent

### Community 106 - "Community 106"
Cohesion: 0.67
Nodes (4): Delta logo (SVG wordmark), Brand palette: off-white and yellow on transparent/dark background, DELTA wordmark in off-white block letters, Yellow (#F8C510) triangular A glyph

## Knowledge Gaps
- **18 isolated node(s):** `../tsconfig.base.json`, `../tsconfig.base.json`, `./tsconfig.json`, `../tsconfig.base.json`, `Flanking curved brackets and horizontal bars (barbell/frame motif)` (+13 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 766 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **9 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `@mui/material` connect `Community 64` to `Team and role management (front)`, `Front-end routing and pages`, `Admin schedule tests`, `Front-end routes and query setup`, `Activity catalog and appearance`, `MUI theme and design tokens`, `Member sessions and toasts`, `Date and agenda utilities`, `Motion and activity detail UI`, `Community 20`, `Community 24`, `Community 27`, `Community 28`, `Community 31`, `Community 36`, `Community 41`, `Community 45`, `Community 46`, `Community 47`, `Community 48`, `Community 49`, `Community 50`, `Community 53`, `Community 55`, `Community 63`, `Community 65`, `Community 66`, `Community 74`, `Community 83`, `Community 88`, `Community 99`?**
  _High betweenness centrality (0.101) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `buildApp()` (e.g. with `requestLogger()` and `requestContext()`) actually correct?**
  _`buildApp()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **What connects `../tsconfig.base.json`, `../tsconfig.base.json`, `./tsconfig.json` to the rest of the system?**
  _18 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Activities and booking model (back)` be split into smaller, more focused modules?**
  _Cohesion score 0.0683362453892448 - nodes in this community are weakly interconnected._
- **Why does `mongoose` connect `Community 21` to `Activities and booking model (back)`, `Backend app bootstrap and config`, `Analytics (back)`, `Backend test seeds and helpers`, `Activity controller (back)`, `Notifications`, `Community 22`, `Community 23`, `Community 25`, `Community 30`, `Community 33`, `Community 34`, `Community 35`, `Community 37`, `Community 38`, `Community 39`, `Community 40`, `Community 43`, `Community 44`, `Community 51`, `Community 54`, `Community 57`, `Community 58`, `Community 60`, `Community 61`, `Community 62`, `Community 70`, `Community 72`, `Community 78`, `Community 81`, `Community 84`, `Community 89`, `Community 90`, `Community 91`, `Community 98`, `Community 102`?**
  _High betweenness centrality (0.076) - this node is a cross-community bridge._
- **Should `Backend app bootstrap and config` be split into smaller, more focused modules?**
  _Cohesion score 0.05948399426660296 - nodes in this community are weakly interconnected._
- **Why does `AppError` connect `Community 26` to `Activities and booking model (back)`, `Analytics (back)`, `Express app and event routing`, `Activity controller (back)`, `Community 21`, `Community 22`, `Community 23`, `Community 25`, `Community 30`, `Community 33`, `Community 34`, `Community 35`, `Community 37`, `Community 38`, `Community 39`, `Community 40`, `Community 43`, `Community 44`, `Community 51`, `Community 54`, `Community 56`, `Community 57`, `Community 58`, `Community 62`, `Community 68`, `Community 73`, `Community 77`, `Community 87`, `Community 98`?**
  _High betweenness centrality (0.045) - this node is a cross-community bridge._