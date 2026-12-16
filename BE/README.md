# Study Assistant Backend

BE/FE đã nối database phát triển `SmartAssistant`: **16 bảng, 124 cột, 21 khóa ngoại**. Không thêm bảng/cột ngoài ERD. MySQL Windows chuẩn hóa tên bảng thành chữ thường.

## Chạy dự án

Yêu cầu Node.js22.13+ hoặc24, MySQL8, Python và dependencies `rag-service/requirements.txt`. Máy hiện tại đã có `.venv` ở thư mục gốc và cấu hình riêng; không ghi đè `.env` bằng file mẫu.

Terminal thứ nhất, từ thư mục gốc:

```powershell
cd BE
npm ci
npm run verify:database
npm run dev
```

Launcher khởi động API4000, worker phục hồi và RAG8001. Đợi log launcher `ready`; lần đầu tải model có thể lâu. Chỉ chạy một tiến trình RAG.

Terminal thứ hai, từ thư mục gốc:

```powershell
cd FE
npm ci
npm run dev
```

Mở `http://localhost:5173`. Học sinh đăng ký `/register`; quản trị viên đăng nhập `/admin/login`. Tài khoản quản trị ban đầu lấy từ `ADMIN_EMAIL`/`ADMIN_PASSWORD` trong `BE/.env`, mật khẩu DB là bcrypt. Seed không đổi mật khẩu tài khoản có sẵn, không in credentials.

## Dịch Anh–Việt theo hội thoại

Chat nhận yêu cầu như “nghĩa của câu trên”, “dịch câu trên”, `Dịch "I do not like coffee." sang tiếng Việt`, hoặc dịch sang tiếng Anh. Câu được gõ trực tiếp có thể dịch khi chưa tải PDF. Sau bản dịch có thể yêu cầu giải thích từ vựng, ngữ pháp hoặc cho thêm ví dụ song ngữ. Có nhiều câu chưa rõ đối tượng thì hệ thống hỏi lại; trả lời “câu 2” để chọn câu được đánh số.

Luồng `translate` dùng câu gốc từ yêu cầu hoặc lượt trả lời thành công gần nhất trong cùng phạm vi hội thoại, không yêu cầu tìm bản dịch có sẵn trong PDF. Câu gốc phải khớp nguyên văn với ngữ cảnh; bản dịch được kiểm tra độ trung thành độc lập, tối đa một lần sửa theo kết quả kiểm tra. Không chọn lại chủ đề cũ sau một câu hỏi mới thất bại. Trích dẫn chỉ được giữ nếu câu gốc khớp với đoạn PDF hiện còn được chọn và còn khả dụng. Giao diện ghi “Bản dịch AI” và “Nguồn câu gốc”; kết quả không được gắn nhãn kiểm chứng kiến thức PDF.

Chức năng hiện xử lý cặp Anh–Việt với câu/đoạn trong yêu cầu hoặc hội thoại; yêu cầu dịch nội dung một trang chưa có văn bản trong ngữ cảnh sẽ đề nghị gửi đoạn cần dịch.

## Tạo ví dụ và trả lời khi PDF thiếu bằng chứng

Intent `example` dùng luồng sinh/kiểm tra riêng: giữ đúng số lượng yêu cầu (mặc định 3, tối đa 20 mỗi lượt), chủ đề và điều kiện; câu hỏi “thêm” tránh lặp các câu trước. Truy hồi tìm quy tắc, không yêu cầu PDF chứa sẵn đủ số câu ví dụ. Các ví dụ có thể do AI đặt mới, nhưng quy tắc phải có trích dẫn nguyên văn và được kiểm tra độc lập cùng ví dụ. Kiểm tra gồm đúng thì/ngữ pháp/ngôn ngữ, dấu hiệu nhận biết, số lượng và chế độ chỉ đề bài/có lời giải; tối đa một lần sửa. Metadata JSON hiện có lưu `responseTask: examples` và `examples: { count, generated, checked }`; giao diện ghi rõ nguồn chứng minh quy tắc.

Trong `auto`, yêu cầu thông thường thiếu bằng chứng được thử trả lời bằng kiến thức chung, kể cả khi chưa có PDF. Kết quả luôn ghi rõ “Kiến thức bổ sung ngoài tài liệu”, `knowledgeScope: general`, `fallbackReason`, không trích dẫn PDF và không gắn kiểm chứng PDF đạt. Câu hỏi theo tài liệu, giới hạn trang/chương/buổi học hoặc `answerMode: documents` giữ đúng phạm vi. Câu mơ hồ cần làm rõ; kiểm chứng không đạt, lỗi API/truy hồi và câu trả lời mới tổng hợp một phần không bị thay bằng kiến thức chung để che lỗi. Không bảo đảm mọi câu hỏi luôn có đáp án khi thiếu dữ kiện hoặc nhà cung cấp lỗi.

## Phạm vi chủ đề trong buổi học

Kế hoạch học đối chiếu tiêu đề với toàn bộ văn bản đã được cấp quyền, xác định nội dung đến tiêu đề kế tiếp và giữ các đoạn tiếp diễn qua trang. Phân bổ buổi học theo chủ đề hoàn chỉnh thay vì coi mỗi đoạn vector là một bài độc lập. `lesson.resources.textRanges` lưu khoảng ký tự tuyệt đối của từng đoạn nguồn: hỏi đáp và tạo quiz/flashcard chỉ nhận văn bản trong các khoảng này, kể cả khi trang hoặc đoạn vector chứa nhiều chủ đề. Khoảng trang phục vụ trình đọc PDF nên vẫn có thể hiển thị phần đầu chủ đề tiếp theo trên cùng trang. Kiểm tra xác nhận lịch từ chối bản nháp thiếu nguồn hoặc chứa văn bản ngoài các chủ đề đã nhận diện.

Bộ luyện tập lưu `sessionScopeHash` theo phạm vi nguồn. Khi phạm vi đổi, giao diện giữ bài cũ để xem lại và đánh dấu phạm vi cũ; chỉ mở lại tự động và tính điều kiện hoàn thành từ bộ có phạm vi hiện tại. Backend kiểm tra cùng mã phạm vi khi xác nhận hoàn thành buổi học.

`scripts/repair-session-topic-scope.js --session=<ID>` xem trước sửa phạm vi của một buổi đã lưu; thêm `--apply` để áp dụng. Script chỉ chạy DB phát triển local, chỉ sửa buổi chưa hoàn thành/hủy, khóa theo chủ sở hữu, sao lưu metadata vào `.cache/session-topic-scope`, không đổi thời gian học hoặc đồng bộ Google. Phạm vi chọn rõ theo trang/đơn vị kiến thức cần tạo lại kế hoạch trong phạm vi được chọn thay vì tự mở rộng.

## Cấu hình

- `DB_SCHEMA_VERSION=16`, `DB_NAME=SmartAssistant`; các biến MySQL theo `.env.example`.
- Cloudinary cần `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`. PDF/ảnh công thức là tài nguyên riêng tư.
- RAG dùng `intfloat/multilingual-e5-base`, revision cố định. `RAG_SERVICE_TOKEN` giống nhau BE/Python. Xem `rag-service/.env.example`.
- AI hiện dùng `LLM_PROVIDER=gemini`, `LLM_MODEL=gemini-2.5-flash`, `GEMINI_API_KEY`, `LLM_MODEL_CONTEXT_TOKENS=1048576`. REST Gemini, JSON Schema, đếm token và kiểm chứng nguồn; API key chỉ ở BE. Nguồn liên quan được gửi tới nhà cung cấp. Nhánh OpenAI vẫn có thể cấu hình riêng, không có fallback tự động. Xem [cấu hình Gemini](docs/GEMINI_API.md).
- Bộ29 câu có thể cần tăng `LLM_MAX_OUTPUT_TOKENS` tới8000–16000, `LLM_TIMEOUT_MS` tới120000 trong giới hạn model. Kết quả bị cắt/sai cấu trúc báo lỗi, không lưu bộ thiếu hoặc giả thành công.
- Google cần `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_TOKEN_ENCRYPTION_KEY` theo validation cấu hình và `GOOGLE_REDIRECT_URI=http://localhost:4000/api/v1/ket-noi/google/callback`. URI phải trùng tuyệt đối Google Cloud. Bật Calendar API, cấu hình consent/test users, kết nối qua giao diện; không tự điền refresh token trong env.

## Schema và storage

`database/schema.sql` chỉ bootstrap DB mới. `npm run db:create` từ chối DB đã tồn tại, không DROP/reset. Hợp đồng `database/schema-contract/model.json`; `npm run db:erd` xuất ERD DB thật ra `docs/ERD_CURRENT.md`.

Tên trường dữ liệu giữ đúng tên cột SQL trong repository, service, request/response API và frontend: `ma_nguoi_dung`, `ma_mon_hoc`, `ten_mon_hoc`, `ma_tai_lieu`, `trang_thai`… Không đổi cột DB thành `id`, `name`, `courseId` hay `documentId`. Tên hàm vẫn dùng tiếng Anh, ví dụ `create(actor, ma_mon_hoc, input)`. Các khóa kỹ thuật như `requestId`, phân trang, HTTP, Google Calendar và giao thức LLM tuân theo hợp đồng riêng của chúng.

DB lưu `trang_thai` bằng mã tiếng Việt không dấu viết hoa: `HOAT_DONG`, `SAN_SANG`, `DA_XOA`, `HOAN_THANH`… Vai trò, loại bài và các enum khác giữ giá trị tiếng Việt như `học sinh`, `trắc nghiệm`. REST DTO tiếp tục dùng mã `student`/`ready`/`quiz` qua bộ ánh xạ tại biên DB; đây là giá trị, không phải tên trường. Tên model thật, hash, ID Google, khóa chỉ mục, nội dung nguồn/người dùng giữ nguyên. JSON metadata và bản nháp trình duyệt cũ được chuẩn hóa khi đọc; request mới phải dùng tên trường hiện hành, không nhận các tên tiếng Anh cũ.

Database cũ cần chuyển trạng thái bằng `npm run db:migrate-status-codes -- --apply` trước khi chạy bản mã này. Chạy lệnh không có `--apply` để kiểm tra. Script chỉ nhận database phát triển local, sao lưu DDL và cặp khóa chính/trạng thái vào `.cache/status-code-migration`, giữ số bản ghi và khóa ngoại, rồi chuyển giá trị trong một transaction. Có thể chạy lại để hoàn tất nếu bước DDL bị gián đoạn. Schema mới đã có sẵn mã trạng thái này. Kiểm tra bằng `npm run verify:database -- --kiem-tra-du-lieu`.

Metadata xử lý ở TAI_LIEU.cau_hinh_xu_ly; đoạn/vị trí trang ở DOAN_TAI_LIEU; model/vị trí FAISS ở BIEU_DIEN_NOI_DUNG. Phạm vi/ngữ cảnh hỏi đáp có bảng riêng. Cấu hình bộ học ở cau_hinh_tao; phạm vi trang/request ID/revision Google của lịch ở dieu_kien_hoc.

Storage mới cô lập dưới storage/erd16, storage/erd16-security, storage/erd16-upload-spool; không tự nạp dữ liệu ERD cũ. Bảo toàn MySQL, private storage và Cloudinary khi sao lưu. Thu hồi phiên/audit ở private filesystem vì ERD không có bảng tương ứng: hỗ trợ một API instance hoặc filesystem riêng tư dùng chung. Nhắc nội bộ khi mở app; Google chỉ nhắc buổi đã đồng bộ. Không có email/outbox hay tự gửi toàn bộ lịch.

## Kiểm tra sau thay đổi

Tối ưu truy hồi không thay đổi schema database: cache FAISS đầy đủ/phạm vi trong RAM (tối đa 8 mục, ngân sách dữ liệu index khoảng 16 MiB), vẫn đọc và kiểm tra SHA-256 của file mỗi lần tìm, và vẫn xác nhận phạm vi từ MySQL. Kiểm tra nguồn trước khi lưu được gom thành một truy vấn thay vì hai truy vấn cho mỗi đoạn. Log `rag/retrieved` có `searchMs` (gọi Python) và `elapsedMs` (toàn bước truy hồi) để phân biệt thời gian truy hồi với sinh câu trả lời/tạo ảnh công thức. Khởi động lại backend để áp dụng cache Python.

Số đo local đã lưu trước đây: kiểm tra 20 đoạn từ 40 truy vấn/17,06 ms xuống 1 truy vấn/0,68 ms (trung vị 5 lần). Benchmark FAISS 31 vector, cùng vector câu hỏi, 100 lần: toàn phạm vi 0,791 → 0,693 ms; một phần phạm vi 0,781 → 0,701 ms. Đây là số đo từng bước, không phải tốc độ toàn bộ hỏi đáp, không gồm embedding/LLM/tạo ảnh. Các script benchmark tạm đã được dọn.

Hỏi đáp giữ phạm vi từ câu hỏi gốc trước khi chọn luồng trả lời. Câu hỏi về chương, bài hoặc mục được đối chiếu với tiêu đề của PDF hiện tại và cắt nguồn theo vị trí văn bản, kể cả khi nhiều chương chung một trang. Tóm tắt một chủ đề không dùng lại bản tóm tắt toàn tài liệu. Kết quả trích nguyên văn cũng phải qua kiểm chứng nội dung, đúng trọng tâm và đủ yêu cầu trước khi được chấp nhận; trùng câu chữ với nguồn chưa chứng minh đã trả lời đúng câu hỏi. Nếu mục được hỏi không rõ hoặc trùng giữa nhiều chương/PDF, hệ thống yêu cầu xác định phạm vi.

RAG giữ tối đa 128 vector câu hỏi gần nhất trong RAM của tiến trình, vẫn kiểm tra phạm vi và tính toàn vẹn index mỗi lần tìm. Khi toàn bộ vector nằm trong phạm vi DB cho phép, tìm trực tiếp trên index thay vì dựng lại bản sao. Không đổi model embedding hoặc dữ liệu chỉ mục; khởi động lại BE/RAG để áp dụng.

```powershell
npm run lint
npm run verify:database
```

Trong FE chạy `npm run lint` và `npm run build`. Kiểm tra database chỉ xác nhận schema, không thay thế kiểm tra các luồng PDF, hỏi đáp, học tập và Google thực tế. Tùy chọn `--kiem-tra-du-lieu` của verify:database vẫn là công cụ chẩn đoán DB, ghi trong transaction rồi rollback.

## Kiểm thử và định dạng mã nguồn hiện tại

Tóm tắt toàn tài liệu dùng `SUMMARY_CONTEXT_BUDGET_TOKENS` (mặc định 48000), tách với ngân sách hỏi đáp ngắn `LLM_CONTEXT_BUDGET_TOKENS`. Giới hạn thực tế vẫn bị chặn bởi cửa sổ ngữ cảnh của model; vượt giới hạn thì chia phần và kiểm chứng từng phần. Danh sách tên chương/bài không được coi là bản tóm tắt kiến thức. Khi phải trả bản đọc dự phòng, câu trả lời ghi rõ chưa hoàn tất tóm tắt; log `summary-fallback` và metadata của lượt hỏi lưu mã nguyên nhân an toàn để chẩn đoán.

Câu hỏi về cấu trúc một chương/bài/mục được xử lý riêng với câu hỏi giải thích nội dung: hệ thống đọc đầy đủ phạm vi đã xác định, liệt kê hoặc đếm các tiêu đề con cùng cấp đã đối chiếu nguyên văn, giữ trích dẫn trang gốc và không gọi AI cho thao tác liệt kê này. Khi chưa xác định được cấu trúc, luồng AI nhận đầy đủ phạm vi để tiếp tục; việc không đọc chắc chắn công thức không loại bỏ các tiêu đề đọc được. Quy tắc diễn đạt dùng chung cho hỏi đáp, kiến thức bổ sung và giải bài tập: trả lời trực tiếp, chia các ý song song thành danh sách, hạn chế đoạn dài. Lỗi kiểm chứng được ghi riêng trong metadata `answerFailure`, tránh diễn đạt thành kết luận tài liệu không có nội dung.

Toàn bộ file test và script kiểm thử độc lập đã được xóa theo yêu cầu. Trước đợt dọn ngày 16/12/2026, 42 kiểm tra BE và 6 kiểm tra FE đều đạt. Cache kết quả phiên bản cũ, file review tạm và hàm không còn được gọi cũng được dọn; dữ liệu tài liệu, chỉ mục, trạng thái đăng nhập và bản sao lưu khôi phục được giữ lại. Số liệu và đường dẫn test trong tài liệu lịch sử mô tả các phiên bản trước, không phải hướng dẫn chạy trên mã nguồn hiện tại.

Các script benchmark/evaluation cũ phụ thuộc fixture đã xóa và script kiểm tra tóm tắt dùng hợp đồng cũ đã được gỡ. Số liệu trong tài liệu lịch sử không phải kết quả chạy lại trên phiên bản hiện tại.

`npm run lint` và `npm run format:check` kiểm tra mã BE hiện tại; chạy `npm run lint` và `npm run build` trong FE để kiểm tra giao diện. `npm run format` áp dụng cùng chính sách định dạng cho `src/`, `scripts/` và cấu hình formatter; không định dạng SQL hoặc dữ liệu runtime. `npm run verify:database` vẫn dùng để kiểm tra tính toàn vẹn schema khi vận hành.

24/10/2026: lint BE/FE, build FE, HTTP/MySQL, PDF/Cloudinary/E5/FAISS, ảnh công thức, Edge desktop/mobile đạt. **OpenAI thật trả429 hết hạn mức; hỏi đáp/quiz AI thật chưa đạt smoke test. Google thật chưa kiểm thử OAuth/event.** Adapter kiểm soát không thay thế nhà cung cấp thật. Build có cảnh báo bundle chính >500KB.

26/10/2026: đã gỡ nhánh tương thích schema cũ; cấu hình chỉ chấp nhận schema version 16. Bộ kiểm thử schema version 16 đã được xóa theo yêu cầu tiếp theo. Không xóa dữ liệu DB/private storage trong đợt dọn mã nguồn.

Chi tiết: [kiểm tra và dọn mã nguồn](../docs/DATABASE_SCHEMA_REVIEW.md), [API](../docs/API_REFERENCE.md), [ERD database thực tế](../docs/ERD_CURRENT.md).
