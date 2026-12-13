import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';

let app: INestApplication;
let ds: DataSource;
let seq = 0;

beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test', DATABASE_URL: process.env.TEST_DATABASE_URL, JWT_SECRET: 'test-secret-test-secret-test-secret-123456',
    OTP_DEV_ECHO: 'true', DEMO_SEED: 'true', ALLOW_ROLE_SWITCH: 'true', DB_SYNCHRONIZE: 'true', OTP_COOLDOWN_SECONDS: '0',
  });
  const { AppModule } = require('../src/app.module');
  const { setup } = require('../src/setup');
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = setup(mod.createNestApplication());
  await app.init();
  ds = app.get(DataSource);
});
afterAll(async () => { await app.close(); });

const api = () => request(app.getHttpServer());
const nextMobile = () => '98' + String(10000000 + ++seq).slice(-8);

type Who = { token: string; id: string; mobile: string };
/** Signs a new person up through the real OTP flow. */
async function signup(role: string, name = 'Test ' + role): Promise<Who> {
  const mobile = nextMobile();
  const r = await api().post('/api/auth/otp/request').send({ mobile }).expect(201);
  const v = await api().post('/api/auth/otp/verify').send({ mobile, code: r.body.devCode }).expect(201);
  const reg = await api().post('/api/auth/register').send({ signupToken: v.body.signupToken, name, role }).expect(201);
  return { token: reg.body.token, id: reg.body.user.id, mobile };
}
const as = (w: Who) => ({
  get: (u: string) => api().get('/api' + u).set('Authorization', 'Bearer ' + w.token),
  post: (u: string) => api().post('/api' + u).set('Authorization', 'Bearer ' + w.token),
  patch: (u: string) => api().patch('/api' + u).set('Authorization', 'Bearer ' + w.token),
});
const balance = async (w: Who) => (await as(w).get('/wallet')).body.balance as number;

describe('access and sign-in', () => {
  it('health is open, everything else needs a token', async () => {
    await api().get('/api/health').expect(200);
    await api().get('/api/wallet').expect(401);
    await api().get('/api/wallet').set('Authorization', 'Bearer nonsense').expect(401);
  });

  it('rejects bad mobile numbers', async () => {
    await api().post('/api/auth/otp/request').send({ mobile: '12345' }).expect(400);
  });

  it('wrong codes are refused and counted; a code is single-use', async () => {
    const mobile = nextMobile();
    const { body } = await api().post('/api/auth/otp/request').send({ mobile });
    const wrong = body.devCode === '111111' ? '222222' : '111111';
    const r = await api().post('/api/auth/otp/verify').send({ mobile, code: wrong }).expect(401);
    expect(r.body.message).toMatch(/4 tries left/);
    const ok = await api().post('/api/auth/otp/verify').send({ mobile, code: body.devCode }).expect(201);
    expect(ok.body.newUser).toBe(true);
    await api().post('/api/auth/otp/verify').send({ mobile, code: body.devCode }).expect(401);
  });

  it('five wrong tries burn the code even if the right one follows', async () => {
    const mobile = nextMobile();
    const { body } = await api().post('/api/auth/otp/request').send({ mobile });
    const wrong = body.devCode === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) await api().post('/api/auth/otp/verify').send({ mobile, code: wrong }).expect(401);
    await api().post('/api/auth/otp/verify').send({ mobile, code: body.devCode }).expect(401);
  });

  it('a new code replaces the old one', async () => {
    const mobile = nextMobile();
    const a = (await api().post('/api/auth/otp/request').send({ mobile })).body.devCode;
    const b = (await api().post('/api/auth/otp/request').send({ mobile })).body.devCode;
    if (a !== b) await api().post('/api/auth/otp/verify').send({ mobile, code: a }).expect(401);
    await api().post('/api/auth/otp/verify').send({ mobile, code: b }).expect(201);
  });

  it('signing in again as an existing user returns that account', async () => {
    const w = await signup('owner', 'Asha');
    const { body } = await api().post('/api/auth/otp/request').send({ mobile: w.mobile });
    const v = await api().post('/api/auth/otp/verify').send({ mobile: w.mobile, code: body.devCode }).expect(201);
    expect(v.body.newUser).toBe(false);
    expect(v.body.user.name).toBe('Asha');
    expect(v.body.user.id).toBe(w.id);
  });

  it('a signup token cannot be used to sign in, and cannot register twice', async () => {
    const mobile = nextMobile();
    const { body } = await api().post('/api/auth/otp/request').send({ mobile });
    const v = await api().post('/api/auth/otp/verify').send({ mobile, code: body.devCode });
    await api().get('/api/me').set('Authorization', 'Bearer ' + v.body.signupToken).expect(401);
    await api().post('/api/auth/register').send({ signupToken: v.body.signupToken, name: 'One', role: 'owner' }).expect(201);
    await api().post('/api/auth/register').send({ signupToken: v.body.signupToken, name: 'Two', role: 'owner' }).expect(400);
  });

  it('new accounts get their own wallet, not a shared one', async () => {
    const a = await signup('owner'), b = await signup('owner');
    await as(a).post('/wallet/add').send({ amount: 500, via: 'UPI' }).expect(201);
    expect(await balance(a)).toBe(12950);
    expect(await balance(b)).toBe(12450);
  });

  it('role guard: owners cannot open desks or admin tools', async () => {
    const o = await signup('owner');
    await as(o).get('/service-jobs/desk').expect(403);
    await as(o).get('/orders/desk').expect(403);
    await as(o).get('/sos/desk').expect(403);
    await as(o).patch('/admin/users/' + o.id + '/business').send({ businessName: 'Auto Care Garage' }).expect(403);
  });
});

describe('wallet', () => {
  it('refuses to spend more than the balance and leaves it unchanged', async () => {
    const a = await signup('owner'), b = await signup('owner');
    const r = await as(a).post('/wallet/send').send({ to: b.mobile, amount: 50000 }).expect(400);
    expect(r.body.message).toMatch(/Not enough balance/);
    expect(await balance(a)).toBe(12450);
    expect(await balance(b)).toBe(12450);
  });

  it('moves money between two users exactly once', async () => {
    const a = await signup('owner'), b = await signup('owner');
    await as(a).post('/wallet/send').send({ to: b.mobile, amount: 1000 }).expect(201);
    expect(await balance(a)).toBe(11450);
    expect(await balance(b)).toBe(13450);
    await as(a).post('/wallet/send').send({ to: a.mobile, amount: 10 }).expect(400);
    await as(a).post('/wallet/send').send({ to: 'someone@upi', amount: 10 }).expect(400);
  });

  it('same idempotency key never charges twice', async () => {
    const a = await signup('owner');
    const send = () => as(a).post('/wallet/add').set('Idempotency-Key', 'k-1').send({ amount: 100, via: 'UPI' });
    await send().expect(201);
    await send().expect(409);
    expect(await balance(a)).toBe(12550);
  });

  it('rejects silly amounts', async () => {
    const a = await signup('owner');
    for (const amount of [0, -5, 1.5, 'x', 1e9]) await as(a).post('/wallet/add').send({ amount, via: 'UPI' }).expect(400);
  });

  it('parallel payments can never overdraw, and balance always equals the ledger', async () => {
    const a = await signup('owner');
    const b = await signup('owner');
    const results = await Promise.all(Array.from({ length: 8 }, () => as(a).post('/wallet/send').send({ to: b.mobile, amount: 3000 })));
    const ok = results.filter((r) => r.status === 201).length;
    expect(ok).toBe(4); // 12,450 pays for four lots of 3,000 and not a fifth
    expect(await balance(a)).toBe(12450 - 4 * 3000);
    expect(await balance(b)).toBe(12450 + 4 * 3000);
    const rows = await ds.query(`select u.balance, coalesce(sum(l.amount),0)::int as ledger from users u left join ledger l on l."userId"=u.id where u.id = $1 group by u.balance`, [a.id]);
    expect(rows[0].balance).toBe(rows[0].ledger);
  });

  it('two people paying each other at once do not deadlock', async () => {
    const a = await signup('owner'), b = await signup('owner');
    const rs = await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2 ? as(a).post('/wallet/send').send({ to: b.mobile, amount: 100 }) : as(b).post('/wallet/send').send({ to: a.mobile, amount: 100 }))));
    expect(rs.every((r) => r.status === 201)).toBe(true);
    expect(await balance(a)).toBe(12450);
  });
});

describe('FASTag and challans', () => {
  it('recharge checks the balance', async () => {
    const a = await signup('owner');
    await as(a).post('/fastag/WB02AK4521/recharge').send({ amount: 500 }).expect(201);
    const tags = (await as(a).get('/fastag')).body;
    expect(tags.find((t: any) => t.reg === 'WB02AK4521').balance).toBe(920);
    await as(a).post('/fastag/WB02AK4521/recharge').send({ amount: 50000 }).expect(400); // over limit
    await as(a).post('/fastag/NOPE/recharge').send({ amount: 500 }).expect(404);
  });

  it('a challan is paid once even if paid twice at the same moment', async () => {
    const a = await signup('owner');
    const pending = (await as(a).get('/challans')).body.find((c: any) => c.status === 'Pending');
    const rs = await Promise.all([as(a).post(`/challans/${pending.id}/pay`), as(a).post(`/challans/${pending.id}/pay`)]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 400]);
    expect(await balance(a)).toBe(12450 - pending.amount);
  });

  it('nobody can pay someone else’s challan', async () => {
    const a = await signup('owner'), b = await signup('owner');
    const c = (await as(a).get('/challans')).body[0];
    await as(b).post(`/challans/${c.id}/pay`).expect(404);
  });
});

describe('service hand-off: owner → garage → owner', () => {
  it('runs end to end and pays the garage', async () => {
    const owner = await signup('owner');
    const garage = await signup('garage'); // demo business: Auto Care Garage
    const other = await signup('mechanic'); // Kartik Pal: must not see or touch this job

    expect((await as(owner).get('/garages')).body).toEqual(expect.arrayContaining(['Auto Care Garage', 'Kartik Pal']));
    const job = (await as(owner).post('/service-jobs').send({ vehicleReg: 'WB02AK4521', task: 'Periodic service', garage: 'Auto Care Garage', mode: 'Pickup & drop' }).expect(201)).body;
    expect(job.stepName).toBe('Requested');

    expect((await as(garage).get('/service-jobs/desk')).body.map((j: any) => j.id)).toContain(job.id);
    expect((await as(other).get('/service-jobs/desk')).body.map((j: any) => j.id)).not.toContain(job.id);
    await as(other).post(`/service-jobs/${job.id}/advance`).expect(403);

    await as(owner).post(`/service-jobs/${job.id}/approve`).expect(400); // no estimate yet
    await as(owner).post(`/service-jobs/${job.id}/advance`).expect(403); // owner can't act as garage

    await as(garage).post(`/service-jobs/${job.id}/advance`).expect(201); // accept
    const est = (await as(garage).post(`/service-jobs/${job.id}/advance`).expect(201)).body; // send estimate
    expect(est.stepName).toBe('Estimate');
    expect(est.estimateTotal).toBeGreaterThan(0);
    await as(garage).post(`/service-jobs/${job.id}/advance`).expect(400); // waiting for the customer

    const before = await balance(owner), garageBefore = await balance(garage);
    const paid = (await as(owner).post(`/service-jobs/${job.id}/approve`).expect(201)).body;
    expect(paid.stepName).toBe('In service');
    expect(await balance(owner)).toBe(before - est.estimateTotal);
    await as(owner).post(`/service-jobs/${job.id}/approve`).expect(400); // can't pay twice

    await as(garage).post(`/service-jobs/${job.id}/advance`).expect(201); // ready
    const done = (await as(garage).post(`/service-jobs/${job.id}/advance`).expect(201)).body; // delivered
    expect(done.stepName).toBe('Delivered');
    expect(await balance(garage)).toBe(garageBefore + est.estimateTotal);
    await as(garage).post(`/service-jobs/${job.id}/advance`).expect(400);
    expect((await as(owner).get('/service-jobs')).body[0].step).toBe(5);
  });

  it('refuses to approve when the wallet is short, and keeps the job waiting', async () => {
    const owner = await signup('owner');
    const garage = await signup('garage');
    const job = (await as(owner).post('/service-jobs').send({ vehicleReg: 'WB02AK4521', task: 'Full service', garage: 'Auto Care Garage', mode: 'Visit garage' })).body;
    await as(garage).post(`/service-jobs/${job.id}/advance`);
    const est = (await as(garage).post(`/service-jobs/${job.id}/advance`)).body;
    // drain the wallet
    const sink = await signup('owner');
    await as(owner).post('/wallet/send').send({ to: sink.mobile, amount: 12450 - est.estimateTotal + 1 }).expect(201);
    await as(owner).post(`/service-jobs/${job.id}/approve`).expect(400);
    expect((await as(owner).get('/service-jobs')).body[0].step).toBe(2);
  });

  it('a job needs one of your own vehicles', async () => {
    const owner = await signup('owner');
    await as(owner).post('/service-jobs').send({ vehicleReg: 'XX00XX0000', task: 'Service', garage: 'Auto Care Garage', mode: 'Visit garage' }).expect(400);
  });

  it('customers only see their own jobs', async () => {
    const a = await signup('owner'), b = await signup('owner');
    await as(a).post('/service-jobs').send({ vehicleReg: 'WB02AK4521', task: 'Service', garage: 'Auto Care Garage', mode: 'Visit garage' }).expect(201);
    expect((await as(b).get('/service-jobs')).body).toEqual([]);
  });
});

describe('parts shop and orders', () => {
  const line = (over: object = {}) => ({ productId: 3, qty: 1, mode: 'Self', vehicleReg: 'WB02AK4521', ...over });

  it('lists the catalogue and filters', async () => {
    const o = await signup('owner');
    expect((await as(o).get('/products')).body).toHaveLength(47);
    expect((await as(o).get('/products?q=brake')).body.every((p: any) => /brake/i.test(p.name))).toBe(true);
    expect((await as(o).get('/products?category=Safety')).body.every((p: any) => p.sub === 'Safety')).toBe(true);
  });

  it('the client cannot set prices', async () => {
    const o = await signup('owner');
    await as(o).post('/orders/checkout').send({ items: [{ ...line(), price: 1 }] }).expect(400);
    await as(o).post('/orders/checkout').send({ items: [line()], total: 1 }).expect(400);
  });

  it('checks the part fits the vehicle', async () => {
    const o = await signup('owner');
    const r = await as(o).post('/orders/checkout').send({ items: [line({ productId: 9 })] }).expect(400); // helmet: two-wheelers only
    expect(r.body.message).toMatch(/does not fit/);
    expect(await balance(o)).toBe(12450);
  });

  it('charges exactly the catalogue price, splits the coupon to the rupee, and refunds exactly on cancel', async () => {
    const o = await signup('owner');
    const items = [line({ productId: 3 }), line({ productId: 4, qty: 2 }), line({ productId: 5, mode: 'Garage', who: 'Auto Care Garage' })];
    const orders = (await as(o).post('/orders/checkout').send({ items, coupon: 'first100' }).expect(201)).body;
    const gross = (3 * 0 + 1450) + 2 * 2150 + 4299 + 199; // brake pads, 2 x oil, battery + fitting
    expect(orders.reduce((s: number, x: any) => s + x.paid, 0)).toBe(gross - 100);
    expect(orders.reduce((s: number, x: any) => s + x.discount, 0)).toBe(100);
    expect(await balance(o)).toBe(12450 - (gross - 100));
    expect(orders.every((x: any) => x.paid >= 0)).toBe(true);

    for (const x of orders) {
      const before = await balance(o);
      await as(o).post(`/orders/${x.id}/cancel`).expect(201);
      expect(await balance(o)).toBe(before + x.paid);
      await as(o).post(`/orders/${x.id}/cancel`).expect(400); // no second refund
    }
    expect(await balance(o)).toBe(12450);
  });

  it('refuses bad coupons, short balance and empty carts', async () => {
    const o = await signup('owner');
    await as(o).post('/orders/checkout').send({ items: [line()], coupon: 'NOPE' }).expect(400);
    await as(o).post('/orders/checkout').send({ items: [] }).expect(400);
    await as(o).post('/orders/checkout').send({ items: [line({ productId: 21, qty: 10 })] }).expect(400); // wallbox x10 is far above the balance
  });

  it('fitting needs a name, and cannot be dodged to pay less', async () => {
    const o = await signup('owner');
    await as(o).post('/orders/checkout').send({ items: [line({ mode: 'Garage' })] }).expect(400);
  });

  it('seller gets the order, moves it along, is paid at the end; cancel is blocked after packing', async () => {
    const owner = await signup('owner');
    const seller = await signup('parts'); // Mullick Auto Spares sells product 3
    const wrongSeller = await signup('tools'); // AutoMart Kolkata
    const [order] = (await as(owner).post('/orders/checkout').send({ items: [line()] }).expect(201)).body;
    expect((await as(seller).get('/orders/desk')).body.map((x: any) => x.id)).toContain(order.id);
    expect((await as(wrongSeller).get('/orders/desk')).body.map((x: any) => x.id)).not.toContain(order.id);
    await as(wrongSeller).post(`/orders/${order.id}/advance`).expect(403);

    const sellerBefore = await balance(seller);
    await as(seller).post(`/orders/${order.id}/advance`).expect(201); // packed
    await as(owner).post(`/orders/${order.id}/cancel`).expect(400);
    await as(seller).post(`/orders/${order.id}/advance`).expect(201); // shipped
    const done = (await as(seller).post(`/orders/${order.id}/advance`).expect(201)).body; // delivered
    expect(done.stepName).toBe('Delivered');
    expect(await balance(seller)).toBe(sellerBefore + order.paid);
    await as(seller).post(`/orders/${order.id}/advance`).expect(400);
  });

  it('other people cannot cancel or see your orders', async () => {
    const a = await signup('owner'), b = await signup('owner');
    const [order] = (await as(a).post('/orders/checkout').send({ items: [line()] })).body;
    await as(b).post(`/orders/${order.id}/cancel`).expect(404);
    expect((await as(b).get('/orders')).body).toEqual([]);
  });
});

describe('roadside / SOS', () => {
  const ask = (w: Who, service = 'Flat tyre / puncture') => as(w).post('/sos').send({ service, option: 'Fit my spare tyre', vehicleReg: 'WB02AK4521' });

  it('charges the fee, allows one open request, and the desk sees it', async () => {
    const o = await signup('owner'), admin = await signup('admin');
    const s = (await ask(o).expect(201)).body;
    expect(s.fee).toBe(299);
    expect(await balance(o)).toBe(12450 - 299);
    await ask(o).expect(400); // already one open
    expect((await as(admin).get('/sos/desk')).body.map((x: any) => x.id)).toContain(s.id);
  });

  it('unknown services are refused; free services need no balance', async () => {
    const o = await signup('owner');
    await ask(o, 'Teleport').expect(400);
    const s = (await ask(o, 'Accident help').expect(201)).body;
    expect(s.fee).toBe(0);
    expect(await balance(o)).toBe(12450);
  });

  it('only the desk assigns; a partner sees only its own jobs; cancelling refunds before dispatch only', async () => {
    const o = await signup('owner'), admin = await signup('admin'), tow = await signup('towing'), tow2 = await signup('garage');
    const s = (await ask(o, 'Flatbed towing').expect(201)).body;
    await as(tow).post(`/sos/${s.id}/advance`).send({ partner: 'Raju Towing Services' }).expect(403); // partners cannot self-assign
    await as(admin).post(`/sos/${s.id}/advance`).send({}).expect(400); // needs a partner
    await as(admin).post(`/sos/${s.id}/advance`).send({ partner: 'Raju Towing Services' }).expect(201);
    expect((await as(tow).get('/sos/desk')).body.map((x: any) => x.id)).toContain(s.id);
    await as(tow2).get('/sos/desk').expect(403);

    // cancelled once assigned but before "on the way": refunded
    await as(o).post(`/sos/${s.id}/cancel`).expect(201);
    expect(await balance(o)).toBe(12450);

    // second request: cancel after "on the way" is not refunded
    const s2 = (await ask(o, 'Battery jump-start').expect(201)).body;
    await as(admin).post(`/sos/${s2.id}/advance`).send({ partner: 'Raju Towing Services' }).expect(201);
    await as(tow).post(`/sos/${s2.id}/advance`).expect(201); // on the way
    await as(o).post(`/sos/${s2.id}/cancel`).expect(201);
    expect(await balance(o)).toBe(12450 - 349);
  });

  it('a partner assigned elsewhere cannot move the job', async () => {
    const o = await signup('owner'), admin = await signup('admin'), tow = await signup('towing');
    const s = (await ask(o, 'Fuel delivery').expect(201)).body;
    await as(admin).post(`/sos/${s.id}/advance`).send({ partner: '24×7 Crane & Tow' }).expect(201);
    await as(tow).post(`/sos/${s.id}/advance`).expect(403);
  });

  it('a plan covers call-out fees, and can be bought once', async () => {
    const o = await signup('owner');
    await as(o).post('/sos/plan').send({ name: 'Basic' }).expect(201);
    expect(await balance(o)).toBe(12450 - 499);
    await as(o).post('/sos/plan').send({ name: 'Plus' }).expect(400);
    const s = (await ask(o).expect(201)).body;
    expect(s.fee).toBe(0);
    expect(await balance(o)).toBe(12450 - 499);
  });

  it('runs to resolved', async () => {
    const o = await signup('owner'), admin = await signup('admin');
    const s = (await ask(o, 'Accident help').expect(201)).body;
    await as(admin).post(`/sos/${s.id}/advance`).send({ partner: 'Raju Towing Services' }).expect(201);
    for (let i = 0; i < 3; i++) await as(admin).post(`/sos/${s.id}/advance`).expect(201);
    expect((await as(o).get('/sos')).body[0].stepName).toBe('Resolved');
    await as(admin).post(`/sos/${s.id}/advance`).expect(400);
    await ask(o, 'Accident help').expect(201); // can ask again once resolved
  });
});

describe('profile and roles', () => {
  it('updates name and area, and switching role works only in test mode', async () => {
    const o = await signup('owner');
    const r = await as(o).patch('/me').send({ name: 'New Name', area: 'Howrah', role: 'garage' }).expect(200);
    expect(r.body).toMatchObject({ name: 'New Name', area: 'Howrah', role: 'garage', businessName: 'Auto Care Garage' });
    await as(o).patch('/me').send({ role: 'wizard' }).expect(400);
  });

  it('admins can assign a business; only superadmins change roles', async () => {
    const admin = await signup('admin'), sup = await signup('superadmin'), p = await signup('owner');
    await as(admin).patch(`/admin/users/${p.id}/business`).send({ businessName: 'Speed Fix Garage' }).expect(200);
    await as(admin).patch(`/admin/users/${p.id}/role`).send({ role: 'garage' }).expect(403);
    await as(sup).patch(`/admin/users/${p.id}/role`).send({ role: 'garage' }).expect(200);
    expect((await as(p).get('/me')).body).toMatchObject({ role: 'garage', businessName: 'Speed Fix Garage' });
  });
});

describe('vehicles', () => {
  it('lists the sample vehicles with health, and adds a new one', async () => {
    const o = await signup('owner');
    const list = (await as(o).get('/vehicles')).body;
    expect(list).toHaveLength(7);
    expect(list.every((v: any) => v.health >= 35 && v.health <= 100)).toBe(true);
    await as(o).post('/vehicles').send({ reg: 'WB74AB1234', model: 'Tata Nexon', cat: 'Private car', fuel: 'Petrol', year: 2023 }).expect(201);
    await as(o).post('/vehicles').send({ reg: 'WB74AB1234', model: 'Tata Nexon', cat: 'Private car', fuel: 'Petrol', year: 2023 }).expect(400);
    await as(o).post('/vehicles').send({ reg: 'bad', model: 'x', cat: 'Private car', fuel: 'Petrol', year: 2023 }).expect(400);
    const one = (await as(o).get('/vehicles/WB02AK4521')).body;
    expect(one.schedule.length).toBeGreaterThan(5);
    await as(o).get('/vehicles/NOPE').expect(404);
  });
});

describe('nearby places', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; delete process.env.GOOGLE_MAPS_API_KEY; });

  it('says so when there is no Google key, and needs a sign-in and a known category', async () => {
    delete process.env.GOOGLE_MAPS_API_KEY;
    await api().get('/api/places/nearby?category=fuel&lat=28.6&lng=77.2').expect(401);
    const w = await signup('owner');
    const r = await as(w).get('/places/nearby?category=fuel&lat=28.6&lng=77.2').expect(200);
    expect(r.body).toEqual({ google: false, places: [] });
    await as(w).get('/places/nearby?category=anything&lat=28.6&lng=77.2').expect(400);
    await as(w).get('/places/nearby?category=fuel&lat=999&lng=77.2').expect(400);
  });

  it('passes on Google ratings and reviews, and hides Google errors', async () => {
    const w = await signup('owner');
    process.env.GOOGLE_MAPS_API_KEY = 'test-key';
    const seen: any[] = [];
    const answer = (status: number, body: unknown) => { global.fetch = (async (url: any, o: any) => { seen.push([String(url), o]); return new Response(JSON.stringify(body), { status }); }) as typeof fetch; };
    answer(200, { places: [{ id: 'ChIJ1234567890', displayName: { text: 'A Pump' }, location: { latitude: 1, longitude: 2 }, rating: 4.2, userRatingCount: 31 }] });
    const r = await as(w).get('/places/nearby?category=fuel&lat=28.6&lng=77.2').expect(200);
    expect(r.body.places[0]).toMatchObject({ name: 'A Pump', lat: 1, lng: 2, rating: 4.2, ratings: 31, openNow: null });
    expect(JSON.parse(seen[0][1].body).textQuery).toBe('fuel station');
    expect(seen[0][1].headers['X-Goog-Api-Key']).toBe('test-key');
    answer(200, { nationalPhoneNumber: '033 1234', regularOpeningHours: { weekdayDescriptions: ['Monday: Open 24 hours'] }, reviews: [{ rating: 5, text: { text: 'Good' }, authorAttribution: { displayName: 'R' }, relativePublishTimeDescription: 'a week ago' }] });
    const v = await as(w).get('/places/ChIJ1234567890/details').expect(200);
    expect(v.body).toEqual({ phone: '033 1234', hours: ['Monday: Open 24 hours'], reviews: [{ author: 'R', rating: 5, when: 'a week ago', text: 'Good' }] });
    answer(403, { error: { message: 'bad key test-key' } });
    const bad = await as(w).get('/places/nearby?category=fuel&lat=28.6&lng=77.2').expect(502);
    expect(JSON.stringify(bad.body)).not.toContain('test-key');
  });
});

describe('IRA', () => {
  const real = global.fetch;
  afterEach(() => { global.fetch = real; delete process.env.IRA_AI; delete process.env.ANTHROPIC_API_KEY; });

  it('stays off unless switched on, and needs a sign-in', async () => {
    delete process.env.IRA_AI;
    await api().post('/api/ira/ask').send({ question: 'hi' }).expect(401);
    const w = await signup('owner');
    const r = await as(w).post('/ira/ask').send({ question: 'What is eVaahan?' }).expect(201);
    expect(r.body).toEqual({ ai: false });
    await as(w).post('/ira/ask').send({ question: 'x'.repeat(501) }).expect(400);
  });

  it('asks Claude with the site guide, and falls back quietly on errors and refusals', async () => {
    const w = await signup('owner');
    Object.assign(process.env, { IRA_AI: 'true', ANTHROPIC_API_KEY: 'test-key' });
    const seen: any[] = [];
    const answer = (status: number, body: unknown) => { global.fetch = (async (_u: any, o: any) => { seen.push(JSON.parse(o.body)); return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }); }) as typeof fetch; };
    const message = (stop_reason: string, text: string) => ({ id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } });
    answer(200, message('end_turn', JSON.stringify({ answer: 'Open Wallet.', screen: '/wallet' })));
    const r = await as(w).post('/ira/ask').send({ question: 'where is my cash', account: 'balance 10', history: [{ who: 'me', text: 'hi' }] }).expect(201);
    expect(r.body).toEqual({ ai: true, answer: 'Open Wallet.', screen: '/wallet' });
    expect(seen[0].model).toBe('claude-opus-5-5');
    expect(seen[0].system[0].text).toContain('WEBSITE GUIDE');
    expect(seen[0].messages[0].content).toContain('where is my cash');
    answer(200, message('refusal', ''));
    expect((await as(w).post('/ira/ask').send({ question: 'q' })).body).toEqual({ ai: false });
    answer(401, { type: 'error', error: { type: 'authentication_error', message: 'bad' } });
    expect((await as(w).post('/ira/ask').send({ question: 'q' })).body).toEqual({ ai: false });
  });
});

describe('configuration safety', () => {
  it('production refuses to start with dev shortcuts on', async () => {
    const { validateEnv } = require('../src/config');
    const good = { NODE_ENV: 'production', DATABASE_URL: 'postgres://x', JWT_SECRET: 'a'.repeat(48), SMS_PROVIDER: 'msg91', MSG91_AUTH_KEY: 'x', MSG91_TEMPLATE_ID: 'x' };
    expect(() => validateEnv(good)).not.toThrow();
    expect(() => validateEnv({ ...good, SMS_PROVIDER: '' })).toThrow(/SMS_PROVIDER/);
    for (const k of ['OTP_DEV_ECHO', 'DEMO_SEED', 'ALLOW_ROLE_SWITCH', 'DB_SYNCHRONIZE']) expect(() => validateEnv({ ...good, [k]: 'true' })).toThrow(k);
    expect(() => validateEnv({ ...good, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
    expect(() => validateEnv({ ...good, JWT_SECRET: 'change-me-' + 'x'.repeat(40) })).toThrow(/example/);
  });
});
