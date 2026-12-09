/**
 * crashReporting.ts — Firebase Crashlytics, native-Android only, OFF by default.
 *
 * Two gates, both must pass before the plugin is even imported:
 *   1. Build flag `VITE_CRASHLYTICS=1` (set only for the release build that
 *      ships WITH `android/app/google-services.json` in place — without that
 *      file the native Firebase app never initialises and every plugin call
 *      would fail; the flag is the switch Walter flips once the Android app
 *      is registered in the Firebase console).
 *   2. A native Capacitor platform (web has no Crashlytics SDK; the plugin's
 *      web stub throws "not implemented", so it is never touched there).
 *
 * Privacy contract (mirrored in docs/play/privacy-policy.md +
 * docs/play/data-safety.md): crash stack traces, app state and device
 * metadata at crash time, plus the Crashlytics installation UUID. No user
 * id is ever set, no custom keys carry save data, and JS errors are recorded
 * as message + stack only. Collection is not optional per-player (that is
 * how Crashlytics works) — the Data safety form declares it as required,
 * collected, not shared, encrypted in transit.
 */

export interface CrashGateInput {
  /** Raw `VITE_CRASHLYTICS` build flag value, if any. */
  flag: string | undefined;
  /** `Capacitor.isNativePlatform()` at runtime. */
  isNative: boolean;
  /** `Capacitor.getPlatform()` at runtime ('android' | 'ios' | 'web'). */
  platform: string;
}

/** Pure gate: exported for tests. Android-only until an iOS build exists. */
export function crashReportingEnabled(input: CrashGateInput): boolean {
  return input.flag === '1' && input.isNative && input.platform === 'android';
}

/** Message + first stack frames, capped — never save/profile data. */
export function describeError(error: unknown, fallback: string | undefined): string {
  const base =
    error instanceof Error ? error.message : fallback ?? String(error ?? 'unknown error');
  const stack = error instanceof Error && error.stack ? `\n${error.stack}` : '';
  return `${base}${stack}`.slice(0, 1000);
}

let started = false;

/**
 * Fire-and-forget boot hook, called once from main.tsx. Never throws and
 * never blocks boot: any failure (plugin missing, Firebase not initialised)
 * is swallowed and the game runs exactly as before.
 */
export function startCrashReporting(): void {
  if (started) return;
  started = true;
  void (async () => {
    try {
      const flag = (import.meta.env as ImportMetaEnv & { VITE_CRASHLYTICS?: string })
        .VITE_CRASHLYTICS;
      // Cheap pre-check so web/dev bundles never load the plugin chunk.
      if (flag !== '1') return;
      const { Capacitor } = await import('@capacitor/core');
      if (
        !crashReportingEnabled({
          flag,
          isNative: Capacitor.isNativePlatform(),
          platform: Capacitor.getPlatform(),
        })
      ) {
        return;
      }
      const { FirebaseCrashlytics } = await import('@capacitor-firebase/crashlytics');
      await FirebaseCrashlytics.setEnabled({ enabled: true });
      // JS-side errors do not reach native Crashlytics on their own; forward
      // them as non-fatal exceptions (message + stack, nothing from the save).
      window.addEventListener('error', (event) => {
        void FirebaseCrashlytics.recordException({
          message: describeError(event.error, event.message),
        }).catch(() => undefined);
      });
      window.addEventListener('unhandledrejection', (event) => {
        const reason: unknown = event.reason;
        void FirebaseCrashlytics.recordException({
          message: describeError(reason, undefined),
        }).catch(() => undefined);
      });
    } catch {
      // Crash reporting is unavailable; the game continues without it.
    }
  })();
}
