# eVaahan backend

NestJS + PostgreSQL (TypeORM), written in TypeScript. It holds the rules the mobile app (`C:\evaahan-app`) used to keep on the phone.
Everything is checked by 40 end-to-end tests that run against a real PostgreSQL.

## Run it

```powershell
cd C:\evaahan-backend
npm install
copy .env.example .env      # then put a long random value in JWT_SECRET (see the comment in the file)
npm run dev:db              # terminal 1: starts a local PostgreSQL on port 54330 (no Docker needed)
npm run dev                 # terminal 2: starts the API on http://localhost:3000/api
npm test                    # runs the 40 tests (starts its own throw-away database)
```

Health check: `GET http://localhost:3000/api/health`. For a normal PostgreSQL (or Docker), just set `DATABASE_URL` and skip `dev:db`.

## What it does

| Area | Endpoints |
|---|---|
| Sign-in | `POST /auth/otp/request`, `/auth/otp/verify`, `/auth/register`. `GET/PATCH /me` |
| Wallet | `GET /wallet`, `POST /wallet/add`, `/wallet/send` |
| Vehicles | `GET/POST /vehicles`, `GET /vehicles/:reg` (health score + service schedule), `GET /documents` |
| FASTag & challans | `GET /fastag`, `POST /fastag/:reg/recharge`, `GET /challans`, `POST /challans/:id/pay` |
| Service | `POST/GET /service-jobs`, `POST /service-jobs/:id/approve` (owner), `GET /service-jobs/desk`, `POST /service-jobs/:id/advance` (garage), `GET /garages` |
| Parts shop | `GET /products`, `POST /orders/checkout`, `GET /orders`, `POST /orders/:id/cancel`, `GET /orders/desk`, `POST /orders/:id/advance` (seller) |
| Roadside / SOS | `GET /sos/services`, `POST /sos`, `GET /sos`, `POST /sos/:id/cancel`, `POST /sos/plan`, `GET /sos/desk`, `POST /sos/:id/advance` (admin / towing) |
| Staff | `PATCH /admin/users/:id/business` (admin), `PATCH /admin/users/:id/role` (super admin) |

All paths start with `/api`. Send `Authorization: Bearer <token>` on everything except sign-in and health.
Payments accept an `Idempotency-Key` header: a retry with the same key never charges twice.

## The rules it enforces (the prototype's bugs, fixed)

- **Real sign-in.** A random 6-digit code, stored only as a hash, valid for 5 minutes, 5 tries, single use, replaced by a newer one. Signup tokens can't be used as logins.
- **One wallet per account**, and every balance change goes through one function that locks the account, checks the balance and writes a ledger line. Balance always equals the ledger. Parallel payments can't overdraw; two people paying each other can't deadlock.
- **Hand-offs between roles.** An owner's service request lands on the garage's desk; the garage accepts and sends an estimate; the owner approves and pays; the garage delivers and is paid. Parts orders reach the seller who owns the product. SOS requests reach the admin desk, which assigns a partner who then sees only its own jobs.
- **Prices are never taken from the app.** Checkout works the price out from the catalogue, checks the part fits the vehicle, applies the coupon and splits the discount to the rupee. A cancel refunds exactly what that line was charged.
- **Permissions are enforced** on the server by role, and by business name (a garage only sees jobs sent to it).
- **Production safety.** With `NODE_ENV=production` the server refuses to start if `OTP_DEV_ECHO`, `DEMO_SEED`, `ALLOW_ROLE_SWITCH` or `DB_SYNCHRONIZE` is true, or `JWT_SECRET` is short or still the example.

## Test-mode switches (`.env`) and what to do before going live

| Setting | Test value | Before real users |
|---|---|---|
| `OTP_DEV_ECHO` | `true` returns the code in the response | `false`, and plug an SMS provider in at the marked line in `src/auth/auth.service.ts` |
| `DEMO_SEED` | gives each new account sample vehicles, ₹12,450, and a business name for garage/seller roles | `false` |
| `ALLOW_ROLE_SWITCH` | any user can switch to any role (the app's Profile screen) | `false`. Roles and business names are then set by staff through `/admin/users/...` after checking the person |
| `DB_SYNCHRONIZE` | tables are created from the code | `false`, and use migrations |

## Not built yet

- Real payments: `POST /wallet/add` credits instantly. For real money, create an order with the payment gateway and credit only from its signed webhook.
- SMS sending, push notifications, photo/document upload, KYC checks.
- Insurance quotes and claims, rentals and travel, the executive tools, and the IRA assistant.
- Platform commission on payouts (the hook is marked in the service and shop controllers).
- Database migrations, rate limits per user (there is a per-IP limit), and an audit log of staff actions.

## Connecting the mobile app

The app currently keeps everything on the phone (`src/store.ts`). Next step: replace each store action with a call to the matching endpoint above, keep the token in secure storage (`expo-secure-store`), and use `http://10.0.2.2:3000/api` as the base URL from the Android emulator.
