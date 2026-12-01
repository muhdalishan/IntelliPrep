// Error tracking (Sentry) and anonymous usage insights (PostHog). Each loads, and turns on, only
// when its key is set at build time (VITE_SENTRY_DSN, VITE_POSTHOG_KEY), so visitors don't
// download either otherwise. Neither is told who the student is: no names, emails or note
// contents are sent, and PostHog's session recording stays off.

const env = import.meta.env;

type SentryModule = typeof import('@sentry/react');
type PostHog = typeof import('posthog-js').default;

let sentry: SentryModule | null = null;
let analytics: PostHog | null = null;

export const initMonitoring = async () => {
  if (env.VITE_SENTRY_DSN) {
    try {
      const Sentry = await import('@sentry/react');
      Sentry.init({
        dsn: env.VITE_SENTRY_DSN,
        environment: env.MODE,
        tracesSampleRate: 0.1,
        // Requests to our own API carry tracing headers so a slow page links to the slow endpoint.
        tracePropagationTargets: [/^\//, env.VITE_API_URL ?? 'http://localhost:8000/api'],
        integrations: [Sentry.browserTracingIntegration()],
      });
      sentry = Sentry;
    } catch { /* monitoring is a help, never a reason to break the app */ }
  }
  if (env.VITE_POSTHOG_KEY && !navigator.doNotTrack?.startsWith('1')) {
    try {
      const { default: posthog } = await import('posthog-js');
      posthog.init(env.VITE_POSTHOG_KEY, {
        api_host: env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com',
        capture_pageview: 'history_change',
        person_profiles: 'never',
        disable_session_recording: true,
        autocapture: true,
        mask_all_text: true,
        mask_all_element_attributes: true,
      });
      analytics = posthog;
    } catch { /* as above */ }
  }
};

/** Reports an error caught by the app (unhandled ones are reported automatically). */
export const reportError = (error: unknown) => { sentry?.captureException(error); };

/** Counts a feature being used (no personal data in `props`). */
export const track = (event: string, props?: Record<string, string | number | boolean>) => {
  analytics?.capture(event, props);
};
