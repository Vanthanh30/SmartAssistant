# Quiz tự nhập câu trả lời

Khi tạo quiz, gửi `quizAnswerMode: "text"`; mặc định vẫn là `"choice"`.
Giao diện chọn chế độ có trong phần Quiz & flashcard của môn và phần luyện tập
theo buổi học. Bộ quiz cũ tiếp tục dùng lựa chọn A–D.

Backend chuyển câu hỏi đã kiểm chứng thành câu hỏi trả lời ngắn độc lập, sinh
đáp án tham khảo, 1–6 ý chấm có tổng trọng số 100 và danh sách lỗi sai bản chất.
Một lượt kiểm chứng riêng phải chấp nhận câu hỏi và tiêu chí trước khi lưu.
Tiêu chí được lưu cố định trong `cau_hoi_on_tap.nguon_tham_khao.shortAnswer`;
`shortAnswerEvidence` giữ nguyên trích dẫn đã kiểm chứng. Đáp án, tiêu chí và
trích dẫn chỉ được gửi cho người học sau khi xác nhận câu trả lời.

API xác nhận/nộp bài nhận `tra_loi_nguoi_dung` là chuỗi tối đa 4.000 ký tự hoặc
`null` để bỏ qua. Chọn đáp án vẫn nhận chỉ số 0–3. Backend kiểm tra kiểu theo bộ
quiz, không tin điểm/đánh giá từ client. AI đánh giá từng ý và trích dẫn bài làm;
backend xác thực cấu trúc, chỉ số tiêu chí, bằng chứng và tính điểm theo trọng số.
Đủ ý đạt 100 là đúng; có điểm dưới 100 là đúng một phần; 0 là sai. Lỗi sai bản chất
đã quy định trong tiêu chí làm điểm câu đó bằng 0. Số dòng và độ dài không quyết
định điểm. So khớp trực tiếp chỉ chuẩn hóa Unicode và khoảng trắng, giữ nguyên
hoa/thường, dấu, ký hiệu, đơn vị.

Không cần đổi cấu trúc database phiên bản 16. Trường TEXT
`chi_tiet_lam_bai.tra_loi_nguoi_dung` lưu câu tự nhập bằng JSON có
`format: "short-answer-v1"`, `noi_dung` và `ket_qua_cham`. Bộ chọn đáp án vẫn lưu
A–D. Phản hồi API giải mã thành chuỗi trả lời và `ket_qua_cham` riêng. Điểm bộ
quiz là trung bình điểm từng câu, gồm điểm từng phần và câu bỏ qua. Chỉ câu đủ
100 điểm mới được tính vào số câu đúng và mục nắm vững.

Lượt gọi AI chạy trước transaction ghi điểm; trước khi ghi, backend khóa lần
làm bài, kiểm tra lại tài khoản, nội dung câu hỏi, câu trả lời và kết quả đã lưu.
Gửi lại cùng câu trả lời đã chấm trả kết quả cũ; đổi câu đã chấm bị từ chối.
AI lỗi, không đủ căn cứ hay phản hồi sai cấu trúc trả
`503 QUIZ_GRADING_UNAVAILABLE`, không lưu điểm sai hoặc hoàn thành bài.
Giao diện giữ bản nháp để thử lại. Các lượt gọi chia nhóm và tối đa 3 nhóm
đồng thời, có thời hạn chung 180 giây cho chấm bài.

Các file kiểm thử tự động, dữ liệu mẫu và script smoke đã được xóa theo yêu cầu
sau khi kiểm tra. Lần chạy trước khi xóa đạt 54 kiểm tra BE và 6 kiểm tra FE.
Các kiểm tra này xác nhận hợp đồng chấm và tính điểm, không đo độ chính xác
ngữ nghĩa của mô hình. Có thể chạy `npm run lint` trong BE/FE và `npm run build`
trong FE để kiểm tra mã hiện tại. Cần đánh giá thêm trên câu trả lời tiếng Việt
được người chấm gán nhãn khi đổi mô hình hoặc tiêu chí.
