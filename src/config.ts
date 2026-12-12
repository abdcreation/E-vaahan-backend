/** Checked once at start-up. In production the dev shortcuts must be off and the secret must be strong. */
export function validateEnv(env: Record<string, unknown>) {
  const e = env as Record<string, string | undefined>;
  const errors: string[] = [];
  if (!e.DATABASE_URL) errors.push('DATABASE_URL is required.');
  if (!e.JWT_SECRET || e.JWT_SECRET.length < 32) errors.push('JWT_SECRET must be at least 32 characters.');
  if (e.NODE_ENV === 'production') {
    for (const k of ['OTP_DEV_ECHO', 'DEMO_SEED', 'ALLOW_ROLE_SWITCH', 'DB_SYNCHRONIZE']) {
      if (e[k] === 'true') errors.push(`${k} must not be true in production.`);
    }
    if (e.JWT_SECRET?.startsWith('change-me')) errors.push('JWT_SECRET is still the example value.');
  }
  const p = (e.SMS_PROVIDER ?? '').trim().toLowerCase();
  if (p && p !== 'twilio' && p !== 'msg91') errors.push('SMS_PROVIDER must be twilio or msg91.');
  if (p === 'twilio') {
    for (const k of ['TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN']) if (!e[k]) errors.push(`${k} is required for Twilio.`);
    if (!e.TWILIO_FROM && !e.TWILIO_MESSAGING_SERVICE_SID) errors.push('Set TWILIO_FROM or TWILIO_MESSAGING_SERVICE_SID.');
  }
  if (p === 'msg91') for (const k of ['MSG91_AUTH_KEY', 'MSG91_TEMPLATE_ID']) if (!e[k]) errors.push(`${k} is required for MSG91.`);
  if (e.NODE_ENV === 'production' && !p) errors.push('SMS_PROVIDER is required in production, otherwise nobody can sign in.');
  if (errors.length) throw new Error('Bad configuration:\n - ' + errors.join('\n - '));
  return env;
}
