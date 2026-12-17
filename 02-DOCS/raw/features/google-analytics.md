# Google Analytics 4 (flujo de datos del front)

Estado: implementado · Lane: FTD · Fecha: 2026-12-17

## Intención

Medir el uso de la app web (qué pantallas se visitan) con la propiedad GA4 que Firebase creó para el proyecto `deltagim`.

## Flujo de datos

1. Build de producción: `src/lib/analytics.ts` carga `gtag.js` con el ID de medición `G-RMBQP0YGQX`. En desarrollo no carga nada.
2. Al iniciar, `src/app/router.tsx` registra una vista de página para la ruta inicial.
3. Cada navegación (nueva `location.key`) envía un evento `page_view`.
4. La ruta se sanitiza antes de salir: los segmentos que parecen ObjectId, número o UUID se reemplazan por `:id`. Ejemplo: `/staff/members/64b7…f813` se envía como `/staff/members/:id`. No se envían query strings.
5. Google recibe `page_path`, `page_location` (origen + ruta sanitizada) y `page_title`.
6. El hosting (`firebase.webapp.json`) permite los dominios de GA en `script-src`, `connect-src` e `img-src`. Sin eso, el navegador bloquea la carga en silencio.

## Qué NO sale del navegador

- IDs de socios, nombres, correos, datos de salud ni contenido de formularios.
- Query strings y fragmentos de URL.

## Alcance

- Dentro: vistas de página.
- Fuera (por ahora): eventos de negocio (reserva, alta de créditos), banner de consentimiento. Si se agregan eventos, deben pasar por el mismo sanitizado y no llevar datos personales.

## Verificación

- `tests/analytics.test.ts`: sanitizado de rutas (ObjectId, numérico, UUID, raíz).
- Build y CSP validados; el envío real se verifica en la consola de GA4 (Tiempo real) tras el deploy.
