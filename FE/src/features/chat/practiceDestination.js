export function practiceDestination(ma_mon_hoc, ma_bai_on_tap, search = '') {
  const params = new URLSearchParams(search);
  params.set('view', 'study');
  params.set('studySet', ma_bai_on_tap);
  params.delete('studyAttempt');
  params.delete('attempt');
  return `/app/courses/${encodeURIComponent(ma_mon_hoc)}?${params}`;
}
