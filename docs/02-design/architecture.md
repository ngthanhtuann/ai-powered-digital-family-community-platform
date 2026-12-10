# Kiến trúc tổng thể

**Người viết:** TV4 (Huy Quốc) | **Task Jira:** SCRUM-23

## 1. Sơ đồ thành phần
> Thể hiện đúng kiến trúc đề tài: **Web Management Portal**, **Mobile Application**, **AI Service Layer** kết nối qua **RESTful API**. Các khối logic trong Spring Boot backend và cách xử lý lỗi tập trung.

![Sơ đồ thành phần](../images/architecture-component.drawio.png)

## 2. Quyết định thiết kế lớp AI Service
### 2.1. Quyết định kiến trúc
Lớp AI Service được quyết định tích hợp trực tiếp bên trong kiến trúc nguyên khối (Modular Monolith) của Spring Boot hiện tại, gọi REST API của Gemini bằng `RestClient` của Spring, không dùng thư viện Spring AI (`adr-ai-spike.md` mục 4, quyết định 3).
* **Phân định định tuyến:** Tất cả các API liên quan đến trí tuệ nhân tạo được nhóm thống nhất dưới tiền tố đường dẫn `/api/v1/ai/**`.
* **Phân lập mã nguồn:** Toàn bộ logic AI được đóng gói thành một package độc lập hoàn toàn (gồm `controller`, `service`/`AiGateway`, `repository`, `dto`, `entity`).
* **Giao tiếp:** Khi còn là một khối, các module khác gọi AI qua interface Java `AiGateway`. REST chỉ dùng khi tách thành service riêng (xem mục 2.4).

### 2.2. Lý do lựa chọn (Ưu điểm trong giai đoạn đầu)
* **Tối ưu hóa nguồn lực và triển khai:** Việc duy trì một máy chủ backend nguyên khối giúp đơn giản hóa quy trình CI/CD, tiết kiệm chi phí hạ tầng (không phải thuê nhiều server) và giảm thiểu độ phức tạp trong việc quản lý, giám sát hệ thống mạng nội bộ.
* **Độ trễ thấp (Low Latency) cho luồng RAG:** Đặt AI Service cùng môi trường với Core API cho phép nó truy xuất trực tiếp xuống cơ sở dữ liệu PostgreSQL. Việc trích xuất dữ liệu gia phả làm ngữ cảnh (context) diễn ra tức thời, loại bỏ hoàn toàn độ trễ mạng so với việc gọi chéo giữa các microservices riêng biệt.
* **Tận dụng hệ sinh thái Spring:** dùng `RestClient` và `JdbcTemplate` sẵn có của Spring Boot để gọi LLM bên ngoài và đọc ghi cơ sở dữ liệu vector (pgvector), không thêm thư viện. Module khác chỉ thấy interface `AiGateway`, nên có thể đổi cách tích hợp (ví dụ Spring AI) sau này mà không sửa module khác.

### 2.3. Rủi ro tiềm ẩn
* **Cạnh tranh tài nguyên (Resource Contention):** Các tác vụ xử lý của AI (như embedding, tìm kiếm vector, mapping dữ liệu RAG) ngốn rất nhiều CPU và RAM. Nếu lượng truy cập AI tăng đột biến, nó có thể chiếm dụng tài nguyên của hệ thống, làm chậm hoặc gây gián đoạn (timeout) các API nghiệp vụ cốt lõi khác.
* **Điểm nghẽn về mở rộng (Scaling Bottleneck):** Khi tính năng AI bị quá tải, hệ thống bắt buộc phải nhân bản (scale out) toàn bộ ứng dụng Spring Boot cồng kềnh, dẫn đến lãng phí tài nguyên không cần thiết.

### 2.4. Chiến lược phân tách thành dịch vụ độc lập (Microservice Extraction) sau này
Nhờ tuân thủ nguyên lý thiết kế module hóa từ đầu, quá trình chuyển đổi sang Microservices khi dự án mở rộng sẽ diễn ra rất mượt mà:
* **Tách rời mã nguồn (Decoupling):** Bóc tách toàn bộ package AI hiện tại sang một dự án hoàn toàn mới (có thể viết lại bằng Python/FastAPI hoặc bản Spring Boot nhẹ).
* **Định tuyến tại API Gateway (Nginx):** Chỉ cần cập nhật cấu hình của Nginx Load Balancer để `proxy_pass` thẳng sang máy chủ AI Service mới. Web và Mobile hoàn toàn không phải sửa đổi code gọi API.
* **Phân lập cơ sở dữ liệu:** Các bảng có tiền tố `ai_` trong schema public (như `ai_embedding_chunk`, `ai_chat_session`...) có thể chuyển sang schema `ai` riêng bằng một migration khi tách service, và cấp tài khoản DB độc lập chỉ có quyền read-only trên dữ liệu Core.

## 3. Sơ đồ triển khai Docker
![Sơ đồ triển khai](../images/architecture-deployment.drawio.png)

> Ghi chú: Sprint 7 (SCRUM-96) đã có `docker-compose.ha.yml` chạy 2 bản backend sau Nginx (kiểm thử ở `docs/06-test/high-availability-7-11.md`). `docker-compose.yml` dùng cho demo và phát triển vẫn chạy 1 bản.

## 4. Sơ đồ trình tự
### 4.1 Đăng nhập JWT
![Sơ đồ đăng nhập](../images/architecture-sequence-login.drawio.png)

### 4.2 Hỏi chatbot AI
![Sơ đồ chatbot](../images/architecture-sequence-chat.drawio.png)

## 5. Cấu trúc mã nguồn

### Backend (Spring Boot)
```text
src/main/java/com/familyconnect/
├── common/                 # config, security (JWT filter), exception, audit, ErrorResponse
└── modules/
    ├── auth/               # đăng nhập, refresh token
    ├── user/               # hồ sơ, vai trò
    ├── admin/              # quản lý user, kiểm duyệt, audit, sao lưu, cấu hình
    ├── genealogy/          # gia đình, chi họ, thành viên, quan hệ, cây
    ├── community/          # bài đăng, bình luận, ảnh (media), thông báo
    ├── events/             # sự kiện, RSVP, nhắc nhở
    ├── heritage/           # tài liệu, câu chuyện, kho lưu trữ số
    ├── directory/          # danh bạ, hồ sơ nghề nghiệp, học vấn
    ├── dashboard/          # thống kê, báo cáo
    └── ai/                 # tìm kiếm ngữ nghĩa, chatbot, giải thích, tóm tắt, gợi ý
        └── (mỗi module đều có) controller/ service/ repository/ dto/ entity/
```
> Hiện repo có `config/SecurityConfig`; sẽ chuyển vào `common/config` khi làm Auth (SCRUM-35).

### Frontend (Next.js)
```text
src/
├── app/          # Chứa cấu trúc định tuyến (Routing - App Router).
├── components/   # Chứa các UI Component độc lập, tái sử dụng (Header, Sidebar...).
├── lib/          # Chứa các tiện ích và cấu hình dùng chung toàn dự án.
└── services/     # Lớp trung gian gọi API từ Spring Boot. Dùng kiểu dữ liệu sinh từ OpenAPI.
```

### Mobile (Expo)
```text
src/
├── navigation/   # Chứa các file cấu hình luồng chuyển trang (React Navigation).
├── screens/      # Chứa các file giao diện toàn màn hình (HomeScreen, ChatAiScreen...).
├── components/   # Chứa các thành phần UI dùng chung (Card, ListItem...).
└── services/     # Dùng chung hợp đồng API: kiểu dữ liệu sinh từ file OpenAPI (docs/04-api/openapi/), không viết tay hai nơi.
```

## 6. Đáp ứng yêu cầu phi chức năng (NFR)
Hệ thống được thiết kế không chỉ để giải quyết các luồng nghiệp vụ mà còn đảm bảo nền tảng kỹ thuật vững chắc thông qua việc tuân thủ 5 yêu cầu phi chức năng cốt lõi sau:

### 6.1. Kiến trúc mô-đun (Modular Architecture)
* **Cách đáp ứng:** Mã nguồn Spring Boot được chia dọc thành 10 gói (package) độc lập theo từng miền nghiệp vụ như đã liệt kê ở Mục 5.
* **Giá trị mang lại:** Giảm thiểu sự phụ thuộc chéo (loose coupling). Khi một tính năng bị lỗi, nó sẽ được khoanh vùng trong mô-đun đó mà không làm sập toàn bộ hệ thống. Đây là bước đệm hoàn hảo để bóc tách thành Microservices.

### 6.2. Chuẩn giao tiếp RESTful
* **Cách đáp ứng:** Mọi giao tiếp giữa lớp Client (Web/Mobile) và Server đều tuân thủ nguyên tắc REST. Lỗi API được trả về đồng nhất theo quy chuẩn `docs/04-api/conventions.md` với định dạng `{success:false, error:{code,message,details}}`.
* **Giá trị mang lại:** Đảm bảo Web Next.js và Mobile App có thể gọi chung 100% một bộ API duy nhất và xử lý lỗi đồng bộ.

### 6.3. Xác thực phi trạng thái (JWT - JSON Web Token)
* **Cách đáp ứng:** Hệ thống không lưu trữ phiên đăng nhập (session) trên RAM. Máy chủ cấp phát JWT (Access/Refresh Token). Client đính kèm token vào header `Authorization: Bearer` (Web lưu localStorage, Mobile lưu expo-secure-store).
* **Giá trị mang lại:** Giúp tiết kiệm bộ nhớ cho server và cho phép hệ thống dễ dàng mở rộng chiều ngang (Scale-out) phía sau Nginx.

### 6.4. Tính sẵn sàng cao cơ bản (Basic High Availability)
* **Cách đáp ứng:** Toàn bộ hệ thống được đóng gói thành container độc lập. Sử dụng Nginx làm API Gateway kiêm Load Balancer (SCRUM-96: `docker-compose.ha.yml` chạy 2 bản Spring Boot sau Nginx, bộ đếm rate limit dùng chung bảng `ha_rate_limit_fixed`, `ha_rate_limit_sliding` để hai bản đếm chung; `docker-compose.yml` cho demo chạy 1 bản). Thiết lập chính sách `restart: unless-stopped` và dùng Docker Volume (`pgdata`, `uploads`) để mount dữ liệu ra ngoài.
* **Giá trị mang lại:** Sẵn sàng phân phối lưu lượng tải, tự động phục hồi khi tiến trình sập và đảm bảo an toàn dữ liệu cứng.

### 6.5. Kiểm vết và Lưu vết hệ thống (Audit Logging)
* **Ghi log nghiệp vụ:** Hệ thống tích hợp interface chung `AuditLogger` (package `common`, mọi module gọi `AuditLogger.log`; xem `auth.md` mục 6.3) để ghi nhận các sự kiện bảo mật quan trọng (ai, làm gì, lúc nào).
* **Truy xuất nguồn gốc:** Cột chuẩn cho các bảng nghiệp vụ: `id`, `created_at`, `updated_at`, `deleted_at`, thêm `created_by`, `updated_by`. Cột thời điểm dùng `TIMESTAMPTZ` (lưu UTC). (Tuyệt đối không dùng `created_date`).
* **Bảo mật log:** Audit log chỉ ghi sự kiện, tuyệt đối không chứa nội dung prompt thô. Lịch sử hội thoại vẫn được lưu riêng ở bảng `ai_chat_message` theo đúng thời hạn trong `privacy.md`.

## 7. Quyết định kiến trúc đã chốt (bắt buộc áp dụng)

| # | Quyết định | Lý do | Ai phải áp dụng |
|---|---|---|---|
| 1 | Một schema `public`. Bảng AI có tiền tố `ai_`: `ai_embedding_chunk`, `ai_chat_session`, `ai_chat_message`, `ai_summary_cache`. Chỉ module `ai` đọc, ghi các bảng này; module khác không join. Khi tách service: một migration chuyển `ai_*` sang schema `ai` và cấp tài khoản DB riêng | Đơn giản trong 8 tuần, vẫn sẵn sàng tách sau | Trí (ERD), Lê Nhựt (AI) |
| 2 | Web và mobile đều dùng thư mục `services/` để gọi API. Kiểu dữ liệu sinh từ OpenAPI (`docs/04-api/openapi/`), không viết tay hai nơi | Một hợp đồng API duy nhất | Lê Nhựt (mobile), Huy Quốc (web) |
| 3 | Module gọi nhau qua interface Java khi còn một khối. REST nội bộ chỉ dùng khi tách service. Tên interface (chốt 18/10/2026): module cung cấp dữ liệu đặt `<Module>Query` (đọc) và `<Module>Command` (ghi), ví dụ `MembershipQuery`, `GenealogyQuery`; cổng ra do module sử dụng khai báo đặt `<Module>Port`, ví dụ `GenealogyPort`, `ContentModerationPort`; giữ tên `AiGateway` | Nhanh, dễ test | Tất cả backend |
| 4 | Cột chuẩn: `id`, `created_at`, `updated_at`, `deleted_at`, thêm `created_by`, `updated_by` cho bảng nghiệp vụ. Cột ghi người thực hiện (`created_by`, `updated_by`, `reviewed_by`, `actor_user_id`...) luôn là UUID thường, **không khóa ngoại**, kể cả trong cùng module (dữ liệu truy vết, không dùng để join). Không dùng `created_date`. Khóa chính mọi bảng là `UUID` (`DEFAULT gen_random_uuid()`, PostgreSQL 13+; Spring: `@GeneratedValue(strategy = GenerationType.UUID)`); khóa ngoại cũng UUID. Tên bảng `snake_case` số ít, ngoại lệ duy nhất là `users` (vì `user` là từ khóa PostgreSQL). Cột thời điểm dùng `TIMESTAMPTZ` (lưu UTC); ngày thuần dùng `DATE` | Khớp ERD, chống đoán ID (IDOR) | Trí, tất cả backend |
| 5 | Backend gồm `common/` và `modules/<tên>/{controller,service,repository,dto,entity}`. Tên module cố định: `auth`, `user`, `admin`, `genealogy`, `community`, `events`, `heritage`, `directory`, `dashboard`, `ai`. `SecurityConfig` chuyển vào `common/config` | Một cấu trúc cho mọi người | Tất cả backend, Tuấn (SCRUM-35) |
| 6 | Lỗi trả về theo `docs/04-api/conventions.md` (`success:false, error:{code,message,details}`) | Một chuẩn lỗi cho web và mobile | Tất cả backend |
| 7 | AI: tài khoản chưa xác minh không dùng được (403, `PERM_002`); giới hạn số câu hỏi (429, `RATE_001`); lọc theo `family_id` trước khi tạo ngữ cảnh | Theo `docs/01-srs/privacy.md` | Lê Nhựt |
| 8 | Triển khai sẵn sàng cao: 2 bản Spring Boot sau Nginx bằng `docker-compose.ha.yml` (Sprint 7, SCRUM-96, đã kiểm thử failover, tự restart, backup/restore); `docker-compose.yml` cho demo chạy 1 bản | Đáp ứng NFR-10 | PiLo257 (SCRUM-96) |
| 9 | Khóa ngoại cơ sở dữ liệu (`FOREIGN KEY ... REFERENCES`) chỉ dùng giữa các bảng trong cùng một module. Tham chiếu sang bảng của module khác (ví dụ `users`, `family`, `person`, `media`, `branch` khi ở module khác) chỉ lưu cột UUID thường, có index; service kiểm tra tồn tại, quyền và `family_id` qua interface Java của module đó | Khớp quyết định 3 (module chỉ gọi nhau qua interface, không join chéo); cho phép tách module thành service sau này | Trí (ERD), tất cả backend |
| 10 | Báo cáo PDF (SCRUM-95) tạo bằng thư viện Apache PDFBox 3.0.5 (giấy phép Apache-2.0) trong module `dashboard`; image backend cài `fonts-dejavu-core` để hiển thị tiếng Việt | Java chuẩn không có sẵn công cụ tạo PDF; PDFBox chạy thuần Java, không cần dịch vụ ngoài | Huy Quốc (dashboard) |

**Ngoại lệ đã biết của quyết định 3 và 9 (ghi nhận 10/12/2026):** hàng đợi báo cáo nội dung của module `community` (`JdbcContentReportStore`) truy vấn thẳng bảng `event` của module `events` cho loại nội dung `EVENT`: đọc chi, người tạo và văn bản sự kiện để xét phạm vi và ghi đoạn trích, và cập nhật `hidden_at` khi ẩn hoặc khôi phục sự kiện bị báo cáo. Làm vậy để một hàng đợi kiểm duyệt xử lý chung bốn loại nội dung (bài đăng, bình luận, sự kiện, thông báo) bằng cùng một kiểu câu SQL. Đây là ngoại lệ chấp nhận khi hai module còn chạy chung một cơ sở dữ liệu; không có khóa ngoại sang `event`. Khi tách `events` thành service riêng, phần này phải chuyển sang gọi qua interface của module `events` (mở rộng `EventQuery` và thêm lệnh ẩn/khôi phục).
