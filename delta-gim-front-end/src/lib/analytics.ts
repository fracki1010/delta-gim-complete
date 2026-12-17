/**
 * Google Analytics 4 (the property Firebase created for this project).
 *
 * Only route shapes are sent, never ids or query strings: a member id in a URL
 * is personal data and must not reach Google. Nothing is loaded outside
 * production builds.
 */

const MEASUREMENT_ID = 'G-RMBQP0YGQX';
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;
const NUMERIC_ID = /^\d+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type GtagArgs =
  | ['js', Date]
  | ['config', string, Record<string, unknown>]
  | ['event', string, Record<string, unknown>];

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: GtagArgs) => void;
  }
}

let started = false;

/** Replaces identifier-looking segments so `/staff/members/<id>` becomes `/staff/members/:id`. */
export function toAnalyticsPath(pathname: string): string {
  const segments = pathname.split('/').map((segment) => {
    if (OBJECT_ID.test(segment) || NUMERIC_ID.test(segment) || UUID.test(segment)) {
      return ':id';
    }
    return segment;
  });
  return segments.join('/') || '/';
}

/** Loads gtag.js once. A no-op outside production so local work never sends data. */
export function initAnalytics(): void {
  if (started || !import.meta.env.PROD) return;
  started = true;

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
  document.head.appendChild(script);

  window.dataLayer = window.dataLayer ?? [];
  window.gtag = (...args: GtagArgs) => {
    window.dataLayer?.push(args);
  };
  window.gtag('js', new Date());
  // Page views are sent by hand so the path can be sanitized first.
  window.gtag('config', MEASUREMENT_ID, { send_page_view: false });
}

/** One page view per navigation, with the sanitized route and no query string. */
export function trackPageView(pathname: string): void {
  if (!started || !window.gtag) return;
  const path = toAnalyticsPath(pathname);
  window.gtag('event', 'page_view', {
    page_path: path,
    page_location: `${window.location.origin}${path}`,
    page_title: document.title,
  });
}
