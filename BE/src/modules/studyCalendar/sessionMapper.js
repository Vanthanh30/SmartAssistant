import { createHash } from 'node:crypto';
import { fromDb } from '../../helpers/values.js';
import { json } from '../../shared/repository.js';
import { SESSION_COMPLETION_MIN_SCORE } from './policy.js';
import { sessionScopeFingerprint } from '../conversations/sessionChatScope.js';
// MySQL stores JSON object keys in its own order. Renaming older metadata must
// not make an unchanged lesson appear stale after a notification write.
const stableValue = (value) =>
  Array.isArray(value)
    ? value.map(stableValue)
    : value && Object.getPrototypeOf(value) === Object.prototype
      ? Object.fromEntries(
          Object.keys(value)
            .sort()
            .map((key) => [key, stableValue(value[key])]),
        )
      : value;
export const revision = (b) =>
  Number.parseInt(
    createHash('sha256')
      .update(
        JSON.stringify(
          stableValue([
            b.tieu_de,
            b.noi_dung_can_hoc,
            b.bat_dau_luc,
            b.ket_thuc_luc,
            b.trang_thai,
            b.nhac_truoc_phut,
            b.ma_tai_lieu,
            b.trang_bat_dau,
            b.trang_ket_thuc,
            ...(b.lesson ? [b.lesson] : []),
            ...(b.attendance || b.missedAt ? [b.attendance || null, b.missedAt || null] : []),
          ]),
        ),
      )
      .digest('hex')
      .slice(0, 7),
    16,
  ) + 1;
export const decorate = (b) => {
  const c = json(b.dieu_kien_hoc) || {},
    scope = c.sessions?.[String(b.ma_buoi_hoc)] || {};
  return {
    ...b,
    trang_thai: fromDb(b.trang_thai),
    trang_bat_dau: scope.trang_bat_dau,
    trang_ket_thuc: scope.trang_ket_thuc,
    lesson: scope.lesson || null,
    movedAt: scope.movedAt || null,
    moveHistory: scope.moveHistory || [],
    attendance: scope.attendance || null,
    missedAt: scope.missedAt || null,
  };
};
const HAS_VI_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/iu;

function readableSessionTitle(b) {
  const rawTitle = String(b.tieu_de || '').trim();
  const topics = (b.lesson?.topics || []).map((t) => String(t?.title || '').trim()).filter(Boolean);
  const looksTruncated = /(?:\.\.\.|…)$/.test(rawTitle);
  const missingDiacritics =
    !HAS_VI_DIACRITIC_RE.test(rawTitle) && topics.some((t) => HAS_VI_DIACRITIC_RE.test(t));
  if (topics.length > 0 && (missingDiacritics || looksTruncated)) {
    const joined = topics.slice(0, 2).join(' · ');
    if (joined.length > rawTitle.replace(/(?:\.\.\.|…)$/, '').trim().length || missingDiacritics) {
      return joined.slice(0, 200);
    }
  }
  return rawTitle || 'Buổi học theo kế hoạch';
}

export const dto = (b) => {
  const conditions = json(b.dieu_kien_hoc);
  const version = revision(b);
  return {
    ma_buoi_hoc: String(b.ma_buoi_hoc),
    ma_ke_hoach: String(b.ma_ke_hoach),
    ma_mon_hoc: String(b.ma_mon_hoc),
    ...(b.ten_mon_hoc ? { ten_mon_hoc: b.ten_mon_hoc } : {}),
    ma_tai_lieu: String(b.ma_tai_lieu),
    trang_bat_dau: b.trang_bat_dau,
    trang_ket_thuc: b.trang_ket_thuc,
    tieu_de: readableSessionTitle(b),
    noi_dung_can_hoc: b.noi_dung_can_hoc,
    lesson: b.lesson || null,
    sessionScopeHash: sessionScopeFingerprint(b.lesson?.resources),
    movedAt: b.movedAt || null,
    moveHistory: b.moveHistory || [],
    attendance: b.attendance || null,
    missedAt: b.missedAt || null,
    bat_dau_luc: new Date(b.bat_dau_luc).toISOString(),
    ket_thuc_luc: new Date(b.ket_thuc_luc).toISOString(),
    nhac_truoc_phut: b.nhac_truoc_phut,
    trang_thai: b.trang_thai,
    completionThreshold: SESSION_COMPLETION_MIN_SCORE,
    googleSync: !!b.dinh_danh_su_kien_google,
    syncStatus: !b.dinh_danh_su_kien_google
      ? 'local'
      : conditions?.googleSync?.[String(b.ma_buoi_hoc)]?.phien_ban === version
        ? 'synced'
        : 'unverified',
    version,
    requestId: conditions?.requestIds?.[String(b.ma_buoi_hoc)] || null,
  };
};
