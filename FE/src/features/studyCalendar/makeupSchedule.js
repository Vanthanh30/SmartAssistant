import { DateTime } from "luxon";
import { initialPlan } from "./draft.js";
import { ZONE, weekOf } from "./dates.js";

export function movePlanToDate(plan, date) {
  const selected = DateTime.fromISO(date, { zone: ZONE });
  if (!selected.isValid) return plan;
  return {
    ...plan,
    week: weekOf(date),
    studyFrom: date,
    studyTo: date,
    free: plan.free.map((range) => ({ ...range, day: selected.weekday })),
  };
}

export function initialMakeupPlan(session, draftPlan, now) {
  const current = now
    ? DateTime.fromISO(new Date(now).toISOString(), { zone: ZONE })
    : DateTime.now().setZone(ZONE);
  const original = DateTime.fromISO(session.bat_dau_luc, { zone: ZONE });
  const duration = Math.round(
    (new Date(session.ket_thuc_luc) - new Date(session.bat_dau_luc)) / 60000,
  );
  let candidate = original;
  if (candidate <= current) {
    candidate = current.startOf("day").set({ hour: original.hour, minute: original.minute });
    if (candidate <= current) candidate = candidate.plus({ days: 1 });
  }
  return movePlanToDate({
    ...initialPlan(),
    ...(draftPlan?.free?.length ? draftPlan : {}),
    free: [{
      day: candidate.weekday,
      bat_dau_luc: candidate.toFormat("HH:mm"),
      ket_thuc_luc: candidate.plus({ minutes: duration }).toFormat("HH:mm"),
    }],
    goals: [{
      ma_mon_hoc: session.ma_mon_hoc,
      ma_tai_lieu: session.ma_tai_lieu,
      trang_bat_dau: session.trang_bat_dau,
      trang_ket_thuc: session.trang_ket_thuc,
      noi_dung_can_hoc: session.noi_dung_can_hoc || session.tieu_de,
      sessions: 1,
      duration: Math.min(180, Math.max(15, duration)),
      priority: "normal",
    }],
    locked: [],
  }, candidate.toISODate());
}
