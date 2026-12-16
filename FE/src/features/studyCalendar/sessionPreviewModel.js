export function sessionPreviewModel(session) {
  const title = (session.tieu_de || "").trim();
  const raw = (session.noi_dung_can_hoc || "").trim();
  const goal =
    raw === title
      ? ""
      : raw.startsWith(title + " · ")
        ? raw.slice(title.length + 3).trim()
        : raw;
  const rawResources = session.lesson?.resources || [];
  const groups = new Map();
  for (const r of rawResources) {
    if (!r?.ma_tai_lieu) continue;
    if (!groups.has(r.ma_tai_lieu))
      groups.set(r.ma_tai_lieu, { ...r, ranges: [] });
    groups.get(r.ma_tai_lieu).ranges.push([r.trang_bat_dau, r.trang_ket_thuc]);
  }
  for (const r of groups.values()) {
    r.ranges.sort((a, b) => a[0] - b[0]);
    r.ranges = r.ranges.reduce((list, current) => {
      const last = list.at(-1);
      if (last && current[0] <= last[1] + 1)
        last[1] = Math.max(last[1], current[1]);
      else list.push([...current]);
      return list;
    }, []);
  }
  const resources = groups.size ? [...groups.values()] : rawResources;
  return {
    noi_dung_can_hoc: goal,
    objectives: (session.lesson?.objectives || []).slice(0, 2),
    resources: resources.slice(0, 2),
    extraResources: Math.max(0, resources.length - 2),
    canStudy: !!session.ma_mon_hoc && session.trang_thai !== "cancelled",
    canEdit: session.trang_thai === "planned",
    canOpenGoogle: ["synced", "unverified"].includes(session.syncStatus),
    needsSyncRetry: [
      "error",
      "pending_sync",
      "reconnect_required",
      "unverified",
    ].includes(session.syncStatus),
    needsDeleteRetry: session.syncStatus === "pending_delete",
  };
}
