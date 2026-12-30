import { DepositProvider as Provider } from '@creativo/domains/booking/components';

const returnOrigins = new Set([
  'http://127.0.0.1:4200',
  'http://localhost:4200',
]);
type Config =
  | { readonly mode: typeof Provider.Simulator }
  | {
      readonly mode: typeof Provider.StripeTest;
      readonly apiKey: string;
      readonly secret: string;
      readonly returnUrl: string;
    };

/** Fail closed even if test secrets or an emulator flag leak into another
 * runtime. Return destinations come only from the fixed local allowlist. */
export function localDepositConfig(): Config | null {
  const env = process.env;
  const project = env['GCLOUD_PROJECT'];
  const match = /^(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})$/.exec(
    env['FIRESTORE_EMULATOR_HOST'] ?? '',
  );
  if (
    env['FUNCTIONS_EMULATOR'] !== 'true' ||
    !match ||
    Number(match[1]) > 65535 ||
    !project ||
    !/^demo-[a-z0-9][a-z0-9-]*$/.test(project) ||
    (env['GOOGLE_CLOUD_PROJECT'] && env['GOOGLE_CLOUD_PROJECT'] !== project)
  )
    return null;
  if (env['FIREBASE_CONFIG']) {
    try {
      const cfg: unknown = JSON.parse(env['FIREBASE_CONFIG']);
      if (
        !cfg ||
        typeof cfg !== 'object' ||
        !('projectId' in cfg) ||
        cfg.projectId !== project
      )
        return null;
    } catch {
      return null;
    }
  }
  const mode = env['DEPOSIT_PROVIDER'] ?? Provider.Simulator;
  const base = env['DEPOSIT_RETURN_BASE'];
  if (base !== undefined && !returnOrigins.has(base)) return null;
  if (mode === Provider.Simulator) return { mode };
  const apiKey = env['STRIPE_TEST_SECRET_KEY'],
    secret = env['STRIPE_TEST_WEBHOOK_SECRET'];
  if (
    mode !== Provider.StripeTest ||
    !base ||
    !apiKey ||
    !/^sk_test_[A-Za-z0-9]{16,256}$/.test(apiKey) ||
    !secret ||
    !/^whsec_[A-Za-z0-9]{16,256}$/.test(secret)
  )
    return null;
  return {
    mode,
    apiKey,
    secret,
    returnUrl: base + '/account/appointments?deposit=return',
  };
}
