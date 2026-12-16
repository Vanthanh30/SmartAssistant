# Hiểu câu hỏi trước khi trả lời PDF

Luồng hiện tại giữ nguyên câu hỏi gốc và phạm vi tài liệu của người dùng. Câu hỏi dùng để truy hồi được lưu riêng trong `cau_hoi_truy_hoi`.

Tác vụ ngôn ngữ có intent `translate`: `translationRequest.js` nhận các yêu cầu trực tiếp, không dấu và tham chiếu như “nghĩa của câu trên”; bộ phân loại ngữ nghĩa xử lý các cách diễn đạt khác. `translationAnswer.js` chọn câu/từ từ yêu cầu hoặc câu trả lời thành công gần nhất, kiểm tra chuỗi gốc khớp nguyên văn và kiểm chứng bản dịch độc lập. Không đi qua truy hồi/kiểm chứng kiến thức PDF. Nếu kết quả kiểm tra chưa đạt thì cho sửa đúng một lần rồi kiểm tra lại; thiếu câu gốc hoặc nhiều câu chưa rõ thì hỏi lại. Những câu hỏi ý nghĩa khái niệm/công thức vẫn đi theo luồng tài liệu bên dưới.

`knowledgeScope: 'translation'`, `responseTask: 'translation'` và metadata `translation` được lưu trong JSON hiện có, trả lại khi tải lịch sử. Metadata ghi ngôn ngữ nguồn/đích, câu gốc, lượt tham chiếu và `fidelityChecked`; `ket_qua_kiem_chung` giữ `chưa kiểm chứng` để không coi dịch ngôn ngữ là kiểm chứng bằng PDF. Chỉ kế thừa trích dẫn gốc sau khi đối chiếu lại nguồn hiện tại và phạm vi đã chọn. Từ vựng/ngữ pháp/ví dụ mới chỉ hiển thị khi được yêu cầu, có nhãn ví dụ minh họa.

1. Chuẩn hóa những cụm hỏi phổ biến như `la j`, `khai niem`, `cong thuc`; không thay số liệu hoặc mã định danh.
2. Giải quyết tham chiếu bằng lịch sử hội thoại. Chỉ dùng chủ thể trước đó nếu xác định được duy nhất một chủ thể. Câu thiếu chủ thể như “công thức” cần hỏi lại khi chưa có ngữ cảnh rõ.
3. Truy hồi trong đúng tài liệu đã chọn. Từ vựng sửa lỗi được lấy từ các đoạn nguồn vừa truy hồi, không từ một kho kiến thức trả lời theo môn học.
4. Chỉ sửa lỗi một ký tự hoặc đảo hai ký tự liền nhau ở từ dài khi có duy nhất một ứng viên trong nguồn; tối đa hai sửa đổi. Không sửa mờ từ ngắn, mã viết hoa, số liệu hoặc biểu thức tính toán.
5. Mở rộng viết tắt từ định nghĩa `Tên đầy đủ (MÃ)` trong nguồn. Một số viết tắt thao tác như `ct` chỉ mở rộng khi cách hiểu có mặt trong nguồn; nếu vừa có “công thức” vừa có “cấu tạo” thì hỏi lại. Không cam kết hiểu mọi viết tắt.
6. Nếu sửa câu hỏi, truy hồi lại tối đa một lần trong nguyên phạm vi. Hiển thị “Mình hiểu câu hỏi là…” để người dùng biết hệ thống đã sửa gì.
7. Đoạn có điểm tương đồng ngữ nghĩa đo được từ 0,75 trở lên và khớp phần truy hồi có thể được chuyển đến Gemini dù không trùng toàn bộ từ khóa. Nhánh này luôn qua sinh đáp án và kiểm chứng độc lập; điểm tương đồng không được coi là bằng chứng.
8. Giữ nguyên kiểm tra trích dẫn, nội dung nguồn, quyền sở hữu và thay đổi nguồn trước khi lưu.

Tạo ví dụ đi qua `exampleRequest.js`/`exampleAnswer.js` trước bước kiểm tra độ bao phủ từ khóa của câu trả lời thông thường. Số lượng và điều kiện giữ từ yêu cầu gốc; truy hồi riêng tìm quy tắc trong chủ đề đã giải quyết tham chiếu. Ví dụ mới không cần khớp nguyên văn PDF, còn trích dẫn quy tắc bắt buộc khớp nguồn được cấp quyền. Kiểm tra độc lập từng ví dụ, đúng ngôn ngữ (câu ngữ pháp tiếng Anh phải là câu tiếng Anh), thì, dấu hiệu, số lượng và không lặp. Một lần sửa có giới hạn; không xuất ví dụ kiểm tra thất bại như đáp án đã xác minh.

`answerRouting.js` phân biệt thiếu bằng chứng với cần làm rõ, kiểm chứng thất bại và lỗi API. Chỉ thiếu bằng chứng ở câu hỏi thông thường `auto` mới thử kiến thức chung. Kết quả bổ sung có `knowledgeScope: general`/`fallbackReason`, không có trích dẫn PDF, kiểm chứng PDF là `chưa kiểm chứng`. Phạm vi trang/chương/buổi học, câu hỏi theo tài liệu và chế độ `documents` không tự mở rộng. Luồng dịch giữ nguyên kiểm chứng câu gốc riêng.

## Hỏi tiếp theo chủ đề và ranh giới mục (13/12/2026)

- Các câu như “cách dùng của nó”, “dấu hiệu nhận biết của nó” và “điều kiện áp dụng của nó” giữ chủ đề đã xác định, đồng thời tạo câu hỏi đầy đủ về khía cạnh mới. Không cần gọi bộ phân loại AI cho các mẫu rõ ràng này.
- Với chủ đề có tên mục khớp trong PDF hiện tại, hệ thống đọc toàn bộ mục từ tiêu đề đến trước mục kế tiếp cùng cấp hoặc cao hơn. Nội dung có thể nằm trên nhiều chunk hoặc nhiều trang; ranh giới văn bản vẫn được cắt chính xác khi hai mục nằm chung trang.
- Tiêu đề được đối chiếu chính xác sau chuẩn hóa dấu/cách viết và số thứ tự, có hỗ trợ hai tên song ngữ phân cách bằng dấu gạch ngang. Không chọn một mục khác chỉ vì tên bắt đầu bằng cùng cụm từ. Không tìm thấy tên mục thì tiếp tục truy hồi thông thường; nhiều mục/PDF cùng khớp thì hỏi lại.
- Lịch sử phải thuộc phạm vi tài liệu, buổi học và trang hiện tại. Câu trả lời trước chỉ giúp xác định chủ đề; nguồn được đọc lại và câu trả lời mới vẫn phải qua kiểm chứng độc lập. Các mục đã xác định được lưu trong metadata lượt hỏi để phục vụ câu tiếp theo.
- Trường hợp thực tế: hội thoại 65, PDF 25, chủ đề “THÌ QUÁ KHỨ HOÀN THÀNH TIẾP DIỄN”. Đoạn 161 chứa cấu trúc, đoạn 162 chứa cách dùng. Kiểm tra chỉ đọc đã lấy đủ mục 8, loại nội dung mục 9 trên cùng trang, và trả lời câu “cách dùng của nó” với trích dẫn đoạn 162, kiểm chứng đạt. Một lượt đo dùng hai yêu cầu Gemini, khoảng 2,33 giây; không sửa lịch sử hay dữ liệu tài liệu.
- Sau sửa: 38 kiểm thử backend đạt, gồm 12 ca hồi quy cho hỏi tiếp và ranh giới mục; lint và kiểm tra định dạng các file thay đổi đạt.

## Giới hạn cần phân biệt

Không truy hồi được bằng chứng không đồng nghĩa tài liệu không có nội dung. Thông báo mặc định đã bỏ khẳng định tuyệt đối “tài liệu không đề cập”.

Các bước trên cải thiện hiểu câu hỏi và tránh loại nhầm đoạn liên quan. Chúng không phục hồi được bảng bị trộn cột, phân số mất cấu trúc hoặc PDF scan không có chữ. Các trường hợp đó cần đọc ảnh/OCR và đối chiếu hình học với trang gốc. Luồng ảnh công thức và liên kết trang nguồn hiện có vẫn được giữ; chưa tuyên bố đọc đúng mọi bảng hoặc mọi PDF.

## Kiểm chứng

- Kiểm tra tự động: câu không dấu, viết tắt mơ hồ/rõ nghĩa, lỗi tên riêng, không đổi ADN thành ARN, không đổi số và công thức, tham chiếu có/không có một chủ thể, nhánh ngữ nghĩa phải qua kiểm chứng.
- Kiểm tra service: lưu nguyên câu gốc; truy hồi lại đúng một lần với cùng owner/course/documentIds; không gọi sinh đáp án khi cần hỏi rõ.
- Kiểm tra chỉ đọc trên tài liệu hiện có của môn 24: `định luật newtoon la j` được chuẩn hóa thành `định luật Newton là gì` từ từ vựng nguồn. Không gọi Gemini, không ghi DB hoặc tạo lại chỉ mục trong lượt kiểm tra này.
