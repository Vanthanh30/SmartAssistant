export function moveMetadata(row, next, previous = {}, now = new Date()) {
  const before = {
    bat_dau_luc: new Date(row.bat_dau_luc).toISOString(),
    ket_thuc_luc: new Date(row.ket_thuc_luc).toISOString(),
  };
  const changed =
    +new Date(before.bat_dau_luc) !== +new Date(next.bat_dau_luc) ||
    +new Date(before.ket_thuc_luc) !== +new Date(next.ket_thuc_luc);
  const history = previous.moveHistory || [];
  if (!changed) return previous.movedAt ? { movedAt: previous.movedAt, moveHistory: history } : {};
  const movedAt = now.toISOString();
  return {
    movedAt,
    moveHistory: [
      ...history,
      {
        from: before,
        to: { bat_dau_luc: next.bat_dau_luc, ket_thuc_luc: next.ket_thuc_luc },
        at: movedAt,
        ...(new Date(before.ket_thuc_luc) <= now ? { reason: 'makeup' } : {}),
      },
    ].slice(-10),
  };
}
