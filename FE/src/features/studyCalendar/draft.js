import { localNow } from './dates.js';

export function initialPlan() {
  return {
    week: localNow().startOf('week').toISODate(),
    goals: [{ ma_mon_hoc: null, noi_dung_can_hoc: '', sessions: 3, duration: 60, priority: 'normal' }],
    free: [],
    busy: [],
    exceptions: [],
    breakMinutes: 10,
    maxSessionsPerDay: 3,
    maxMinutesPerDay: 180,
    preferred: 'none',
    alternate: true,
    nhac_truoc_phut: 10,
    googleSync: false,
    locked: [],
  };
}
