export const syncCandidates = (sessions) =>
  sessions.filter(
    (s) =>
      s.trang_thai !== "cancelled" &&
      s.syncStatus !== "pending_delete" &&
      s.syncStatus !== "synced",
  );

// One explicit user action, bounded sequential provider requests. A failure does
// not undo saved sessions or successes; retry uses deterministic event IDs.
export async function syncSelectedSessions(
  sessions,
  write,
  onResult,
  shouldStop = () => false,
) {
  for (const session of sessions) {
    if (shouldStop()) break;
    try {
      const result = await write(`/lich-hoc/${session.ma_buoi_hoc}/thu-dong-bo`, {
        version: session.version,
        intent: "sync",
      });
      if (result.syncStatus !== "synced" || !result.googleConfirmed)
        throw Error("Google chưa xác nhận đồng bộ.");
      onResult(session.ma_buoi_hoc, { trang_thai: "success", session: result });
    } catch (error) {
      onResult(session.ma_buoi_hoc, { trang_thai: "error", message: error.message });
      if (error.status === 429) break;
    }
  }
}
