export const hasQuizAnswer = (value) =>
  typeof value === 'number' || (typeof value === 'string' && value.trim().length > 0);

export const isTextQuizItem = (item, set) =>
  item?.quizAnswerMode ? item.quizAnswerMode === 'text' : set?.quizAnswerMode === 'text';

export function quizSubmission(items, drafts, saved) {
  return items.map((item) => {
    const confirmed = saved.find((answer) => answer.ma_cau_hoi === item.ma_cau_hoi);
    const value = confirmed?.locked ? confirmed.tra_loi_nguoi_dung : drafts[item.ma_cau_hoi];
    return {
      ma_cau_hoi: item.ma_cau_hoi,
      tra_loi_nguoi_dung: typeof value === 'string' ? value.normalize('NFC').trim() || null : value ?? null,
    };
  });
}
