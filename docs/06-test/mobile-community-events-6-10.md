# [6-10] Mobile: Bảng tin, Sự kiện, Thông báo — Test thủ công

**Người viết:** TV3 (PiLo257)

**Nguồn:** `docs/02-design/mobile.md`, `docs/04-api/openapi/community-events.yaml`, `docs/06-test/test-plan.md`, `docs/06-test/test-case-template.md`.

**Trạng thái:** Đã chạy ngày 02/12/2026 trên máy ảo Android 13 (xem mục "Kết quả chạy 02/12/2026"): 14 Đạt, 3 Không đạt (TC-UI-012, 015, 024), 3 Chưa chạy (TC-UI-013, 016, 020). Chưa chạy trên iOS và điện thoại Android thật.

| ID | Module | Mô tả | Tiền điều kiện | Bước thực hiện | Kết quả mong đợi | Kết quả thực tế | Trạng thái | Mã FR |
|---|---|---|---|---|---|---|---|---|
| TC-UI-006 | Mobile | Điều hướng drawer | MEMBER đã xác minh | 1. Đăng nhập trên Android/iOS. 2. Mở drawer. 3. Chọn Bảng tin, Sự kiện. | Có đúng hai mục, mở đúng màn, không dùng tab bar. | Drawer mở đúng Bảng tin và Sự kiện, không có tab bar. Menu MEMBER hiện có 14 mục chức năng cùng Đổi mật khẩu, Đăng xuất (mở rộng ở SCRUM-148), nên mong đợi "đúng hai mục" đã cũ, cần sửa test case. | Đạt | FR-COM-01, FR-EVT-01 |
| TC-UI-007 | Community | Bảng tin phân trang | Gia đình có hơn 20 bài | 1. Mở Bảng tin. 2. Cuộn tới cuối danh sách. | Tải trang kế tiếp (`page` tăng), không mất bài cũ và không lặp ID. | Gia đình có 22 bài (10 bài seed và 12 bài TEST). Cuộn tới cuối thì app gọi `page=0` rồi `page=1`; thấy đủ 22/22 bài, đúng thứ tự API, không lặp. | Đạt | FR-COM-01 |
| TC-UI-008 | Community | Kéo để làm mới | Gia đình có bài mới từ web | 1. Mở Bảng tin trên mobile. 2. Đăng bài trên web. 3. Kéo xuống làm mới mobile. | Bài mới xuất hiện, nội dung và số liệu khớp web. | Bài mới được đăng qua chính API web gọi (`POST /posts`, frontend web không chạy trong lần thử). Trước khi kéo chưa có, kéo xuống làm mới thì bài hiện ra. | Đạt | FR-COM-01 |
| TC-UI-009 | Community | Xem chi tiết/bình luận | MEMBER A đã xác minh, có bài đăng | 1. Chọn bài. 2. Viết bình luận. 3. Mở lại trên web. | API `POST /posts/{id}/comments` trả 201; bình luận có trên cả hai nền tảng. | `POST /posts/{id}/comments` trả 201; `GET /posts/{id}/comments` có đúng bình luận vừa gửi (đối chiếu qua API thay cho web). | Đạt | FR-COM-02 |
| TC-UI-010 | Community | Reaction và bỏ reaction | MEMBER A đã xác minh, có bài | 1. Chọn Thích. 2. Chọn Yêu thích. 3. Chạm lại Yêu thích. | Mỗi lần chỉ một reaction, bỏ reaction đưa `myReaction` về null; số lượng khớp web. | Thích rồi Yêu thích: API trả `myReaction` = LOVE, LIKE về 0. Chạm lại Yêu thích: `DELETE /reactions` 200, `myReaction` = null, mọi số đếm về 0. | Đạt | FR-COM-02 |
| TC-UI-011 | Community | Tạo bài không ảnh | MEMBER A đã xác minh | 1. Chọn Tạo bài. 2. Nhập nội dung. 3. Bấm Đăng bài. | `POST /posts` trả 201; mở chi tiết bài; web thấy cùng bài. | `POST /posts` trả 201 và app mở Chi tiết bài viết; bài có trong `GET /posts`. | Đạt | FR-COM-01 |
| TC-UI-012 | Community | Chọn ảnh thư viện | Máy có JPG/PNG/WebP <= 5 MB | 1. Tạo bài. 2. Chọn ảnh từ thư viện. 3. Đăng. | `POST /posts/{id}/media` trả 201; hiển thị % tiến trình; ảnh xem được sau khi mở bài bằng JWT. | Ảnh JPG 30 KB và 1 MB: 201, hiện "Đang tải ảnh 1/1: n%", ảnh xem được kèm JWT. Ảnh JPG 3,8 MB: dừng ở 50–100% rồi báo "Không kết nối được máy chủ" (cả Expo Go và APK); backend ghi `ClientAbortException: EOFException`, trong khi cùng tệp tải bằng curl trả 201. Lỗi phía mobile, chưa rõ nguyên nhân. Ngoài ra nhãn tiến trình có lúc hiện sai "Đang tải ảnh 3/2: 100%". | Không đạt | FR-COM-05 |
| TC-UI-013 | Community | Chụp ảnh camera | Điện thoại có camera, đã cấp quyền | 1. Tạo bài. 2. Chụp ảnh. 3. Đăng. | Ảnh gắn vào bài, xem được trên mobile và web. | Chưa chạy được: camera của máy ảo không có hình, không chụp được. Cần điện thoại thật. Hủy chụp thì app quay lại màn Tạo bài, không lỗi. | Chưa chạy | FR-COM-05 |
| TC-UI-014 | Community | Từ chối quyền camera | Chưa cấp quyền camera | 1. Từ chối quyền. 2. Bấm Chụp ảnh. | Có thông báo quyền camera; app không bị crash. | Thu hồi quyền camera, bấm Chụp ảnh, chọn "Don’t allow": app hiện "Ứng dụng cần quyền camera để chụp ảnh. Hãy cấp quyền trong cài đặt.", không crash. | Đạt | FR-COM-05 |
| TC-UI-015 | Community | Tệp không hợp lệ | Có ảnh > 5 MB hoặc HEIC | 1. Chọn ảnh. 2. Quan sát kết quả. | Không tải loại/kích thước không hỗ trợ; hiện lý do và cho chọn ảnh khác. | Chọn PNG 7,6 MB: lỗi "Mỗi ảnh được chọn phải nhỏ hơn hoặc bằng 5 MB." bị ném trong hàm cập nhật state (`CreatePostScreen.tsx:62`, `setAssets(... selected.map(toUploadAsset))`), không vào `catch`. Expo Go: Render Error rồi app trắng màn; APK: app sập (`JavascriptException`, Android đóng app). Chưa thử HEIC. | Không đạt | FR-COM-05 |
| TC-UI-016 | Community | Tải ảnh gián đoạn | Mạng có thể tắt trong lúc upload | 1. Tạo bài kèm hai ảnh. 2. Ngắt mạng lúc tải. 3. Bật lại và bấm tải tiếp. | Hiện lỗi, giữ ID bài; chỉ tải tiếp ảnh thiếu, không tạo trùng bài. | Chạy một phần. Tạm dừng backend và tắt mạng khi đang tải ảnh: app hiện "Không đăng được bài … hãy thử tải tiếp ảnh", nút đổi thành "Tiếp tục tải ảnh", chỉ có 1 bài (không trùng). Chưa xác nhận "chỉ tải tiếp ảnh thiếu": tải tiếp ảnh 3,8 MB vướng lỗi của TC-UI-012; với ảnh nhỏ thì ảnh tải xong trước khi kịp ngắt mạng. | Chưa chạy | FR-COM-05 |
| TC-UI-017 | Events | Danh sách sắp tới/đã qua | Có sự kiện ở cả hai mốc | 1. Mở Sự kiện. 2. Chuyển hai bộ lọc. | Lọc theo `from`/`to` tại thời điểm thực; sắp xếp theo `startAt`, cuộn để tải thêm. | Tab Sắp tới xếp theo `startAt` (20/12 trước 27/12). Sự kiện TEST tới giờ bắt đầu thì tự chuyển từ Sắp tới sang Đã qua. Chưa kiểm cuộn tải thêm vì chỉ có 3 sự kiện. | Đạt | FR-EVT-01 |
| TC-UI-018 | Events | Chi tiết và RSVP | MEMBER A đã xác minh, sự kiện chưa bắt đầu | 1. Mở sự kiện. 2. Chọn Tham dự/Không/Có thể. | `PUT /events/{id}/rsvp` thành công; `myRsvpStatus`, số người và web đồng bộ. | Chọn Tham dự: `PUT /events/{id}/rsvp` 200, "Phản hồi của bạn: Tham dự", "Tham dự: 1", tên người dùng hiện trong danh sách; API trả cùng số liệu. | Đạt | FR-EVT-03 |
| TC-UI-019 | Events | Sự kiện đã bắt đầu | Có sự kiện bắt đầu trong quá khứ | 1. Mở chi tiết. 2. Kiểm tra nút RSVP. | Không cho đổi RSVP; không gửi thao tác mới tới API. | Sau giờ bắt đầu: nút RSVP ẩn, hiện "Sự kiện đã bắt đầu, không thể đổi RSVP."; chạm vào vùng RSVP không gửi `PUT` nào. | Đạt | FR-EVT-03 |
| TC-UI-020 | Events | Người tham dự | Sự kiện có nhiều RSVP | 1. Mở chi tiết. 2. Xem danh sách và tải thêm. | Có tên và trạng thái, không hiện thông tin liên hệ; số liệu khớp web. | Danh sách hiện "Nguyễn Thị Hà — Tham dự", không có email hay số điện thoại. Chưa đủ tiền điều kiện "nhiều RSVP" nên chưa kiểm tải thêm. | Chưa chạy | FR-EVT-03 |
| TC-UI-021 | Events | Gallery sự kiện | Sự kiện có ảnh | 1. Mở chi tiết. 2. Xem gallery. 3. Tải thêm ảnh nếu có. | Chỉ hiển thị ảnh được phép xem qua `GET /media/{id}/content` kèm JWT. | Thêm một ảnh vào sự kiện TEST: ảnh hiện trong "Thư viện ảnh sự kiện", tải qua `GET /media/{id}/content` kèm JWT (200). | Đạt | FR-EVT-04 |
| TC-UI-022 | Notifications | Chuông và số chưa đọc | Có thông báo chưa đọc | 1. Vào app. 2. Quan sát chuông. 3. Mở danh sách. 4. Đánh dấu một thông báo đã đọc. | Số chưa đọc từ `meta.total` giảm, dấu đỏ thay đổi, web cùng trạng thái. | Chuông hiện "6 chưa đọc"; đánh dấu một thông báo đã đọc: `PATCH /notifications/{id}` 200, chuông còn 5. | Đạt | FR-EVT-05 |
| TC-UI-023 | Notifications | Nhắc sự kiện trong app | Có `EVENT_REMINDER_24H/1H` | 1. Mở chuông. 2. Chọn thông báo sự kiện. | Hiện nội dung nhắc và mở chi tiết sự kiện; không có push notification ngoài app. | Trả lời Tham dự sự kiện sắp diễn ra thì sau khoảng 20 giây có `EVENT_REMINDER_24H` và `EVENT_REMINDER_1H`; "Xem nội dung liên quan" mở đúng Chi tiết sự kiện. Không có push notification ngoài app. | Đạt | FR-EVT-05 |
| TC-UI-024 | Mobile | Trạng thái mạng | Có thể tắt mạng điện thoại | 1. Vào từng màn khi offline. 2. Bật lại mạng. 3. Bấm Thử lại hoặc kéo làm mới. | Có trạng thái lỗi, retry; không crash, không trắng màn. | Tắt mạng: Bảng tin, Sự kiện giữ dữ liệu đã tải; Thông báo gia đình và Thành viên hiện "Không kết nối được máy chủ…" nhưng không có nút Thử lại hay kéo làm mới. Bật mạng lại (Bảng tin tải được) mà hai màn này vẫn kẹt ở lỗi, kể cả khi vào lại màn. Không crash. | Không đạt | NFR-01 |
| TC-UI-025 | Mobile | Màn hình nhỏ Android/iOS | Android/iPhone màn nhỏ, chiều rộng khoảng 320–360 px | 1. Mở lần lượt Bảng tin, Tạo bài, Chi tiết bài, Sự kiện, Thông báo. 2. Mở bàn phím và cuộn. | Không tràn ngang; nút, ô nhập, ảnh và phần RSVP thao tác được. | Android 13, chiều rộng 360 dp: Bảng tin, Tạo bài (mở bàn phím), Chi tiết bài, Sự kiện, Chi tiết sự kiện, Thông báo không có phần tử tràn ngang. Chưa thử 320 dp và iPhone. | Đạt | NFR-01 |

## Chuẩn bị chạy test

1. Chạy backend và PostgreSQL với dữ liệu giả; có MEMBER A đã xác minh, gia đình A/B, bài viết và sự kiện thử nghiệm.
2. Trên điện thoại thật và backend cùng Wi-Fi: đặt `EXPO_PUBLIC_API_BASE_URL` bằng địa chỉ LAN của máy chạy backend (xem `mobile/README.md`).
3. Chạy `cd mobile`, `npm install`, `npm start`. Thử Android và iOS (chụp ảnh camera trên thiết bị thật; iOS Simulator không có camera thật).
4. Đăng nhập cùng tài khoản trên mobile và web; đối chiếu ID bài, nội dung, comment/reaction, RSVP, ảnh, số thông báo chưa đọc.
5. Khi test hoàn tất, người chạy điền cột **Kết quả thực tế** và đổi **Trạng thái**; test lỗi tạo Bug theo Test Plan.

## Kết quả kiểm tra mã nguồn

- `npm run typecheck`: **đạt**.
- `npm run lint`: **đạt**.
- `npm run format:check`: **đạt**.
- `npx expo config --type public`: **đạt** (cấu hình Expo đọc được).
- `npx expo export --platform android`: **đạt** (Metro tạo JS bundle Android).
- `npx expo export --platform ios`: **đạt** (Metro tạo JS bundle iOS).
- `npx expo install --check`: chưa xác minh được do proxy hết thời gian chờ; `expo-image-picker@58.0.10` đã cài đúng phiên bản tài liệu Expo SDK 58.
- Chưa chạy ứng dụng trên thiết bị Android/iOS, chưa kiểm chứng dữ liệu với web qua backend sống.
- Không thêm `expo-notifications`; nhắc sự kiện chỉ sử dụng màn Thông báo trong ứng dụng.

## Kết quả chạy 02/12/2026

- **Bản mã:** `develop`. Backend chạy bằng Docker, dữ liệu seed của `docker/seed-demo.ps1`, tài khoản MEMBER `ha@demo.familyconnect.vn`.
- **Thiết bị:** máy ảo Android 13 (Pixel_4). Phần lớn ca chạy bằng Expo Go SDK 58; chạy lại trên APK preview build EAS (đăng nhập, ảnh bảng tin, tải ảnh 1 MB và 3,8 MB, chọn ảnh quá 5 MB).
- **Dữ liệu thử thêm:** 12 bài và 1 sự kiện có tiền tố "TEST" (để đủ tiền điều kiện TC-UI-007, 019, 023), ảnh JPG/PNG giả tạo bằng script; đã xóa sau khi chạy.
- **Đối chiếu "web":** frontend web không chạy trong lần thử; các bước "khớp web" được đối chiếu qua chính API mà web gọi.
- **Lỗi cần tạo Bug trên Jira (test-plan mục 5):**
  - `[Community] Chọn ảnh quá 5 MB làm sập app` (TC-UI-015, Major): lỗi ném trong `setAssets` tại `mobile/src/screens/CreatePostScreen.tsx:62`, nằm ngoài `try/catch`.
  - `[Community] Ảnh khoảng 3,8 MB tải lên thất bại trên Android` (TC-UI-012, Major): backend nhận `ClientAbortException`; curl cùng tệp thì 201; cần thử trên điện thoại thật và tìm nguyên nhân.
  - `[Mobile] Màn Thành viên, Thông báo gia đình không thử lại được sau khi mất mạng` (TC-UI-024, Minor).
  - `[Community] Nhãn tiến trình tải ảnh hiện "3/2"` (TC-UI-012, Minor).
- **Cần sửa test case:** TC-UI-006 (mong đợi "đúng hai mục" đã cũ sau SCRUM-148).
