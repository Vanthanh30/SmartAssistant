export const messageText = (message) =>
  message?.role === 'user' ? message.cau_hoi || '' : message?.noi_dung_tra_loi || '';

export const messageTime = (message) =>
  message?.role === 'user' ? message.thoi_diem_hoi : message?.thoi_diem_tra_loi;
