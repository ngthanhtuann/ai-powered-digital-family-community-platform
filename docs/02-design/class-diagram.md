# Sơ đồ lớp (Class Diagram)

**Người viết:** TV1 (Tuấn)

Sơ đồ lớp mức thực thể (lớp dữ liệu) của từng module, dùng cho phần thiết kế cơ sở dữ liệu cùng với ERD (`../03-database/erd.md`) và từ điển dữ liệu (`../03-database/data-dictionary.md`). Mỗi module một sơ đồ để sơ đồ không quá rối.

## 1. Cách đọc

| Ký hiệu | Ý nghĩa |
|---|---|
| Lớp 3 ngăn | Tên lớp; thuộc tính `- tên: Kiểu`; phương thức `+ tên(tham số): Kiểu` |
| Đường liền, số ở hai đầu | Liên kết (association) và bội số: `1`, `0..1`, `0..*`, `1..*` |
| Hình thoi đặc | Composition: lớp bộ phận không tồn tại khi không có lớp toàn thể; đầu hình thoi có bội số 1 |
| Đường nét đứt nối vào một liên kết | Lớp liên kết (association class), ví dụ `UserRole` giữa `User` và `Role` |
| `«enumeration»` | Kiểu liệt kê dùng cho thuộc tính |
| `{→ Lớp}` sau thuộc tính | Tham chiếu sang lớp của module khác: chỉ lưu UUID, không khóa ngoại, không vẽ đường (`architecture.md` mục 7, quyết định 9) |

Quy ước chung:

- Thuộc tính lấy theo `data-dictionary.md` (34 bảng; 2 bảng kỹ thuật `ha_rate_limit_*` không vẽ thành lớp), đổi tên cột sang camelCase.
- Không vẽ các cột chuẩn `createdAt`, `updatedAt`, `deletedAt`, `createdBy`, `updatedBy`; ngoại lệ ghi ở chú thích từng sơ đồ.
- Ngăn phương thức chỉ ghi phương thức nghiệp vụ có trong entity JPA của code (`develop` ngày 19/11/2026, SCRUM-131; đối chiếu lại ngày 10/12/2026: đủ 32 lớp, thuộc tính khớp `data-dictionary.md`), không ghi getter/setter. Lớp đọc ghi bằng JDBC (record, không có entity) thì để trống.
- File ảnh xuất từ draw.io, kèm dữ liệu sơ đồ: mở bằng draw.io để sửa rồi xuất lại cùng tên.

## 2. Auth và quản trị (auth, admin)

![Class Diagram Auth và quản trị](../images/class-auth.drawio.png)

`User` có nhiều `Role` qua lớp liên kết `UserRole`; `RefreshToken` thuộc về một `User` (composition); mỗi `User` có nhiều `MemberVerification` theo thời gian nhưng tối đa một bản ghi `PENDING` hoặc `APPROVED` (BR-AUTH-08). `AuditLog` và `SystemConfig` không có khóa ngoại. `PasswordResetCode` (mã đặt lại mật khẩu dùng một lần, UC-AUTH-15) thuộc về một `User`. Code có entity `User`, `Role`, `UserRole`, `RefreshToken`, `MemberVerification`, `PasswordResetCode`; `AuditLog`, `SystemConfig` đọc ghi bằng repository JDBC (`AuditLogRepository`, `SystemConfigRepository`).

## 3. Gia phả (genealogy)

![Class Diagram Gia phả](../images/class-genealogy.drawio.png)

`Family` chứa `Branch` và `Person` (composition). `Branch` có chi cha (tự liên kết) và người tổ; `Person` thuộc tối đa một chi. `Branch` còn có trưởng chi chọn tay (`headPersonId`, V28). `ParentChild` và `Marriage` mỗi lớp nối hai lần tới `Person`. `DeathReport` (báo mất do con ruột gửi, chờ xác nhận, BR-GEN-24) nối tới người mất và người kế nhiệm. Code có entity `Family`, `Branch`, `Person`, `ParentChild`, `Marriage`; `DeathReport` đọc ghi bằng SQL trong `PersonRepository` và `DeathReportService`, không có lớp entity.

## 4. Community và Events

![Class Diagram Community và Events](../images/class-community-events.drawio.png)

`Post` chứa `Comment` và `Reaction`; `Event` chứa `EventParticipant`. `Media`, `Announcement`, `ContentReport`, `Notification` chỉ có tham chiếu logic. `Comment` có thể trả lời một bình luận khác (`parentId`, V24). Hai module không có entity JPA: community đọc ghi bằng record qua `JdbcCommunityStore` (giao diện `CommunityStore`), `JdbcAnnouncementStore`, `JdbcContentReportStore`, `JdbcNotificationStore`, `JdbcMediaRepository`; events qua `JdbcEventStore` (giao diện `EventStore`) và `JdbcReminderStore`.

## 5. Heritage và Directory

![Class Diagram Heritage và Directory](../images/class-heritage-directory.drawio.png)

Không có khóa ngoại trong cùng module nên không có đường quan hệ. Module dashboard không có bảng riêng nên không có lớp. Code có entity `HeritageDocument`, `FamilyStory`, `OutstandingMember` (heritage) và `ProfessionProfile`, `EducationProfile` (directory).

## 6. AI

![Class Diagram AI](../images/class-ai.drawio.png)

`AiChatSession` chứa `AiChatMessage`. Module không có entity JPA: `ai_embedding_chunk` đọc ghi bằng `EmbeddingChunkRepository`, phiên và tin nhắn chat bằng `ChatRepository`, bộ nhớ tóm tắt bằng `AiSummaryCache`; `SourceType` là enum trong `AiGateway`.
