# Đánh giá độ chính xác và độ tin cậy của câu trả lời

## 1. Cơ sở xác định câu trả lời đúng

Độ chính xác của câu trả lời được xác định thông qua việc đối chiếu với đáp án chuẩn và bằng chứng trong tài liệu. Hệ thống sử dụng phương pháp tăng cường sinh câu trả lời bằng truy hồi tài liệu (Retrieval-Augmented Generation — RAG): tìm các đoạn liên quan trong phạm vi tài liệu được phép sử dụng, sau đó cung cấp những đoạn này cho mô hình ngôn ngữ để xây dựng câu trả lời.

Một câu trả lời được đánh giá là đúng hoàn toàn khi đáp ứng các tiêu chí sau:

| Tiêu chí | Căn cứ đánh giá |
|---|---|
| Đúng nội dung | Phù hợp đáp án chuẩn được người có chuyên môn xác nhận; không có khẳng định sai quan trọng |
| Đúng yêu cầu | Trả lời đúng chủ thể, phạm vi và vấn đề người dùng hỏi |
| Đủ ý | Bao gồm các ý bắt buộc và những điều kiện ảnh hưởng đến kết luận |
| Có căn cứ phù hợp | Các khẳng định về tài liệu được đoạn nguồn tương ứng hỗ trợ |
| Đúng suy luận | Với bài tập, sử dụng đúng dữ kiện, công thức, điều kiện, phép tính và đơn vị |

Cần phân biệt **đúng theo tài liệu** và **đúng về mặt kiến thức**. Đúng theo tài liệu nghĩa là nội dung trả lời được nguồn hỗ trợ. Đúng về mặt kiến thức cần được đối chiếu với tài liệu chuẩn, đáp án chuyên môn hoặc người đánh giá có chuyên môn. Nếu tài liệu đầu vào sai hoặc lỗi thời, câu trả lời vẫn có thể bám sát tài liệu nhưng sai thực tế. Do đó, tài liệu tải lên không mặc nhiên được xem là đáp án chuẩn đã được thẩm định.

Đối với câu hỏi tổng hợp hoặc diễn giải, câu trả lời không cần giống nguyên văn đáp án chuẩn, nhưng phải giữ đúng ý nghĩa. Đối với bài toán, đáp số có thể không xuất hiện trong tài liệu; người đánh giá cần kiểm tra quá trình suy ra kết quả từ công thức và dữ kiện hợp lệ.

## 2. Cơ chế kiểm chứng trong hệ thống hiện tại

### 2.1. Kiểm tra nguồn và bằng chứng

Hệ thống giới hạn nguồn theo người dùng, môn học và phạm vi tài liệu đã chọn. Các đoạn được truy hồi bằng tìm kiếm ngữ nghĩa kết hợp tìm kiếm từ khóa để cung cấp ngữ cảnh cho mô hình.

Backend kiểm tra mã đoạn, mã tài liệu và sự tồn tại của đoạn trích trong nguồn hợp lệ. Trong luồng hỏi đáp tổng hợp thông thường, một lượt gọi mô hình bổ sung được dùng để đối chiếu câu trả lời với nguồn, lựa chọn đoạn bằng chứng và nhận diện nội dung còn thiếu. Backend tiếp tục kiểm tra các bằng chứng này có thực sự thuộc nguồn đã cung cấp hay không.

Hai loại kiểm tra có vai trò khác nhau:

- **Kiểm tra bằng quy tắc:** xác nhận nguồn hợp lệ và đoạn trích tồn tại trong nguồn.
- **Kiểm tra ý nghĩa:** đánh giá bằng chứng có thực sự hỗ trợ phát biểu, đúng đối tượng và đúng điều kiện hay không.

Một đoạn trích tồn tại trong PDF nhưng không chứng minh phát biểu thì chưa đủ để xác nhận câu trả lời đúng. Tương tự, việc mô hình tự nhận câu trả lời là đúng không thay thế được bằng chứng và đánh giá thực nghiệm.

### 2.2. Kiểm tra độ đầy đủ và xử lý thiếu căn cứ

Hệ thống có cơ chế xác định các phần câu hỏi có nguồn hỗ trợ và những phần còn thiếu. Một số nhánh có thể yêu cầu mô hình bổ sung nội dung, trả lời phần đã xác minh hoặc thông báo không đủ ngữ cảnh. Những cơ chế này hỗ trợ hạn chế việc đưa ra kết luận vượt quá bằng chứng.

Các nhánh hỏi đáp thông thường, tóm tắt, giải bài tập và ví dụ có cách xử lý riêng; không thể khẳng định mọi câu trả lời đều trải qua cùng một bước kiểm chứng. Đặc biệt, bằng chứng cho lý thuyết hoặc công thức không tự chứng minh toàn bộ ví dụ do AI tạo hoặc mọi phép tính trong lời giải.

### 2.3. Ý nghĩa trạng thái kiểm chứng

Backend có trạng thái kiểm chứng để phân biệt kết quả đã vượt qua cơ chế kiểm tra hiện có với kết quả chưa kiểm chứng hoặc không đủ căn cứ. Nhãn “đạt” không phải cam kết đúng tuyệt đối và không tương đương xác suất đúng 100%.

Hệ thống hỗ trợ ba chế độ: `documents`, `general` và `auto`. Chế độ `documents` giới hạn theo tài liệu; chế độ `general` sử dụng kiến thức chung và gắn trạng thái chưa kiểm chứng. Tại thời điểm khảo sát ngày 02/12/2026, giao diện chat sử dụng `auto`, trong đó một số trường hợp thiếu nguồn hoặc kiểm chứng không đạt có thể chuyển sang trả lời bằng kiến thức chung. Vì vậy, **có câu trả lời không đồng nghĩa câu trả lời đã được xác minh theo tài liệu**.

## 3. Công thức đánh giá độ chính xác và độ tin cậy

Các chỉ số dưới đây là phương pháp đánh giá thực nghiệm. Không mặc nhiên coi chúng là các điểm số đã được ứng dụng tính và hiển thị sẵn. Đơn vị chấm và cách tổng hợp cần được quy định trước khi đánh giá.

### 3.1. Độ chính xác câu trả lời — Answer Accuracy

$$
Accuracy = \frac{N_{correct}}{N_{answerable}}\times100\%
$$

Trong đó:

- $N_{correct}$: số câu trả lời đúng hoàn toàn theo đáp án chuẩn.
- $N_{answerable}$: tổng số câu hỏi có đủ căn cứ để trả lời trong bộ đánh giá.

Với cách tính này, câu có đủ nguồn nhưng hệ thống từ chối hoặc trả lời một phần không được tính là đúng hoàn toàn. Câu thiếu nguồn được đánh giá riêng ở Mục 3.5.

**Ví dụ minh họa:** trong 40 câu có đủ nguồn, hệ thống trả lời đúng hoàn toàn 32 câu:

$$
Accuracy = \frac{32}{40}\times100\%=80\%
$$

### 3.2. Mức độ bám nguồn — Faithfulness

$$
Faithfulness = \frac{C_{supported}}{C_{checkable}}\times100\%
$$

Trong đó, $C_{supported}$ là số khẳng định được nguồn hỗ trợ; $C_{checkable}$ là tổng số khẳng định cần kiểm chứng trong các câu trả lời theo tài liệu.

**Ví dụ minh họa:** câu trả lời có 10 khẳng định, tài liệu hỗ trợ được 8 khẳng định thì Faithfulness bằng 80%. Chỉ số này đo mức bám nguồn, không thay thế đánh giá đúng kiến thức.

Khi cộng trên toàn bộ tập, câu dài có nhiều khẳng định sẽ đóng góp trọng số lớn hơn. Nếu chọn tính trung bình tỷ lệ theo từng câu thì phải công bố rõ cách tính đó. Lời chào không được xem là khẳng định kiến thức; câu không có khẳng định cần kiểm chứng được ghi là không áp dụng.

### 3.3. Độ đầy đủ — Completeness

$$
Completeness = \frac{P_{correct}}{P_{required}}\times100\%
$$

Trong đó, $P_{correct}$ là số ý bắt buộc đã được trả lời đúng; $P_{required}$ là tổng số ý bắt buộc trong đáp án chuẩn. Các ý này phải được xác định trước khi xem đầu ra của hệ thống.

**Ví dụ minh họa:** câu hỏi yêu cầu 5 ý, câu trả lời trình bày đúng 4 ý thì Completeness bằng 80%. Một câu có các ý đã nêu đều đúng vẫn có thể chưa được xem là đúng hoàn toàn nếu bỏ sót điều kiện quan trọng.

### 3.4. Độ chính xác trích dẫn — Citation Precision

$$
CitationPrecision = \frac{L_{valid}}{L_{provided}}\times100\%
$$

Trong đó, $L_{valid}$ là số cặp phát biểu–trích dẫn mà nguồn thực sự hỗ trợ phát biểu; $L_{provided}$ là tổng số cặp phát biểu–trích dẫn được đánh giá.

Một cặp hợp lệ phải đúng tài liệu, đúng vị trí và hỗ trợ đúng nội dung. Nếu một nguồn được dùng cho nhiều phát biểu thì cần xem xét từng quan hệ hỗ trợ.

**Ví dụ minh họa:** 4 trong 5 cặp phát biểu–trích dẫn hợp lệ cho kết quả 80%. Nếu câu không có trích dẫn, không tự gán chỉ số này là 100%; phải ghi riêng việc thiếu bằng chứng khi cần trích dẫn.

### 3.5. Khả năng từ chối đúng khi thiếu căn cứ

$$
CorrectAbstentionRate = \frac{N_{correct\_abstentions}}{N_{unanswerable}}\times100\%
$$

Trong đó, $N_{unanswerable}$ là số câu không đủ căn cứ để trả lời theo tài liệu; $N_{correct\_abstentions}$ là số câu trong nhóm đó mà hệ thống nhận diện đúng giới hạn và không đưa ra đáp án như thể đã có nguồn xác minh.

**Ví dụ minh họa:** trong 10 câu không có đủ bằng chứng, hệ thống thông báo thiếu căn cứ phù hợp ở 8 câu thì tỷ lệ từ chối đúng bằng 80%.

Phải ghi rõ chế độ thử nghiệm. Khi dùng `auto`, việc chuyển sang kiến thức chung là hành vi được hệ thống cho phép, nhưng không được tính là trả lời đã xác minh theo tài liệu. Nên báo cáo riêng chuyển sang kiến thức chung, từ chối và khẳng định không có căn cứ.

### 3.6. Độ chính xác của nhóm được đánh dấu kiểm chứng đạt

$$
VerifiedAnswerAccuracy = \frac{N_{correct\_and\_verified}}{N_{verified}}\times100\%
$$

Trong đó, $N_{verified}$ là tổng số câu mang nhãn kiểm chứng “đạt”; $N_{correct\_and\_verified}$ là số câu trong nhóm đó được người đánh giá chấm đúng hoàn toàn theo đáp án chuẩn.

**Ví dụ minh họa:** có 30 câu được đánh dấu đạt nhưng chỉ 27 câu đúng hoàn toàn thì chỉ số bằng 90%. Ba câu còn lại là trường hợp cơ chế kiểm chứng chưa phát hiện được lỗi hoặc thiếu sót.

Để diễn giải kết quả cần công bố thêm số lượng và tỷ lệ câu được đánh dấu đạt:

$$
VerifiedRate = \frac{N_{verified}}{N_{evaluated}}\times100\%
$$

Tỷ lệ đúng cao trong một nhóm rất nhỏ chưa đủ thể hiện độ tin cậy của toàn hệ thống. Các công thức có mẫu số bằng 0 được ghi là không áp dụng. **Tất cả số liệu trong các ví dụ trên là minh họa, chưa phải kết quả thực nghiệm của dự án.**

## 4. Vì sao không dùng điểm tương đồng làm độ tin cậy?

Truy hồi ngữ nghĩa sử dụng độ tương đồng giữa vector câu hỏi $\mathbf q$ và vector đoạn tài liệu $\mathbf d$:

$$
cosine(\mathbf q,\mathbf d)=\frac{\mathbf q\cdot\mathbf d}{\|\mathbf q\|\|\mathbf d\|}
$$

Điểm này phản ánh sự gần nhau về ngữ nghĩa, không trực tiếp kiểm tra tính đúng của đáp án. Một đoạn có thể cùng chủ đề nhưng khác điều kiện hoặc không chứa thông tin cần thiết. Vì vậy, cosine bằng 0,8 không có nghĩa câu trả lời đúng 80%, và ngưỡng truy hồi 0,75 không đồng nghĩa độ chính xác 75%.

Hệ thống hiện chưa có một điểm xác suất đúng tổng hợp đã được hiệu chỉnh và kiểm định bằng dữ liệu thực tế. Không nên tự cộng hoặc lấy trung bình các chỉ số trên rồi gọi kết quả là xác suất đúng. Độ tin cậy cần được thể hiện bằng các chỉ số riêng, số lượng mẫu và điều kiện đánh giá.

## 5. Cách thực hiện đánh giá

### 5.1. Chuẩn bị căn cứ chấm

Xây dựng bộ câu hỏi có cả trường hợp đủ nguồn, thiếu nguồn, nhiều ý và bài toán vận dụng. Với mỗi câu, chuẩn bị trước đáp án, ý bắt buộc, bằng chứng tại tài liệu/trang tương ứng và nhãn đủ hoặc thiếu căn cứ. Nhờ giảng viên hoặc người có chuyên môn xác nhận. Không lấy câu trả lời của chính hệ thống làm chuẩn duy nhất.

Tài liệu chuẩn phải phù hợp phạm vi môn học và được kiểm tra chất lượng. Nếu có nguồn mâu thuẫn, quy định trước cách chấp nhận câu trả lời: trình bày khác biệt theo nguồn hoặc ưu tiên nguồn chuẩn đã xác định, thay vì âm thầm gộp các kết luận khác nhau.

### 5.2. Thu thập và đối chiếu câu trả lời

1. Chọn đúng phạm vi tài liệu và ghi lại chế độ trả lời, model, phiên bản hệ thống.
2. Gửi câu hỏi; dùng hội thoại mới cho câu độc lập, giữ lịch sử đã quy định cho câu tiếp nối.
3. Lưu câu trả lời, các nguồn và trạng thái kiểm chứng từ phản hồi hệ thống.
4. Đối chiếu từng ý với đáp án chuẩn; mở trang gốc để xác nhận ý nghĩa của bằng chứng.
5. Với bài toán, tính lại kết quả và kiểm tra điều kiện, dữ kiện, đơn vị; không chỉ kiểm tra công thức có trong nguồn.
6. Ghi nhãn đúng hoàn toàn, đúng một phần, sai hoặc từ chối; phân biệt từ chối đúng và từ chối sai.
7. Tổng hợp các số đếm để tính chỉ số ở Mục 3.

Câu chứa lỗi kiến thức quan trọng nên được chấm sai theo tiêu chí thống nhất, kể cả khi có một số ý đúng. Nếu có thể, sử dụng hai người chấm độc lập và đối chiếu các trường hợp bất đồng. Tách bộ dùng điều chỉnh hệ thống khỏi bộ đánh giá cuối cùng để hạn chế việc chỉ tối ưu cho những câu đã biết.

### 5.3. Bảng ghi nhận đề xuất

| ID | Đủ nguồn? | Đáp án chuẩn/ý bắt buộc | Câu trả lời thực tế | Kiểm chứng | Nhãn chấm | Ý đúng/tổng ý | Khẳng định có nguồn/tổng | Trích dẫn đúng/tổng | Ghi chú |
|---|---|---|---|---|---|---|---|---|---|
| Q001 | Điền khi đánh giá | Điền khi đánh giá | Điền khi đánh giá | Điền khi đánh giá | Điền khi đánh giá | — | — | — | — |

Khi báo cáo, cần nêu rõ số mẫu, số câu đủ/thiếu nguồn, tiêu chí chấm và cách tổng hợp tỷ lệ. Giá trị không áp dụng phải phân biệt với 0. Một tỷ lệ chỉ có ý nghĩa trong phạm vi bộ câu hỏi đã đánh giá; không suy rộng thành cam kết đúng với mọi câu hỏi.

## 6. Giới hạn và mức độ kết luận hiện tại

Việc gọi AI thêm một lượt để kiểm tra là một lớp kiểm soát bổ sung. Hai lượt vẫn có thể dùng cùng mô hình và mắc lỗi tương tự. Do đó, lượt kiểm chứng riêng không tương đương sự xác nhận của một chuyên gia độc lập. Kiểm tra bằng quy tắc xác nhận bằng chứng tồn tại, nhưng không tự giải quyết đầy đủ vấn đề hiểu nghĩa và suy luận.

Tại lần kiểm tra ngày 02/12/2026, ba file kiểm thử backend hiện có cho kết quả 16/16 kiểm thử đạt. Các kiểm thử AI sử dụng dữ liệu và phản hồi giả lập; kết quả này không được quy đổi thành độ chính xác câu trả lời trên mô hình thật. Báo cáo fixture cũ có 8 tình huống nhưng không đo chất lượng đáp án Gemini; script hiện thiếu dữ liệu để chạy lại. Vì vậy, chưa có đủ căn cứ công bố một tỷ lệ chính xác tổng thể cho hệ thống.

Trong báo cáo đồ án có thể mô tả rằng hệ thống **kiểm soát câu trả lời bằng nguồn tài liệu, kiểm tra bằng chứng và lượt đối chiếu nội dung**, còn **độ chính xác và độ tin cậy thực nghiệm được xác định bằng đáp án chuẩn và các chỉ số đánh giá đã nêu**. Chỉ điền tỷ lệ cụ thể sau khi thực sự thu thập và chấm dữ liệu.

## 7. Nguồn đối chiếu triển khai

Các tài liệu dưới đây phục vụ truy vết mô tả hệ thống, không thay thế nguồn học thuật nếu quy định đồ án yêu cầu trích dẫn lý thuyết:

- [Luồng hỏi đáp và kiểm chứng](../src/modules/conversations/aiService.js).
- [Sinh câu trả lời và chế độ kiến thức chung](../src/modules/conversations/provider.js).
- [Kiểm tra độ bao phủ](../src/modules/conversations/answerCoverage.js).
- [Truy hồi tài liệu](../src/rag/documentRetrieval.js).
- [Giao diện gửi câu hỏi](../../FE/src/features/chat/ChatPanel.jsx).
- [Kiểm thử bằng chứng và tái sử dụng câu trả lời](../tests/qa-answer-cache.test.js).
- [Báo cáo fixture đã lưu](RAG_GROUNDING_AFTER.json).
