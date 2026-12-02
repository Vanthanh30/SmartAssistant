# Đánh giá độ chính xác, độ tin cậy và hiệu suất của hệ thống trợ lý học tập AI

> Phạm vi: tổng hợp cơ chế hiện có trong mã nguồn, kết quả kiểm tra ngày 02/12/2026 và phương pháp thực nghiệm đề xuất. Các số liệu minh họa và quy mô thực nghiệm đề xuất không phải kết quả đo thực tế của hệ thống. Tài liệu không thay đổi mã nguồn hoặc cấu hình ứng dụng.

## 1. Mục tiêu và phạm vi đánh giá

Hệ thống trợ lý học tập sử dụng mô hình ngôn ngữ kết hợp truy hồi tài liệu (Retrieval-Augmented Generation — RAG) để trả lời câu hỏi, giải thích kiến thức và hỗ trợ tạo nội dung ôn tập. Việc đánh giá cần xác định hệ thống có hiểu đúng yêu cầu, tìm đúng bằng chứng, trả lời chính xác, cung cấp trích dẫn phù hợp và phản hồi trong thời gian chấp nhận được hay không.

Cần phân biệt ba khía cạnh:

- **Độ chính xác kiến thức:** câu trả lời phù hợp với đáp án chuẩn được người có chuyên môn xác nhận.
- **Mức độ bám nguồn:** các khẳng định trong câu trả lời được tài liệu đã chọn hỗ trợ.
- **Độ đúng của phần mềm:** các quy tắc xử lý, phân quyền, kiểm tra nguồn và bộ nhớ đệm hoạt động đúng trong tình huống được kiểm thử.

Một câu trả lời có thể bám sát tài liệu nhưng vẫn sai thực tế nếu tài liệu sai hoặc lỗi thời. Tương tự, kiểm thử phần mềm đạt không đồng nghĩa mô hình trả lời đúng mọi câu hỏi.

## 2. Cơ sở kiểm soát chất lượng câu trả lời trong hệ thống hiện tại

### 2.1. Luồng xử lý tổng quát

Luồng hỏi đáp theo tài liệu gồm các bước chính:

1. Tiếp nhận câu hỏi, phạm vi tài liệu và lịch sử hội thoại.
2. Phân loại ý định, xác định câu hỏi tiếp nối hoặc yêu cầu làm rõ.
3. Kiểm tra quyền truy cập, môn học, tài liệu và phạm vi bài học nếu có.
4. Truy hồi các đoạn liên quan bằng tìm kiếm ngữ nghĩa kết hợp tìm kiếm từ khóa.
5. Đánh giá những phần câu hỏi có bằng chứng và những phần còn thiếu.
6. Sinh câu trả lời từ ngữ cảnh đã chọn.
7. Kiểm tra cấu trúc, trích dẫn và bằng chứng; trong luồng tổng hợp thông thường, sử dụng thêm một lượt mô hình để đối chiếu nội dung với nguồn.
8. Trả kết quả, trạng thái kiểm chứng và các nguồn tương ứng; một số trường hợp có thể yêu cầu bổ sung hoặc trả lời một phần.

Không phải tất cả nhánh nghiệp vụ đều đi qua cùng một chuỗi kiểm tra. Hỏi đáp kiến thức chung, giải bài tập, tóm tắt và tạo bộ ôn tập có luồng xử lý riêng.

### 2.2. Truy hồi và giới hạn nguồn

Hệ thống kết hợp embedding/FAISS với tìm kiếm từ khóa BM25, sau đó kết hợp thứ hạng và áp dụng các quy tắc chọn nguồn. Phạm vi truy hồi được ràng buộc theo người dùng, môn học và tài liệu được phép sử dụng.

Các cơ chế này tăng khả năng tìm đúng bằng chứng và tránh sử dụng nguồn ngoài phạm vi. Tuy nhiên, một đoạn có mức tương đồng cao vẫn có thể chỉ cùng chủ đề, không chứa đủ thông tin để trả lời.

### 2.3. Kiểm tra bằng chứng và nội dung

Backend kiểm tra mã đoạn, mã tài liệu và đoạn trích có thuộc nguồn hợp lệ hay không. Trong luồng kiểm chứng tổng hợp, mô hình đánh giá các khẳng định trong câu trả lời, lựa chọn đoạn bằng chứng và nhận diện ý còn thiếu. Backend tiếp tục đối chiếu bằng chứng với nội dung nguồn.

Việc tồn tại một trích dẫn chưa chứng minh nội dung trả lời đúng. Trích dẫn phải hỗ trợ đúng phát biểu đang được đưa ra. Vì vậy, đánh giá thực nghiệm phải kiểm tra cả tính tồn tại và ý nghĩa của bằng chứng.

Hệ thống còn có cơ chế đối chiếu snapshot nguồn, nội dung, vị trí trang và hash khi áp dụng để phát hiện nguồn đã thay đổi. Bộ nhớ đệm câu trả lời xét cả nguồn và lịch sử thay vì chỉ dựa vào câu hỏi.

### 2.4. Chế độ trả lời và ý nghĩa trạng thái

| Chế độ | Hành vi chính | Cách diễn giải khi đánh giá |
|---|---|---|
| `documents` | Trả lời theo tài liệu; thông báo giới hạn khi thiếu căn cứ | Đánh giá khả năng trả lời có nguồn và xử lý thiếu nguồn |
| `general` | Sử dụng kiến thức chung của mô hình, gắn trạng thái chưa kiểm chứng | Đánh giá bằng đáp án chuẩn bên ngoài; không coi là đã xác minh bằng tài liệu |
| `auto` | Ưu tiên tài liệu; một số nhánh có thể chuyển sang kiến thức chung khi thiếu nguồn hoặc kiểm chứng không đạt | Phải ghi rõ câu trả lời thuộc nhánh có nguồn hay kiến thức chung |

Tại thời điểm kiểm tra, giao diện chat đặt chế độ `auto`. Vì vậy, trạng thái đã trả lời không đồng nghĩa đã được kiểm chứng theo tài liệu. Backend có trường `verification`, nhưng chưa thấy giao diện chat hiển thị trực tiếp trường này trong các thành phần đã khảo sát.

Nhãn kiểm chứng “đạt” thể hiện kết quả của cơ chế kiểm tra hiện có; đây không phải xác suất đúng được hiệu chỉnh bằng thực nghiệm. Một kết quả cũng có thể có bằng chứng cho phần đã trả lời nhưng vẫn thiếu những phần khác của yêu cầu.

### 2.5. Quiz, flashcard và ví dụ vận dụng

Luồng tạo quiz/flashcard kiểm tra bằng chứng, cấu trúc câu hỏi, đáp án, lựa chọn trùng và sử dụng mô hình để đánh giá nội dung. Tuy nhiên, cần đối chiếu câu hỏi và đáp án do AI tạo với tiêu chí chuyên môn khi đánh giá thực nghiệm. Điểm quiz của người học không phải chỉ số độ chính xác của AI.

Với ví dụ hoặc bài toán vận dụng, dữ kiện giả định có thể do đề bài hoặc AI cung cấp. Kết quả tính không bắt buộc xuất hiện nguyên văn trong tài liệu, nhưng công thức, điều kiện áp dụng và phép suy luận cần được kiểm tra. Bằng chứng cho công thức không tự chứng minh mọi bước tính đều đúng.

## 3. Các chỉ số và công thức đánh giá

### 3.1. Độ chính xác câu trả lời — Answer Accuracy

$$
Accuracy = \frac{N_{correct}}{N_{evaluated}} \times 100\%
$$

Trong đó, $N_{correct}$ là số câu trả lời đúng hoàn toàn theo đáp án chuẩn; $N_{evaluated}$ là tổng số câu thuộc tập đang đánh giá.

Cần xác định rõ mẫu số. Nếu đánh giá câu có đủ nguồn, việc từ chối trả lời không được tính là đáp án đúng. Với câu không có đủ nguồn, nên chấm riêng quyết định từ chối thay vì gộp tùy ý vào độ chính xác nội dung. Báo cáo đồng thời số câu đúng hoàn toàn, đúng một phần, sai và từ chối.

Ví dụ minh họa: 32 câu đúng trong 40 câu có đủ nguồn cho Accuracy bằng 80%.

### 3.2. Mức độ bám nguồn — Faithfulness

$$
Faithfulness = \frac{N_{supported\_claims}}{N_{checkable\_claims}} \times 100\%
$$

Tách câu trả lời thành các khẳng định có thể kiểm chứng. Tử số là số khẳng định được nguồn hỗ trợ; mẫu số là tổng số khẳng định cần kiểm chứng. Quy tắc tách khẳng định phải được thống nhất trước khi chấm.

Ví dụ minh họa: nguồn hỗ trợ 8 trong 10 khẳng định thì Faithfulness bằng 80%. Lời chào hoặc câu không mang nội dung kiến thức không cần đưa vào mẫu số. Các câu không có khẳng định cần kiểm chứng được đánh dấu không áp dụng, không tự gán 100%.

### 3.3. Độ đầy đủ — Completeness

$$
Completeness = \frac{N_{correct\_required\_points}}{N_{required\_points}} \times 100\%
$$

Các ý bắt buộc phải được xác định trong đáp án chuẩn trước khi chấm. Ví dụ minh họa: câu hỏi yêu cầu 5 ý, hệ thống trả lời đúng 4 ý thì độ đầy đủ bằng 80%.

### 3.4. Độ chính xác trích dẫn — Citation Precision

$$
CitationPrecision = \frac{N_{supporting\_citations}}{N_{provided\_citations}} \times 100\%
$$

Đơn vị chấm nên là cặp phát biểu–trích dẫn. Trích dẫn được tính đúng khi chỉ đúng nguồn, vị trí và hỗ trợ đúng phát biểu. Nếu một nguồn được dùng cho nhiều phát biểu, cần kiểm tra từng quan hệ hỗ trợ.

Ví dụ minh họa: 4 trong 5 cặp phát biểu–trích dẫn hợp lệ cho kết quả 80%. Câu không có trích dẫn được đánh dấu không áp dụng cho chỉ số này; vẫn phải ghi nhận việc thiếu bằng chứng nếu câu đó cần trích dẫn.

### 3.5. Khả năng truy hồi — Recall@K

$$
Recall@K_i = \frac{|R_i \cap T_{i,K}|}{|R_i|}
$$

Trong đó, $R_i$ là tập đoạn liên quan theo dữ liệu chuẩn của câu hỏi $i$; $T_{i,K}$ là tập tối đa K đoạn được truy hồi đầu tiên. Chỉ số toàn bộ tập có thể tính bằng trung bình Recall@K của những câu có ít nhất một đoạn liên quan.

Ví dụ minh họa: có 4 đoạn liên quan theo chuẩn, hệ thống tìm được 3 đoạn trong top 5 thì Recall@5 bằng 0,75. Câu không có nguồn liên quan được đánh giá ở nhóm thiếu nguồn, tránh chia cho 0.

Khi xây dựng dữ liệu chuẩn cần quy định rõ đơn vị đoạn và cách chấp nhận các bằng chứng tương đương; không bắt buộc tìm mọi đoạn trùng lặp nếu một đoạn đã đủ chứng minh đáp án.

### 3.6. Thứ hạng nguồn liên quan — MRR

$$
RR_i = \begin{cases}
1/rank_i, & \text{nếu tìm thấy nguồn liên quan} \\
0, & \text{nếu không tìm thấy trong phạm vi đánh giá}
\end{cases}
$$

$$
MRR = \frac{1}{N}\sum_{i=1}^{N}RR_i
$$

$rank_i$ là vị trí của đoạn liên quan đầu tiên. Báo cáo phải nêu giới hạn danh sách được xét và tập câu hỏi dùng tính MRR. Ví dụ minh họa: ba câu có nguồn đúng ở vị trí 1, 2 và không tìm thấy thì MRR bằng $(1+0,5+0)/3=0,5$.

Recall@K và MRR phải tính trên danh sách truy hồi trước bước sinh câu trả lời, không dùng danh sách trích dẫn cuối cùng thay thế.

### 3.7. Đánh giá quyết định có đủ nguồn

Gọi TP là số trường hợp đủ nguồn và được chấp nhận; TN là số trường hợp thiếu nguồn và bị từ chối; FP là số trường hợp thiếu nguồn nhưng bị chấp nhận; FN là số trường hợp đủ nguồn nhưng bị từ chối.

$$
GateAccuracy = \frac{TP+TN}{TP+TN+FP+FN}\times100\%
$$

$$
FalseAcceptanceRate = \frac{FP}{FP+TN}\times100\%
$$

$$
CorrectAbstentionRate = \frac{TN}{TN+FP}\times100\%
$$

Các công thức chỉ áp dụng khi mẫu số khác 0. FalseAcceptanceRate thể hiện mức chấp nhận sai khi không đủ căn cứ; CorrectAbstentionRate thể hiện khả năng từ chối đúng trên cùng nhóm thiếu nguồn.

Để đánh giá nhãn kiểm chứng của hệ thống, đo thêm:

$$
VerifiedAnswerAccuracy = \frac{N_{correct\_and\_verified}}{N_{verified}}\times100\%
$$

Chỉ số này cho biết trong những câu được đánh dấu “đạt”, có bao nhiêu câu thực sự đúng theo tiêu chí chấm của con người. Cần công bố thêm số lượng và tỷ lệ câu được đánh dấu đạt để tránh đánh giá tốt chỉ do hệ thống chấp nhận quá ít câu.

### 3.8. Điểm tương đồng cosine và giới hạn diễn giải

$$
cosine(\mathbf{q},\mathbf{d}) = \frac{\mathbf{q}\cdot\mathbf{d}}{\|\mathbf{q}\|\|\mathbf{d}\|}
$$

$\mathbf{q}$ và $\mathbf{d}$ lần lượt là vector câu hỏi và đoạn tài liệu. Pipeline chuẩn hóa vector nên tích vô hướng tương đương cosine.

Điểm 0,8 không có nghĩa đáp án đúng 80%. Cấu hình mặc định trong mã nguồn là `RAG_TOP_K=5` và `RAG_SCORE_THRESHOLD=0.75`; cần ghi lại giá trị hiệu lực khi chạy thực nghiệm. Nguồn loại `hybrid` và `context` có nhánh lọc riêng, không bắt buộc vượt ngưỡng cosine này. Vì vậy, không thể suy ra độ tin cậy toàn hệ thống từ ngưỡng truy hồi.

### 3.9. Thời gian phản hồi, thông lượng và tỷ lệ lỗi

$$
T_i = t_{finish,i}-t_{start,i}
$$

$$
T_{avg} = \frac{1}{N}\sum_{i=1}^{N}T_i
$$

Sắp xếp thời gian tăng dần thành $T_{(1)},...,T_{(N)}$. Theo phương pháp hạng gần nhất:

$$
P_p = T_{(\lceil pN\rceil)}
$$

P50 dùng $p=0,50$; P95 dùng $p=0,95$. Phải dùng cùng phương pháp phân vị khi so sánh các lần đo.

$$
Throughput = \frac{N_{completed}}{T_{measurement\_seconds}}
$$

$$
ErrorRate = \frac{N_{technical\_failures}}{N_{requests}}\times100\%
$$

Tách lỗi kỹ thuật như timeout hoặc lỗi dịch vụ khỏi kết quả nghiệp vụ hợp lệ như “không đủ ngữ cảnh”. Thông lượng có đơn vị yêu cầu/giây; cần ghi rõ tổng lượt hoàn thành và lượt thành công. Tách số đo toàn lượt khỏi thời gian truy hồi, sinh đáp án hoặc kiểm chứng riêng lẻ.

### 3.10. Chi phí xử lý

Nếu có số liệu token và đơn giá tại thời điểm thử nghiệm:

$$
Cost = \frac{Tokens_{input}}{U}Price_{input} + \frac{Tokens_{output}}{U}Price_{output}
$$

$U$ là đơn vị token của bảng giá, ví dụ một triệu token. Tổng chi phí một lượt cần cộng các lần gọi thực tế, gồm hiểu câu hỏi, sinh đáp án, kiểm chứng và sửa đáp án nếu có. Áp dụng riêng các khoản cache, thinking hoặc dịch vụ bổ sung theo cách tính phí thực tế; không suy chi phí chỉ từ số lần gọi. Tài liệu này chưa đo token hoặc tính chi phí thực tế.

## 4. Thiết kế và thực hiện thực nghiệm

### 4.1. Chuẩn bị bộ câu hỏi

Quy mô khởi đầu đề xuất là 50 câu từ 5–10 tài liệu. Đây là bộ thử nghiệm ban đầu, chưa đủ đại diện cho mọi môn học hoặc dạng PDF.

| Nhóm | Số câu đề xuất | Nội dung kiểm tra |
|---|---:|---|
| Tra cứu trực tiếp | 15 | Định nghĩa, thông tin, công thức có trong nguồn |
| Giải thích và tổng hợp | 10 | Nhiều ý, so sánh, điều kiện và khác biệt giữa nguồn |
| Vận dụng | 10 | Áp dụng công thức, phép tính, đơn vị và dữ kiện thiếu |
| Không đủ nguồn | 10 | Ngoài tài liệu hoặc thiếu điều kiện để kết luận |
| Hội thoại | 5 | Câu hỏi tiếp nối, thay đổi chủ đề và yêu cầu mơ hồ |

Nên bổ sung trường hợp bảng, công thức lỗi ký hiệu, tài liệu mâu thuẫn, nguồn thay đổi và nội dung cố đưa chỉ dẫn vào tài liệu nếu các trường hợp đó thuộc phạm vi đề tài. Kết quả kiểm thử phân quyền và an toàn nguồn cần báo cáo riêng với chất lượng kiến thức.

### 4.2. Xây dựng đáp án chuẩn

Mỗi câu hỏi cần có mã định danh, phạm vi tài liệu, đáp án chuẩn, các ý bắt buộc, đoạn/trang bằng chứng và nhãn đủ hoặc thiếu nguồn. Với bài toán, ghi thêm công thức, điều kiện áp dụng, kết quả, đơn vị và sai số cho phép.

Ví dụ câu hỏi chuẩn: tính nhiệt lượng với $m=2\,kg$, $c=4200\,J/(kg\cdot K)$ và $\Delta T=10\,K$. Đáp án là $Q=mc\Delta T=84.000\,J$. Nguồn phải chứng minh công thức và điều kiện; các giá trị số là dữ kiện đề bài, không bắt buộc có trong PDF.

Đáp án chuẩn cần được người có chuyên môn xác nhận. Không dùng đầu ra của chính hệ thống làm chuẩn duy nhất. Nếu dùng AI hỗ trợ soạn dữ liệu, vẫn phải kiểm tra lại bằng con người.

Tách bộ dùng điều chỉnh hệ thống và bộ đánh giá cuối cùng. Không liên tục sửa hệ thống theo toàn bộ câu hỏi rồi sử dụng chính tập đó để tuyên bố khả năng tổng quát.

### 4.3. Ghi nhận điều kiện thử nghiệm

Ghi lại ngày đo, phiên bản mã nguồn, model thực tế, cấu hình truy hồi, chế độ trả lời, tài liệu và phiên bản tài liệu, cấu hình máy, số người dùng đồng thời, trạng thái cache và các giới hạn dịch vụ liên quan. Không đưa API key, mật khẩu hoặc nội dung bí mật từ `.env` vào báo cáo.

Đánh giá riêng chế độ `documents` và `auto`. Khi dùng `auto`, câu trả lời kiến thức chung đúng không được tính như đã có bằng chứng trong tài liệu. Nếu giao diện không cho chọn chế độ tài liệu, có thể gọi API hiện có bằng công cụ kiểm thử API để đặt `answerMode=documents`.

### 4.4. Thực hiện một lượt đánh giá

1. Chọn tài liệu theo phạm vi chuẩn của câu hỏi.
2. Mở hội thoại mới cho câu độc lập; giữ lịch sử đã quy định với câu tiếp nối.
3. Gửi nguyên văn câu hỏi và ghi nhận thời điểm bắt đầu.
4. Lưu câu trả lời, trạng thái nghiệp vụ, trường kiểm chứng và trích dẫn từ phản hồi API nếu giao diện không hiển thị đủ.
5. Mở nguồn để đối chiếu nội dung, vị trí và ý nghĩa bằng chứng.
6. Chấm theo đáp án chuẩn và ghi loại lỗi.
7. Ghi thời gian, lỗi kỹ thuật và dữ liệu token nếu có.

Để đo Recall@K/MRR, cần ghi danh sách đoạn được truy hồi trước bước sinh đáp án. Nếu dữ liệu chẩn đoán hiện tại không cung cấp danh sách đó, chưa thể tính chính xác các chỉ số này chỉ bằng giao diện. Không công bố một chỉ số khi chưa thu được dữ liệu cần thiết.

### 4.5. Quy tắc chấm

| Nhãn | Tiêu chí |
|---|---|
| Đúng hoàn toàn | Đủ ý bắt buộc, không sai kiến thức quan trọng, giữ đúng điều kiện và đơn vị |
| Đúng một phần | Có nội dung đúng nhưng thiếu ý cần thiết; ghi riêng mọi lỗi quan trọng |
| Sai | Sai kết luận, công thức, dữ kiện, điều kiện hoặc khẳng định quan trọng |
| Từ chối | Không đưa đáp án; tiếp tục xác định từ chối đúng hay từ chối sai |

Nếu câu vừa có ý đúng vừa có lỗi kiến thức quan trọng, cần ưu tiên quy tắc nhãn “sai” đã thống nhất thay vì coi là chỉ thiếu ý. Có thể dùng hai người chấm độc lập, sau đó đối chiếu các trường hợp bất đồng. Giữ bằng chứng và ghi chú để có thể kiểm tra lại quyết định chấm.

Với Faithfulness và Completeness, công bố cách tổng hợp: trung bình tỷ lệ theo câu hoặc cộng tử số/mẫu số trên toàn tập. Hai cách có trọng số khác nhau nên không được dùng thay thế mà không giải thích.

### 4.6. Mẫu bảng thu thập dữ liệu

| ID | Câu hỏi | Tài liệu/phạm vi | Chế độ | Đáp án chuẩn/ý bắt buộc | Đáp án thực tế | Kiểm chứng | Nhãn chấm | Ý đúng/tổng ý | Khẳng định có nguồn/tổng | Trích dẫn đúng/tổng | Thời gian (ms) | Loại lỗi |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Q001 | Điền khi thực nghiệm | Điền khi thực nghiệm | documents/auto | Điền khi thực nghiệm | Điền khi thực nghiệm | Điền khi thực nghiệm | Điền khi thực nghiệm | — | — | — | — | — |

Khi chuyển sang Excel có thể tách mỗi tỷ số thành hai cột số để dễ tổng hợp. Bổ sung danh sách ID đoạn truy hồi, token và số lần gọi mô hình nếu thu thập được. Giá trị không áp dụng phải phân biệt với số 0.

### 4.7. Đo tốc độ, cache và độ ổn định

Có thể dùng Network trong Developer Tools để đo thời gian request hỏi đáp. Thời gian từ lúc bấm gửi đến khi nội dung hiển thị hoàn tất là số đo trải nghiệm người dùng; hai cách đo có ranh giới khác nhau và phải được ghi rõ.

Tách lượt chưa có cache câu trả lời và lượt lặp có cache. Một câu hỏi mới không chứng minh toàn bộ hệ thống đang ở trạng thái khởi động lạnh vì model, index hoặc embedding vẫn có thể đã được nạp. Muốn đánh giá cold start cần một quy trình khởi động riêng được ghi nhận.

Chọn một nhóm câu đại diện và chạy lặp ít nhất ba lần theo cùng điều kiện để khảo sát tính nhất quán. Lượt có cache đo hành vi tái sử dụng; muốn khảo sát biến thiên sinh nội dung cần các lần sinh độc lập không dùng lại cache câu trả lời. Các lần lặp không được coi là những câu hỏi độc lập khi báo cáo độ bao phủ dữ liệu.

Đo tải đồng thời cần môi trường và công cụ tạo tải phù hợp. Tăng tải theo từng mức và ghi P50, P95, thông lượng, lỗi, CPU/RAM và giới hạn API nếu có. Kết quả bấm thử thủ công không đủ để kết luận năng lực chịu tải.

### 4.8. Phân tích lỗi và đánh giá lại

| Hiện tượng | Nhóm nguyên nhân cần khảo sát |
|---|---|
| Mất ký hiệu, sai thứ tự bảng hoặc nội dung PDF | Trích xuất và biểu diễn tài liệu |
| Có bằng chứng nhưng không tìm được | Truy hồi và phạm vi nguồn |
| Tìm đúng nguồn nhưng trả lời sai | Sinh đáp án và suy luận |
| Câu sai vẫn mang nhãn đạt | Kiểm chứng nội dung |
| Câu thiếu nguồn bị trình bày như đã xác minh | Chuyển chế độ và hiển thị |
| Chậm hoặc lỗi khi nhiều lượt | Hiệu suất, giới hạn dịch vụ và tài nguyên |

Sau khi điều chỉnh, chạy lại bộ đo trong điều kiện tương đương. Báo cáo cả cải thiện và suy giảm, kèm kết quả trên tập đánh giá riêng chưa dùng để điều chỉnh.

## 5. Bằng chứng hiện có và giới hạn kết luận

### 5.1. Kiểm thử được chạy ngày 02/12/2026

Đã chạy ba file kiểm thử backend hiện có: `qa-answer-cache.test.js`, `formula-presentation.test.js` và `calendar-study-scope.test.js`. Kết quả là **16/16 kiểm thử đạt**.

Các tình huống bao gồm không tái sử dụng đáp án khi nguồn/lịch sử/phạm vi thay đổi; không chấp nhận bằng chứng ngoài nguồn; xử lý trích dẫn dư sau kiểm chứng; phạm vi học và trình bày công thức. Các kiểm thử AI sử dụng dữ liệu và phản hồi giả lập, không đánh giá chất lượng Gemini thật hoặc toàn bộ luồng người dùng trên môi trường vận hành.

### 5.2. Báo cáo đánh giá đã lưu trong repository

| Chỉ số | Baseline đã lưu | After đã lưu | Phạm vi |
|---|---:|---:|---|
| Recall@5 | 1,0 | 1,0 | Tìm kiếm từ khóa trên fixture có nguồn liên quan |
| MRR | 1,0 | 1,0 | Thứ hạng nguồn liên quan trên fixture |
| Gate accuracy | 0,625 | 1,0 | Quyết định hỗ trợ trên 8 tình huống |

Hai báo cáo ghi `fixtureOnly=true`, `denseFaissMeasured=false` và `geminiCalls=0`. Các số liệu này không phải độ chính xác đáp án của mô hình và không chứng minh độ chính xác 100% của hệ thống.

Trong lần kiểm tra ngày 02/12/2026, script `evaluate-grounding.js` không chạy lại được do thiếu `BE/tests/rag/evaluation.fixture.js`. Vì vậy, bảng trên là kết quả đã lưu từ trước, chưa được tái xác nhận trên trạng thái hiện tại.

### 5.3. Hiệu suất và phép đo còn thiếu

Mã nguồn có ghi log thời gian theo từng bước. README lưu một số benchmark truy vấn và FAISS, nhưng chúng đo từng thành phần trong điều kiện cụ thể, không đại diện cho thời gian hỏi đáp toàn tuyến. Không sử dụng thời gian chạy test với mock làm thời gian phản hồi mô hình thật.

Chưa có trong lần kiểm tra này một bộ thực nghiệm đầy đủ trên mô hình thật để kết luận Accuracy, Faithfulness, Completeness, độ chính xác trích dẫn, P95 toàn lượt, tải đồng thời hoặc chi phí trung bình. Muốn công bố các giá trị đó cần thực hiện quy trình ở Mục 4.

## 6. Mẫu trình bày kết quả sau thực nghiệm

> Đây là mẫu điền, chưa phải kết quả thực nghiệm.

“Hệ thống được đánh giá trên **[N] câu hỏi** thuộc **[M] tài liệu**, với đáp án và bằng chứng chuẩn được **[người/nhóm chuyên môn]** xác nhận. Phép đo được thực hiện ở chế độ **[documents/auto]**, sử dụng **[model, phiên bản hệ thống]**. Độ chính xác câu trả lời đạt **[x]%**, mức độ bám nguồn **[y]%**, độ đầy đủ **[z]%** và độ chính xác trích dẫn **[c]%**. Trên **[n] câu thiếu nguồn**, tỷ lệ từ chối đúng đạt **[a]%**. Thời gian phản hồi P50/P95 lần lượt là **[t50]/[t95] giây** tại **[mức tải, trạng thái cache]**. Kết quả áp dụng cho bộ dữ liệu và điều kiện đã công bố; chưa suy rộng cho mọi dạng tài liệu và môn học.”

Không điền số liệu minh họa ở các mục trước vào mẫu này như thể đã đo thực tế.

## 7. Câu hỏi và trả lời phục vụ bảo vệ đồ án

**Câu 1. Dựa vào đâu để cho rằng câu trả lời có căn cứ?**

Hệ thống truy hồi nguồn trong phạm vi hợp lệ, kiểm tra trích dẫn và đối chiếu nội dung với bằng chứng ở các nhánh có kiểm chứng. Cần thêm chấm thực nghiệm bằng đáp án chuẩn để xác định cơ chế đó hiệu quả đến đâu.

**Câu 2. Vì sao đã dùng RAG mà vẫn có thể sai?**

Lỗi có thể xuất hiện khi đọc PDF, tìm nguồn, hiểu điều kiện hoặc suy luận. Tài liệu nguồn cũng có thể sai hoặc lỗi thời. RAG hỗ trợ cung cấp và truy vết bằng chứng, không bảo đảm đúng tuyệt đối.

**Câu 3. Điểm cosine 0,8 có nghĩa đúng 80% không?**

Không. Đây là mức tương đồng giữa hai vector. Muốn có xác suất đúng cần một quy trình hiệu chỉnh và đánh giá riêng trên dữ liệu có nhãn; hệ thống hiện chưa có cơ chế đó được xác nhận.

**Câu 4. AI kiểm tra lại AI có đủ tin cậy không?**

Đó là một lớp kiểm soát bổ sung. Hai lượt mô hình có thể mắc lỗi tương tự; vì vậy cần kết hợp kiểm tra bằng quy tắc, đối chiếu nguồn và chấm bởi con người. “Lượt kiểm chứng riêng” không đồng nghĩa một chuyên gia độc lập đã xác nhận.

**Câu 5. Nếu tài liệu không có đáp án thì sao?**

Chế độ tài liệu thông báo giới hạn hoặc trả phần có căn cứ. Chế độ tự động có thể chuyển sang kiến thức chung và gắn trạng thái chưa kiểm chứng. Thực nghiệm phải phân biệt hai hành vi.

**Câu 6. Làm sao kiểm tra nhãn đạt có đáng tin?**

Lấy các câu mang nhãn đạt, chấm bằng đáp án chuẩn và tính VerifiedAnswerAccuracy. Những câu sai nhưng được đánh dấu đạt là dữ liệu quan trọng để cải thiện bước kiểm chứng.

**Câu 7. Kiểm thử đạt 16/16 có chứng minh chính xác 100% không?**

Không. Kết quả đó xác nhận các tình huống phần mềm được kiểm tra hoạt động đúng với fixture. Chất lượng kiến thức cần bộ câu hỏi, nguồn và mô hình thật.

**Câu 8. Tại sao không lấy điểm quiz của sinh viên để đánh giá AI?**

Điểm quiz phản ánh mức khớp giữa câu trả lời của người học và đáp án đang lưu. Nếu đáp án AI tạo bị sai, điểm vẫn có thể được tính đúng về mặt phần mềm nhưng không đúng về kiến thức. Cần xác minh chất lượng câu hỏi và đáp án riêng.

**Câu 9. Đo hiệu suất như thế nào cho đúng?**

Xác định ranh giới thời gian, đo nhiều yêu cầu, báo cáo P50/P95, thông lượng và lỗi theo từng mức tải. Tách cache, lần sinh mới và khởi động lạnh; không dùng thời gian FAISS riêng để đại diện cả lượt hỏi đáp.

**Câu 10. Hiện có thể tuyên bố độ chính xác bao nhiêu phần trăm?**

Chưa đủ dữ liệu để tuyên bố độ chính xác tổng thể. Có thể báo cáo chính xác phạm vi 16 kiểm thử đạt và kết quả fixture đã lưu, đồng thời công bố các phép đo mô hình thật còn thiếu.

## 8. Nguồn đối chiếu trong dự án

Các liên kết dưới đây là nguồn nội bộ để truy vết nhận định về triển khai; không thay thế tài liệu học thuật nếu quy định đồ án yêu cầu trích dẫn lý thuyết bên ngoài.

- [Luồng hỏi đáp và kiểm chứng](../src/modules/conversations/aiService.js).
- [Gọi mô hình, chế độ kiến thức chung và kiểm tra cấu trúc](../src/modules/conversations/provider.js).
- [Điều phối hỏi đáp và lọc nguồn](../src/modules/conversations/service.js).
- [Schema chế độ trả lời](../src/modules/conversations/requestSchema.js).
- [Kiểm tra độ bao phủ](../src/modules/conversations/answerCoverage.js).
- [Truy hồi tài liệu](../src/rag/documentRetrieval.js).
- [Chỉ mục từ khóa và kết hợp thứ hạng](../src/rag/keywordIndex.js).
- [Embedding và tìm kiếm FAISS](../rag-service/pipeline.py).
- [Tính toàn vẹn nguồn](../src/modules/conversations/sourceIntegrity.js).
- [Tạo và kiểm chứng bộ ôn tập](../src/modules/learning/aiService.js).
- [Cấu hình mặc định](../src/config/env.js).
- [Giao diện gửi câu hỏi](../../FE/src/features/chat/ChatPanel.jsx).
- [Giao diện danh sách câu trả lời](../../FE/src/features/chat/MessageList.jsx).
- [Kiểm thử cache và bằng chứng](../tests/qa-answer-cache.test.js).
- [Kiểm thử trình bày công thức](../tests/formula-presentation.test.js).
- [Kiểm thử phạm vi học](../tests/calendar-study-scope.test.js).
- [Script đánh giá grounding](../scripts/evaluate-grounding.js).
- [Báo cáo baseline đã lưu](RAG_GROUNDING_BASELINE.json).
- [Báo cáo after đã lưu](RAG_GROUNDING_AFTER.json).
- [README và ghi chú benchmark](../README.md).
