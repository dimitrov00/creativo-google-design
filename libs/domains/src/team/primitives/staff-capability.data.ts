/**
 * What a staff level may do — the field `staffCapability`, the ONLY source
 * of these strings (`docs/designs/staff-permissions.md`, P2). The owner
 * sets, per level, how far each reaches (`AccessScope`); the callables that
 * enforce one read it through `StaffAccessSystem`.
 *
 * **A capability exists only once it is enforced (P13).** This dictionary
 * holds the capabilities whose stage has shipped — stage A's six, the calls
 * that already judged the stored account, and stage C's `CLIENT_SEARCH`,
 * which `firestore.rules` judges. A planned one keeps today's fixed
 * behaviour until its stage adds it here, so the editor can never save a
 * cell nothing reads. Dictionary order is the editor's order.
 */
export const StaffCapability = {
  /** Block time, clear or move a block, change one day's breaks (`setDayExceptions`). */
  TimeOff: 'TIME_OFF',
  /** Weekly hours and standing breaks (`setRosterWeek`, `amendRosterBreaks`). */
  Hours: 'HOURS',
  /** The whole clientele: the client list and the search over it (`firestore.rules`, list on `customers` and `users`). */
  ClientSearch: 'CLIENT_SEARCH',
  /** Own: own numbers and own goal. All: the shop's and every barber's (`staffAnalytics`, `setAnalyticsGoal`). */
  Analytics: 'ANALYTICS',
  /** A barber's name, title, bio, Instagram, experience (`editBarber`, the profile part). */
  TeamProfiles: 'TEAM_PROFILES',
  /** A barber's services, prices and durations (`setBarberOfferings`). */
  TeamOfferings: 'TEAM_OFFERINGS',
  /** Add a barber, their shops, working period, booking access and pool flag, delete a draft, the full Team list. */
  TeamManage: 'TEAM_MANAGE',
} as const;
export type StaffCapability =
  (typeof StaffCapability)[keyof typeof StaffCapability];

/**
 * The group a capability's row stands in on a level's page — the field
 * `capabilityGroup`, the ONLY source of these strings (P2, P10). A group
 * enters with its first capability: «Каса» arrives with stage B. Dictionary
 * order is the page's order.
 */
export const CapabilityGroup = {
  /** The schedule: blocked time and working hours. */
  Schedule: 'SCHEDULE',
  /** The clientele. */
  Clients: 'CLIENTS',
  /** The figures. */
  Analytics: 'ANALYTICS',
  /** The team's records. */
  Team: 'TEAM',
} as const;
export type CapabilityGroup =
  (typeof CapabilityGroup)[keyof typeof CapabilityGroup];
