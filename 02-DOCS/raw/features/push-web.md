# Push web para recordatorios y avisos

Estado: en implementación · Lane: FTD · Fecha: 2026-12-17

## Intención
Avisar al socio fuera de la app: recordatorio de clase y promoción desde lista de espera, por notificación push del navegador (PWA instalada).

## Alcance
- Dentro: suscripción push por socio, envío de push para cualquier notificación de socio cuyo tipo esté en la lista de tipos con push, recordatorio automático 60 min antes de una clase reservada, opt-in explícito desde la app.
- Fuera: email, SMS, cobro en línea, consentimiento digital, push para staff.

## Decisiones
- Push se dispara desde la capa de notificaciones (un solo punto); la notificación in-app sigue siendo la fuente de verdad.
- Envío best-effort: un fallo de push nunca revierte la operación de negocio. Suscripciones con 404/410 se eliminan.
- Sin claves VAPID en el entorno, push queda desactivado y la API lo informa (`publicKey: null`). Las claves no se commitean.
- Recordatorio: worker cada 5 min; deduplicación por `ReminderLog` con índice único `(tenantId, bookingId)`.

## Checklist
- [x] Env VAPID opcional validado en `env.ts`, documentado en `.env.example`
- [x] Modelos `PushSubscription` y `ReminderLog` con índices
- [x] `pushSender` (web-push) con limpieza de endpoints muertos
- [x] Notificaciones disparan push (todos los tipos de socio)
- [x] Worker de recordatorios (sin duplicados, solo reservas activas, clases futuras)
- [x] Rutas `GET /push/config`, `POST/DELETE /push/subscriptions`
- [x] Service worker `push-sw.js` y `importScripts` en workbox
- [x] UI de opt-in en el front, con pruebas
- [x] Suites backend y front, lint, build

## Evidencia
- Backend: 59 archivos, 640 pruebas en verde (incluye `tests/integration/push.test.ts`, 9 casos).
- Front: 58 archivos, 412 pruebas en verde (incluye `tests/push-reminder-toggle.test.tsx`, 4 casos).
- tsc, eslint (ambos paquetes), prettier y build con presupuesto de chunks: en verde.

## Decisiones de riesgo
- Recordatorio como máximo una vez: se marca `ReminderLog` antes de notificar. Si la escritura de notificación falla, ese socio no recibe el aviso. Se eligió así para evitar duplicados.
- El envío push no se espera en la request; un fallo de push nunca altera la reserva o cancelación.
- El service worker usa `importScripts` de workbox; no se verificó en un dispositivo real (solo pruebas de componente y compilación).

## Pendiente del usuario
- Generar par VAPID (`npx web-push generate-vapid-keys`) y cargarlo en el entorno de producción. No lo hago yo: son secretos.
