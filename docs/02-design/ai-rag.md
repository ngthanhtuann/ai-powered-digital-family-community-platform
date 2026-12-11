# Thiết kế AI và RAG

**Người viết:** TV5 (Lê Nhựt) | **Task Jira:** SCRUM-34

## 1. Kết quả spike (SCRUM-24)
Xem `docs/decisions/adr-ai-spike.md`.

## 2. Pipeline RAG
```mermaid
flowchart TD
    A["Dữ liệu nguồn qua interface genealogy/community/heritage"] --> B["Kiểm tra quyền và chính sách riêng tư"]
    B --> C["Chuẩn hóa và chia đoạn"]
    C --> D["Loại dữ liệu không được gửi LLM"]
    D --> E["Gemini Embedding: outputDimensionality=768"]
    E --> F[("public.ai_embedding_chunk / pgvector")]
    U["Câu hỏi của người dùng"] --> V["Xác thực JWT, xác minh tài khoản, rate limit"]
    V --> W["Xác định family_id và quyền từ security context"]
    W --> X["Embedding câu hỏi: 768 chiều"]
    X --> Y["Top-k retrieval + filter family_id, branch_id được xem, deleted_at IS NULL"]
    F --> Y
    Y --> Z{"Có ngữ cảnh đủ liên quan?"}
    Z -- "Không" --> N["Trả 'Không tìm thấy thông tin.'"]
    Z -- "Có" --> P["Lọc dữ liệu nhạy cảm lần cuối"]
    P --> Q["Ghép system prompt + context + question"]
    Q --> R["Gemini LLM qua REST API (RestClient)"]
    R --> S["Kiểm tra câu trả lời và nguồn"]
    S --> T["Lưu lịch sử nếu được phép; trả lời + nguồn"]
```

## 3. Phân đoạn dữ liệu
### 3.1. Quy tắc phân đoạn
- **Hồ sơ một người (`PERSON`)**: một đoạn mô tả cho mỗi người nếu nội dung ngắn; nếu dài thì chia đoạn có thứ tự và lưu `chunk_no`.
- **Bài đăng/câu chuyện (`POST`, `STORY`)**: khoảng 300–500 từ mỗi đoạn. Khi cần chia nhiều đoạn, giữ metadata nguồn, gia đình và thứ tự đoạn.
- **Tài liệu (`DOCUMENT`)**: chia theo tiêu đề/đoạn văn tự nhiên; tránh cắt giữa câu hoặc tách bảng khỏi phần giải thích liên quan.
- **Sự kiện (`EVENT`)**: một đoạn gồm tên, thời gian, địa điểm, mô tả (BR-EVT-06).
- Mỗi chunk lưu `family_id`, `branch_id` (NULL là toàn gia đình, BR-AI-13 trong `ai.md`), `source_type`, `source_id`, `chunk_no`, `content_hash` và metadata tối thiểu cần cho truy xuất.
- Chỉ mục dùng chung cho mọi vai trò, nên đoạn `PERSON` chỉ chứa trường Thành viên được xem theo BR-GEN-10 (họ tên, năm sinh, quan hệ, nghề nghiệp, tỉnh/thành); người dưới 16 tuổi chỉ họ tên và quan hệ (BR-GEN-18).
- Khi nguồn đổi nội dung, tính lại hash và embedding; cập nhật hoặc vô hiệu hóa chunk cũ. Khi nguồn bị xóa, bị ẩn do kiểm duyệt (`hidden_at`) hoặc quyền thay đổi, module sở hữu gọi `AiGateway.removeSource`; module `ai` xóa mềm/vô hiệu hóa chunk và bảo đảm truy vấn không trả chunk đó.
- Không đưa mật khẩu, số điện thoại, thông tin trẻ em hoặc trường dữ liệu bị cấm trong `privacy.md` mục 6 vào chunk gửi cho nhà cung cấp LLM. Cần kiểm tra chính sách riêng tư trước khi tạo embedding bên ngoài, không chỉ trước khi gọi chat LLM.

### 3.2. Model và số chiều
- Nhà cung cấp: Google Gemini, gọi REST API bằng `RestClient` của Spring (`adr-ai-spike.md` mục 4, quyết định 3).
- Model embedding đã dùng trong spike: `gemini-embedding-001`.
- Model chat hiện tại: `gemini-3.5-flash-lite` mặc định qua `GEMINI_CHAT_MODEL`; cấu hình model có thể thay theo môi trường.
- Model tóm tắt (UC-AI-04): `gemini-3.5-flash-lite` mặc định qua `GEMINI_SUMMARY_MODEL` (trước là `gemini-2.0-flash`, Google đã ngừng nên trả 404).
- Quyết định schema: `outputDimensionality = 768`, kiểu cột pgvector `vector(768)`, chỉ mục HNSW.
- Lý do: ADR ghi nhận chỉ mục HNSW/IVFFlat của `vector` có giới hạn 2000 chiều; 768 nằm trong giới hạn và giảm dung lượng so với 3072 chiều.
- Nếu bộ đánh giá 10 truy vấn tiếng Việt không đạt, thử 1536 chiều, đo lại chất lượng và hiệu năng rồi cập nhật ADR/ERD trước khi đổi schema.
- Không ghi rằng 768 đã được đánh giá chất lượng đạt; đây là quyết định thiết kế cần xác minh bằng test.

## 4. Prompt hệ thống mẫu
```text
Bạn là trợ lý gia phả của FamilyConnect.

NGUYÊN TẮC:
1. Chỉ trả lời dựa trên CONTEXT được cung cấp trong yêu cầu hiện tại.
2. Nếu CONTEXT không chứa thông tin đủ để trả lời, hãy trả lời chính xác:
   "Không tìm thấy thông tin."
3. Không bịa tên, ngày tháng, nghề nghiệp, quan hệ họ hàng hoặc sự kiện.
4. Không suy luận một quan hệ họ hàng mới. Với câu hỏi về quan hệ, chỉ diễn đạt
   kết quả đã được tính bởi thuật toán quan hệ của module genealogy.
5. Không tiết lộ thông tin ngoài quyền xem của người dùng.
6. Không nhắc lại hoặc suy đoán dữ liệu nhạy cảm; nếu context chứa dữ liệu không
   phù hợp, bỏ qua dữ liệu đó.
7. Nếu trả lời được, ghi nguồn sau mỗi ý theo dạng `[SOURCE_TYPE source_id]`. Backend (`ChatService.citations`) tách các mã này ra khỏi câu trả lời và chỉ trả các nguồn đã dẫn trong `sources`.
8. Trả lời bằng tiếng Việt, ngắn gọn, rõ ràng. Phân biệt rõ dữ kiện và điều
   chưa có trong nguồn.

CONTEXT:
{retrieved_context}

QUESTION:
{user_question}

Hãy trả lời theo các nguyên tắc trên.
```

Các placeholder phải được thay bằng dữ liệu đã lọc và đã kiểm tra quyền ở backend; không ghép trực tiếp nội dung client chưa kiểm soát vào system prompt.

## 5. Xử lý khi AI không biết, và giới hạn
### 5.1. Khi không có câu trả lời
- Không có kết quả truy xuất hoặc tất cả kết quả thấp hơn ngưỡng: trả `Không tìm thấy thông tin.`; không gọi LLM.
- Có kết quả nhưng không chứa dữ kiện trả lời câu hỏi: prompt yêu cầu trả đúng câu trên; kiểm thử kết quả trước khi coi tính năng đạt.
- Chat RAG hiện dùng `top_k=10` và `minimum_score=0.50` (`AI_CHAT_TOP_K`, `AI_CHAT_MINIMUM_SCORE`). Guard backend chạy trước LLM theo `ai.md` UC-AI-02 luồng 4b–4d: từ chối năm không có trong ngữ cảnh, hỏi lại khi nhiều hồ sơ khớp, sửa năm sinh sai theo hồ sơ. SCRUM-69 đo được 40/40 câu đúng, đo lại sau khi tổng quát hóa guard (15/11/2026) vẫn 40/40, không câu nào bịa. Báo cáo và đáp án từng câu ở `docs/06-test/ai-quality-scrum-69.md` và `ai-quality-scrum-69-results.json`.
- Không dùng ngưỡng tương đồng làm bằng chứng duy nhất rằng câu trả lời đúng. Điểm cao không bảo đảm nội dung có đủ dữ kiện; cần đánh giá trên bộ câu hỏi và đáp án kỳ vọng.
- Ngưỡng tìm kiếm `0.65` chốt theo bộ 15 câu đo với Gemini thật ngày 15/11/2026 (SCRUM-105): ngưỡng spike `0.88` chỉ đạt 2/15, `0.65` đạt 15/15. Đo lại khi có thêm dữ liệu; đổi qua `ai.search.minimum-score`.
- Semantic search dùng ngưỡng cosine tối thiểu `0.65`, gom nhiều chunk về một nguồn theo điểm cao nhất, phân trang `page` bắt đầu từ 0 và `size` tối đa 100. Bộ 15 truy vấn giả và bảng đo ở `docs/decisions/semantic-search-evaluation.md`.
- Không trả nội dung hoặc score của chunk người dùng không có quyền xem.

### 5.2. Rate limit, cache và timeout
- Rate limit theo tài khoản/người dùng và khoảng thời gian cấu hình. Khi vượt giới hạn, trả HTTP 429 `RATE_001`.
- Rate limit chat: 20 câu/giờ/người dùng (`conventions.md` mục 7.1, khóa cấu hình `ai.chat.limit_per_hour`).
- Rate limit tìm kiếm: 30 lượt/giờ/người dùng (`ai.search.limit_per_hour`), cửa sổ trượt; `Retry-After` là số giây tới khi lượt cũ nhất hết hạn. Bộ đếm nằm trong bộ nhớ từng bản backend (giống giới hạn đăng nhập), nên với 2 bản theo NFR-10 hạn mức thực tế tối đa khoảng 60 lượt/giờ. Đây là hạn chế đã biết, ghi trong báo cáo; muốn chính xác thì dùng bộ đếm chung trong PostgreSQL.
- Timeout, quota hết hoặc nhà cung cấp không khả dụng: trả HTTP 503 `AI_001`; không tự tạo câu trả lời dự phòng không có nguồn. Timeout chat mặc định 30 giây theo BR-AI-11, cấu hình qua `AI_CHAT_TIMEOUT_MS`. `thinkingLevel=low` chỉ gửi cho model `gemini-3*`; model khác dùng `temperature=0.1`.
- Lỗi đầu vào không hợp lệ: HTTP 400, mã `VALID_001` theo `conventions.md`.
- Quản trị tắt tính năng (`ai.search.enabled`, `ai.chat.enabled`, `ai.summary.enabled`): HTTP 409, mã `AI_002`.
- `ai_summary_cache` chỉ dùng khi `family_id`, nguồn, hash phiên bản, quyền truy cập và tham số tóm tắt khớp; cache hết hạn hoặc nguồn đổi thì không sử dụng.
- Hạn mức Gemini Free Tier có thể chặn demo; không lặp gọi để vượt quota. Chi phí thực tế cho nhóm cần tính sau khi ghi token usage và số lượt gọi; không tự điền con số khi chưa có dữ liệu.

### 5.3. Câu hỏi thống kê về thành viên (SCRUM-133, BR-AI-18)

RAG chỉ tìm được đoạn văn của từng người hoặc từng bài, nên câu "Dòng họ có bao nhiêu người đã mất?" không có đoạn nào trả lời được. Luồng thống kê giữ nguyên số lần gọi LLM so với RAG thường:

```mermaid
flowchart TD
  Q[Câu hỏi] --> N[Chuẩn hóa: bỏ dấu, chữ thường]
  N --> F{Mẫu tổng số rõ ràng<br/>hoặc đã có trong bộ nhớ đệm?}
  F -- Có --> X[Máy chủ đếm bằng GenealogyQuery<br/>0 lần gọi LLM]
  F -- Không --> A{Có dấu hiệu tổng hợp?<br/>bao nhiêu, liệt kê, ... nhất}
  A -- Không --> R[RAG như cũ<br/>1 lần gọi LLM, trả văn bản]
  A -- Có --> J[RAG + 1 lần gọi LLM<br/>ép trả JSON theo schema]
  J --> K{kind}
  K -- QUERY hợp lệ --> X
  K -- ANSWER --> T[Câu trả lời từ ngữ cảnh, kèm nguồn]
  K -- Sai schema hoặc bộ lọc lạ --> NF[Không tìm thấy thông tin.]
  X --> V[Câu trả lời dựng theo khuôn<br/>trẻ dưới 16 tuổi không kèm năm sinh;<br/>lọc tỉnh thì chỉ đếm trẻ]
```

**Đọc sơ đồ bằng lời.** Câu hỏi được chuẩn hóa trước. Nếu là câu hỏi tổng số viết rõ ràng, hoặc câu giống hệt đã được phân tích trong 1 giờ qua, máy chủ tự đếm luôn, không gọi Gemini. Nếu câu không có dấu hiệu tổng hợp, mọi thứ chạy như RAG cũ. Nếu có dấu hiệu tổng hợp, Gemini được gọi đúng một lần và phải trả JSON: hoặc là câu trả lời từ ngữ cảnh, hoặc là truy vấn với bộ lọc trong danh sách cho phép (còn sống/đã mất, giới tính, tỉnh/thành, đời, khoảng năm sinh). Máy chủ kiểm truy vấn rồi tự đếm, nên con số luôn lấy từ cơ sở dữ liệu. JSON sai, LLM trả "không tìm thấy" hoặc bỏ sót bộ lọc thì máy chủ tự đọc bộ lọc trong danh sách cho phép từ câu hỏi và chỉ điền vào chỗ trống; không đọc được thì trả "Không tìm thấy thông tin.", không đoán. Câu hỏi về quan hệ của một người được nêu tên không đi luồng này.

| Trường hợp | Gọi embedding | Gọi LLM |
|---|---|---|
| Câu hỏi thường | 1 | 0 hoặc 1 (như cũ) |
| Câu tổng số rõ ràng, hoặc đã nhớ đệm | 0 | 0 |
| Câu thống kê mới | 1 | 1 |

### 5.4. Dữ kiện tính sẵn và chống chèn lệnh (BR-AI-19, BR-AI-20)

LLM gói Flash-Lite hay sai khi phải tự ghép quan hệ nhiều bước, tự đếm hoặc tự tính thứ trong tuần, nên máy chủ tính trước và đưa vào ngữ cảnh dưới dạng dữ kiện:

1. **Bỏ chèn lệnh** khỏi câu hỏi và lịch sử; câu đòi xem hướng dẫn hệ thống hoặc hỏi họ khác trả "Không tìm thấy thông tin." ngay.
2. **Viết lại câu nối tiếp** thành câu độc lập khi có lịch sử (1 lần gọi LLM); đại từ chỉ người ở lượt trước được thay bằng họ tên nếu chỉ có một người phù hợp.
3. **Dò người được nêu tên** trong danh bạ gia đình (họ tên, xưng hô + tên gọi, không dấu, viết tắt chat); quá 3 người khớp thì chỉ giữ người khớp đủ họ tên.
4. **Tìm kết hợp:** top-k theo vector, cộng hồ sơ của người được nêu tên, nguồn theo loại khi câu hỏi liệt kê sự kiện/bài đăng/câu chuyện/tài liệu, và hồ sơ có nghề khi đếm theo nghề.
5. **Quan hệ kiểu đồ thị:** với câu hỏi quan hệ, máy chủ gọi `relationshipLabels` và `relationship(A, B)` để ghi nhóm quan hệ, số người, thứ tự sinh, vợ/chồng của các con, cháu lớn/nhỏ nhất và mắt xích giữa hai người. Số lần gọi có trần (tối đa 6 cho dòng hôn nhân).
6. **Ghép prompt:** câu hỏi nằm giữa ranh giới ngẫu nhiên; ngày dd/MM/yyyy kèm thứ trong tuần; dòng "Hôm nay" để tính "còn bao nhiêu ngày".
7. **Hậu kiểm:** câu trả lời lộ prompt hoặc mở đầu bằng lời từ chối được đưa về "Không tìm thấy thông tin.".

Trẻ dưới 16 tuổi chỉ xuất hiện trong ngữ cảnh với họ tên, giới tính, quan hệ, thứ tự sinh và nhãn "dưới 16 tuổi"; hồ sơ của trẻ không vào ngữ cảnh và không vào `sources`.

## 6. Quyền dữ liệu
1. Tài khoản chưa xác minh không được gọi AI: HTTP 403 `PERM_002`.
2. Trước khi truy xuất, xác định `family_id`, vai trò và các chi người dùng được xem (qua `MembershipQuery`); áp dụng filter `family_id` và `branch_id` ngay trong retrieval (nội dung theo chi chỉ hiện cho chi đó và chi con, BR-COM-03).
3. Không truy vấn trực tiếp bảng của `genealogy`, `community` hoặc `heritage`; lấy nguồn qua interface Java của module sở hữu.
4. Chỉ đưa vào prompt và chỉ mục các trường được phép theo `docs/01-srs/privacy.md` mục 6. Không bao giờ gửi mật khẩu, token, email, số điện thoại, địa chỉ chi tiết, địa chỉ IP, dữ liệu gia đình khác; người dưới 16 tuổi chỉ họ tên, giới tính, quan hệ, thứ tự sinh và nhãn "dưới 16 tuổi" (`privacy.md` mục 4).
5. Gói Gemini miễn phí có ghi chú rằng nội dung gửi đi có thể được dùng để cải thiện sản phẩm. Chỉ dùng dữ liệu giả trong phát triển/thử nghiệm; trước khi dùng dữ liệu gia đình thật, cần đánh giá lại điều khoản và cấu hình gói phù hợp.
6. Không ghi API key, token xác thực hoặc context nhạy cảm vào log. Log tối thiểu mã lỗi, thời gian xử lý và số token nếu có; nhật ký kiểm toán không chứa nội dung câu hỏi (BR-AUTH-16).
7. Các module khác gọi AI qua interface Java `AiGateway`; không gọi REST nội bộ và không đọc/ghi trực tiếp các bảng `ai_*`.
8. Câu trả lời, tóm tắt, giải thích do AI tạo được giao diện gắn nhãn "Do AI tạo" (`privacy.md` mục 6).

## 7. Các dịch vụ AI
| Dịch vụ | API | Ghi chú |
|---|---|---|
| Tìm kiếm ngữ nghĩa | `GET /api/v1/ai/search` | Embedding truy vấn, top-k, lọc quyền, trả kết quả |
| Chatbot RAG | `POST /api/v1/ai/chat` | Retrieval, prompt, Gemini, nguồn và lịch sử |
| Giải thích quan hệ | `POST /api/v1/ai/relationship-explanations` | Thuật toán genealogy trước, LLM diễn đạt sau |
| Tóm tắt | `POST /api/v1/ai/summaries` | Lấy nguồn qua interface, cache theo hash |
| Gợi ý | `GET /api/v1/ai/recommendations` | Tìm ứng viên trong phạm vi quyền |
