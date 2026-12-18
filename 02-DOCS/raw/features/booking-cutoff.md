# Cierre de inscripciones configurable

Estado: implementado y probado · Lane: FTD · Fecha: 2026-12-17

## Intención

Hoy el socio puede inscribirse hasta el inicio de la clase. El gimnasio quiere cerrar las inscripciones N minutos antes, con N configurable por gimnasio (ej. 60).

## Alcance

- Dentro: setting `bookingCutoffMinutes` (0 a 10080, default 60); aplica a la inscripción del socio y al ingreso a lista de espera; admin lo edita en Configuración.
- Fuera (decisión tomada): el staff que inscribe a un socio no se ve afectado; las promociones desde lista de espera tampoco cambian (siguen hasta el inicio). Cancelar sigue permitido. Cancelación tardía (setting `memberCancelCutoffMinutes`, ver Inscripciones): pasado ese plazo el socio puede cancelar, libera el cupo (y se promueve la lista de espera), pero el crédito no se devuelve. Staff no pierde créditos.

## Checklist

- [x] Campo en el modelo y en el esquema de settings
- [x] Regla `assertBookingOpen` compartida por reservas y lista de espera
- [x] Error `BOOKING_CLOSED` con mensaje claro
- [x] Campo en la pantalla de Configuración
- [x] Pruebas backend (4 nuevas + validación de settings) y front; lint; build

## Hora de inscripción en el roster

- El staff ve `Anotado el <fecha y hora con segundos>` en cada socio de la lista de la sesión, en la zona horaria del gimnasio (24 h). Dato existente: `bookedAt`.

## Límite de reservas por día del socio

- Setting `memberDailyBookingLimit` (vacío = sin límite, 1 a 50). Cuenta las reservas activas del socio para sesiones del mismo día local del gimnasio, excluyendo la sesión que intenta reservar.
- Solo aplica a la autorreserva del socio. El staff que inscribe a un socio no se ve afectado.
- Cancelar libera el día. La lista de espera no cuenta hasta que se promueve, y la promoción no se valida contra este límite.
