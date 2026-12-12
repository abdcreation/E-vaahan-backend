import { SCH, VEHICLE_KIND } from './catalog';
import { Vehicle } from '../entities';

const hashN = (s: string) => {
  let h = 7;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
};
export const vehicleKind = (v: Pick<Vehicle, 'cat'>) => VEHICLE_KIND[v.cat] ?? 'car';

export type SchedItem = { name: string; cost: number; due: number; unit: 'km' | 'mo'; status: 'Overdue' | 'Due soon' | 'OK' };

/**
 * Service schedule for a vehicle. Until real service records exist, "last done" is simulated
 * from the registration number (same as the app), so results are stable per vehicle.
 */
export function schedule(v: Pick<Vehicle, 'reg' | 'cat'>): SchedItem[] {
  return SCH[vehicleKind(v)].map(([name, km, mo, cost]) => {
    const every = km || mo;
    const due = every - (hashN(v.reg + name) % Math.round(every * 1.2));
    const status = due < 0 ? 'Overdue' : due < every * 0.15 ? 'Due soon' : 'OK';
    return { name, cost, due, unit: km ? 'km' : 'mo', status };
  });
}
export const health = (v: Pick<Vehicle, 'reg' | 'cat'>) => {
  const s = schedule(v);
  return Math.max(35, 100 - s.filter((x) => x.status === 'Overdue').length * 14 - s.filter((x) => x.status === 'Due soon').length * 5);
};
/** Estimate a garage sends for a job: the job itself, items already due, and labour. */
export const estimateFor = (v: Pick<Vehicle, 'reg' | 'cat'>, task: string): [string, number][] => [
  [task, 1800],
  ...schedule(v).filter((x) => x.status !== 'OK' && x.cost).slice(0, 3).map((x): [string, number] => [x.name, x.cost]),
  ['Labour', 900],
];
