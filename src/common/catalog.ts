// Reference data shared with the mobile app (same numbers as the prototype).

export const SERVICE_STEPS = ['Requested', 'Accepted', 'Estimate', 'In service', 'Ready', 'Delivered'] as const;
export const SOS_STEPS = ['Requested', 'Partner assigned', 'On the way', 'Arrived', 'Resolved'] as const;
export type InstallMode = 'Self' | 'Garage' | 'Mechanic';
export const ORDER_STEPS: Record<InstallMode, string[]> = {
  Self: ['Ordered', 'Packed', 'Shipped', 'Delivered'],
  Garage: ['Ordered', 'Shipped to garage', 'Received at garage', 'Installation scheduled', 'Installed'],
  Mechanic: ['Ordered', 'Part with mechanic', 'Mechanic on the way', 'Installed'],
};

export const COUPONS: Record<string, { label: string; min: number; calc: (parts: number, labour: number, safety: number) => number }> = {
  FIRST100: { label: '₹100 off on orders above ₹999', min: 999, calc: () => 100 },
  FIT50: { label: '50% off installation labour', min: 0, calc: (_p, l) => Math.round(l / 2) },
  SAFE10: { label: '10% off safety items', min: 0, calc: (_p, _l, s) => Math.round(s / 10) },
};

// [name, base price in rupees, eta minutes]
export const SOS_SERVICES: Record<string, { price: number; eta: number }> = {
  'Flat tyre / puncture': { price: 299, eta: 20 },
  'Battery jump-start': { price: 349, eta: 20 },
  'Battery replacement': { price: 3499, eta: 40 },
  "Engine won't start": { price: 399, eta: 25 },
  Overheating: { price: 399, eta: 25 },
  'Brake / clutch problem': { price: 499, eta: 30 },
  'Minor repair at spot': { price: 399, eta: 25 },
  'Flat tyre on truck / bus': { price: 899, eta: 45 },
  'Fuel delivery': { price: 199, eta: 30 },
  'Wrong fuel filled': { price: 2499, eta: 45 },
  'EV mobile charging': { price: 799, eta: 40 },
  'CNG ran out': { price: 0, eta: 35 },
  'Flatbed towing': { price: 1499, eta: 35 },
  'Wheel-lift towing': { price: 999, eta: 30 },
  'Two-wheeler towing': { price: 599, eta: 30 },
  'Heavy vehicle towing': { price: 4999, eta: 60 },
  'Crane recovery (ditch, water)': { price: 6999, eta: 60 },
  'Stuck in mud / sand (winch)': { price: 2999, eta: 50 },
  'Locked out': { price: 599, eta: 30 },
  'Lost key: duplicate on spot': { price: 2499, eta: 60 },
  'Key broken in lock': { price: 699, eta: 35 },
  'Accident help': { price: 0, eta: 15 },
  'Spot survey for insurance': { price: 0, eta: 90 },
  'Safe escort (women & night travel)': { price: 0, eta: 20 },
  'Replacement driver': { price: 899, eta: 40 },
  'Taxi to continue journey': { price: 0, eta: 20 },
  'Safe vehicle custody': { price: 299, eta: 40 },
  'Spare part delivery': { price: 149, eta: 60 },
};

export const RSA_PLANS: Record<string, number> = { Basic: 499, Plus: 999, Pro: 1799 };

/** Service schedule per vehicle kind: [item, every km (0 = time only), every months, typical cost]. */
export const SCH: Record<string, [string, number, number, number][]> = {
  car: [['Engine oil & oil filter', 10000, 12, 2200], ['Air filter', 20000, 24, 450], ['AC cabin filter', 15000, 12, 500], ['Brake pads', 20000, 24, 2400], ['Brake fluid', 40000, 24, 600], ['Coolant', 40000, 36, 900], ['Spark plugs', 40000, 48, 1200], ['Wheel alignment & balancing', 10000, 12, 700], ['Tyre rotation', 10000, 12, 300], ['Battery check', 10000, 12, 0], ['Clutch inspection', 40000, 36, 0], ['Gear oil', 60000, 48, 1500]],
  '2w': [['Engine oil', 3000, 6, 450], ['Air filter', 12000, 12, 250], ['Spark plug', 10000, 12, 180], ['Brake shoes', 10000, 12, 350], ['Drive belt / chain kit', 20000, 24, 1200], ['Battery check', 6000, 6, 0], ['Tyre check', 5000, 6, 0]],
  ev: [['Brake pads', 20000, 24, 2600], ['Tyre rotation & alignment', 10000, 12, 800], ['Cabin filter', 15000, 12, 600], ['HV battery health check', 10000, 12, 0], ['Battery coolant', 50000, 48, 1800], ['Software update', 10000, 12, 0]],
  auto: [['Engine oil', 5000, 6, 500], ['CNG kit service', 10000, 12, 800], ['CNG cylinder hydro-test', 0, 36, 1500], ['Clutch & brake adjustment', 5000, 6, 300], ['Air filter', 10000, 12, 200], ['Spark plug', 10000, 12, 150], ['Tyre check', 5000, 6, 0]],
  toto: [['Battery health & terminals', 3000, 1, 0], ['Motor & controller check', 5000, 3, 300], ['Brake shoes', 5000, 6, 250], ['Tyres', 8000, 12, 1800], ['Wiring & lights', 5000, 6, 200], ['Suspension greasing', 3000, 3, 150]],
  cv: [['Engine oil & filter (diesel)', 10000, 6, 3200], ['Fuel filter', 20000, 12, 800], ['Chassis greasing', 5000, 1, 300], ['Leaf spring inspection', 10000, 6, 0], ['Clutch plate check', 30000, 24, 0], ['Brake liners', 20000, 12, 2200], ['Tyre rotation', 10000, 6, 300], ['Air filter', 20000, 12, 700], ['Fitness certificate renewal', 0, 24, 1200]],
};
export const VEHICLE_KIND: Record<string, string> = {
  'Two-wheeler': '2w', 'EV car': 'ev', 'Auto rickshaw': 'auto', '3W cargo loader': 'auto', 'E-rickshaw / Toto': 'toto',
  'Pickup / daala': 'cv', 'Mini truck': 'cv', Truck: 'cv', Bus: 'cv',
};
