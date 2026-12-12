import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Sends the sign-in code to the user's phone.
 * SMS_PROVIDER = twilio | msg91 (leave empty for none; then only OTP_DEV_ECHO can show the code).
 */
@Injectable()
export class SmsService {
  private log = new Logger('Sms');
  constructor(private cfg: ConfigService) {}

  get provider() {
    return (this.cfg.get<string>('SMS_PROVIDER') ?? '').trim().toLowerCase();
  }
  get enabled() {
    return this.provider !== '';
  }

  private e164(mobile: string) {
    const cc = (this.cfg.get<string>('SMS_COUNTRY_CODE') ?? '91').replace(/\D/g, '');
    return mobile.startsWith('+') ? mobile : cc + mobile.replace(/\D/g, '');
  }

  async sendOtp(mobile: string, code: string) {
    const to = this.e164(mobile);
    try {
      if (this.provider === 'twilio') return await this.twilio(to, code);
      if (this.provider === 'msg91') return await this.msg91(to, code);
      throw new Error(`Unknown SMS_PROVIDER "${this.provider}"`);
    } catch (e) {
      this.log.error(`SMS failed for ${to.slice(0, 3)}••••${to.slice(-2)}: ${(e as Error).message}`);
      throw new ServiceUnavailableException('We could not send the code. Please try again.');
    }
  }

  private async twilio(to: string, code: string) {
    const sid = this.cfg.getOrThrow<string>('TWILIO_ACCOUNT_SID');
    const token = this.cfg.getOrThrow<string>('TWILIO_AUTH_TOKEN');
    const body = new URLSearchParams({ To: '+' + to.replace(/^\+/, ''), Body: `Your eVaahan code is ${code}. It is valid for 5 minutes. Do not share it.` });
    const service = this.cfg.get<string>('TWILIO_MESSAGING_SERVICE_SID');
    if (service) body.set('MessagingServiceSid', service);
    else body.set('From', this.cfg.getOrThrow<string>('TWILIO_FROM'));
    const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    if (!res.ok) throw new Error(`Twilio ${res.status}: ${(await res.text()).slice(0, 200)}`);
  }

  /** MSG91 OTP API. India needs a DLT-approved template; put ##OTP## in it. */
  private async msg91(to: string, code: string) {
    const q = new URLSearchParams({
      template_id: this.cfg.getOrThrow<string>('MSG91_TEMPLATE_ID'),
      mobile: to.replace(/^\+/, ''),
      authkey: this.cfg.getOrThrow<string>('MSG91_AUTH_KEY'),
      otp: code,
    });
    const res = await fetch(`https://control.msg91.com/api/v5/otp?${q}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const data = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || data.type === 'error') throw new Error(`MSG91 ${res.status}: ${data.message ?? 'error'}`);
  }
}
