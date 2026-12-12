export const PUBLIC_ROLES = [
  'owner', 'cvowner', 'driver', 'cvdriver', 'autodriver', 'fleet', 'transport',
  'mechanic', 'garage', 'towing', 'wash', 'dealer', 'showroom', 'parts', 'tools',
  'weigh', 'fuel', 'ev', 'parking', 'puc', 'rental', 'school', 'agent', 'stay',
] as const;
export const STAFF_ROLES = ['executive', 'admin', 'superadmin'] as const;
export const ALL_ROLES: string[] = [...PUBLIC_ROLES, ...STAFF_ROLES];

export type RoleName = (typeof PUBLIC_ROLES)[number] | (typeof STAFF_ROLES)[number];

/** Who may act on the other side of each hand-off. */
export const GARAGE_ROLES = ['garage', 'mechanic'];
export const SELLER_ROLES = ['parts', 'tools', 'dealer', 'showroom'];
export const SOS_DESK_ROLES = ['admin', 'superadmin', 'towing'];
export const ADMIN_ROLES = ['admin', 'superadmin'];

export const isStaff = (r: string) => (STAFF_ROLES as readonly string[]).includes(r);
