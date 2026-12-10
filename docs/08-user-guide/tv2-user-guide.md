# TÀI LIỆU HƯỚNG DẪN SỬ DỤNG HỆ THỐNG FAMILYCONNECT (PHIÊN BẢN WEB)

## 1. Phân quyền người dùng trên Web

* **Quản trị viên hệ thống / Quản trị viên chi họ (`SYSTEM_ADMIN` / `BRANCH_ADMIN`):** Quản lý toàn bộ dữ liệu dòng họ, thêm/sửa/xóa thành viên, thiết lập quan hệ gia phả, quản lý kho di sản (lịch sử dòng họ, thư viện ảnh, kho lưu trữ số), xem thống kê và xuất báo cáo.
* **Thành viên dòng họ (`MEMBER`):** Tra cứu cây gia phả, sử dụng công cụ tra cứu xưng hô trực tuyến, tìm kiếm danh bạ và xem thông tin di sản, tổng quan dòng họ.

---

## 2. Hướng dẫn thao tác các chức năng chính (Giao diện Web)

### 2.1. Phân hệ Gia phả (Genealogy)

#### 2.1.1. Quản lý danh sách thành viên và thiết lập quan hệ

1. Trên thanh menu bên trái, chọn mục **Thành viên** (thuộc nhóm *Gia phả*).
2. Tại màn hình quản lý thành viên:
   * **Tìm kiếm thành viên:** Nhập tên vào ô *"Tìm theo họ tên"* và bấm nút **Tìm** để tra cứu nhanh thông tin cá nhân của thành viên.
   * **Thêm thành viên mới:** Bấm nút **Thêm thành viên** ở góc trên bên phải để mở biểu mẫu nhập thông tin chi tiết (họ tên, năm sinh, quê quán, trạng thái...).
   * **Thao tác trên từng thành viên:** Mỗi dòng thành viên đi kèm các nút chức năng quản trị:
     * **Sửa:** Cập nhật thông tin của thành viên **chưa có tài khoản** (tổ tiên, trẻ nhỏ). Hồ sơ đã gắn tài khoản chỉ chính chủ tự sửa qua **Hồ sơ cá nhân** → **Chỉnh sửa hồ sơ** (BR-GEN-20); Trưởng chi, Trưởng họ không sửa được thông tin cá nhân của người khác.
     * **Thêm cha/mẹ:** Thiết lập liên kết huyết thống thế hệ trước cho thành viên đó.
     * **Thêm vợ/chồng:** Thiết lập quan hệ hôn nhân gia đình.

![Màn hình quản lý danh sách thành viên](images/01_thanh_vien.png)

#### 2.1.2. Xem và tương tác với Cây gia phả trực quan

1. Trên thanh menu bên trái, chọn mục **Cây gia phả**.
2. Hệ thống hiển thị sơ đồ phả hệ trực quan theo từng nhánh và thế hệ:
   * **Điều hướng sơ đồ:** Dùng chuột kéo thả để di chuyển vùng nhìn, lăn con lăn chuột hoặc dùng cụm nút điều khiển góc dưới bên trái (`+`, `-`, đặt lại) để phóng to/thu nhỏ toàn cảnh cây gia phả.
   * **Xem chi tiết thành viên:** Nhấp chuột vào thẻ của bất kỳ thành viên nào trên cây để xem thông tin tiểu sử và các mối quan hệ liên quan.

![Màn hình sơ đồ Cây gia phả trực quan](images/02_cay_gia_pha.png)

#### 2.1.3. Công cụ tra cứu xưng hô trực tuyến

1. Trên thanh menu bên trái, chọn mục **Tra cứu xưng hô**.
2. Chọn **Người A** và **Người B** từ danh sách thả xuống.
3. Bấm nút **Tra quan hệ**:
   * Hệ thống tự động phân tích đường nối huyết thống/hôn nhân trên cây gia phả và hiển thị kết quả cách xưng hô chuẩn xác giữa hai người (ví dụ: *Nguyễn Văn A là cha của Nguyễn Minh C*) kèm sơ đồ chuỗi quan hệ và hướng dẫn cách gọi/xưng tương ứng.

![Màn hình công cụ Tra cứu xưng hô](images/03_tra_cuu_xung_ho.png)

#### 2.1.4. Thông tin dòng họ, chi họ và xóa hồ sơ

Mục 1 đến 3 làm ở trang **Trưởng chi**, chỉ Trưởng họ và Quản trị viên hệ thống dùng được. Mục 4 dành cho người quản lý hồ sơ đó (Trưởng chi trong phạm vi chi mình, Trưởng họ, Quản trị viên).

1. **Sửa tên, mô tả dòng họ:** vào nhóm *Quản lý* → **Trưởng chi**. Thẻ **Dòng họ** ở đầu trang hiện tên và mô tả; bấm **Sửa thông tin**, sửa rồi lưu. Tên dòng họ bắt buộc, tối đa 150 ký tự.
2. **Xóa dòng họ (chỉ Quản trị viên hệ thống):** cũng trên thẻ **Dòng họ**, bấm nút **⋯** → **Xóa dòng họ** → xác nhận. Dòng họ còn thành viên thì hệ thống từ chối (`GEN_001`); xóa xong, ô chọn gia đình tự bỏ chọn.
3. **Xóa chi:** ở danh sách chi trên cùng trang, bấm **⋯** cạnh chi → **Xóa chi** → xác nhận. Chi còn thành viên hoặc còn chi con thì không xóa được (`GEN_002`); chuyển thành viên, xóa chi con trước.
4. **Xóa hồ sơ thành viên:** mở hồ sơ của người đó (từ **Thành viên** hoặc bấm vào ô trên **Cây gia phả**), bấm **⋯** ở đầu trang → **Xóa hồ sơ** → xác nhận. Nút chỉ hiện với người có quyền quản lý hồ sơ. Hồ sơ còn quan hệ cha-mẹ-con hoặc hôn nhân thì không xóa được (`GEN_004`): gỡ các quan hệ đó trước. Xóa xong, hệ thống quay về cây gia phả.


---

### 2.2. Phân hệ Kho di sản (Heritage)

#### 2.2.1. Quản lý Lịch sử dòng họ, Người tiêu biểu và Câu chuyện gia đình

1. Trên thanh menu bên trái, chọn mục **Lịch sử dòng họ** (thuộc nhóm *Kho di sản*).
2. Tại giao diện **Lịch sử dòng họ**, người dùng có thể theo dõi:
   * **Tư liệu lịch sử:** Các bài viết ghi chép lịch sử hình thành và phát triển của dòng họ (có thể lọc theo danh mục).
   * **Câu chuyện gia đình:** Các giai thoại, ký ức truyền thống được lưu truyền qua các thế hệ.

![Màn hình Lịch sử dòng họ trong Kho di sản](images/04_lich_su_dong_ho_1.png)

3. **Viết câu chuyện gia đình mới:**
   * Bấm nút **Viết câu chuyện** ở góc trên bên phải.
   * Nhập **Tiêu đề**, chọn **Thành viên liên quan** (nếu có) và nhập **Nội dung câu chuyện**, sau đó bấm **Đăng câu chuyện** để lưu lên hệ thống.

![Biểu mẫu Viết câu chuyện gia đình](images/04_lich_su_dong_ho_2.png)

4. **Quản lý danh sách Người tiêu biểu:**
   * Bấm nút **Người tiêu biểu** ở góc trên bên phải để mở trang quản lý các nhân vật có công trạng, đóng góp nổi bật cho dòng họ và đất nước.
   * Bấm **+ Thêm người tiêu biểu**; trong hộp thoại, chọn **Thành viên**, nhập **Thành tích** và **Thứ tự hiển thị** (số nhỏ hiện trước), bấm **Thêm** để ghi danh.
   * Muốn cập nhật, bấm **⋯** trên thẻ người đó rồi chọn **Sửa thành tích và thứ tự** hoặc **Bỏ khỏi danh sách**.

![Màn hình quản lý Người tiêu biểu](images/04_lich_su_dong_ho_3.png)

#### 2.2.2. Thư viện ảnh dòng họ

1. Trên thanh menu bên trái, chọn mục **Thư viện ảnh**.
2. **Tải ảnh mới lên thư viện:**
   * Bấm **+ Thêm ảnh** để mở hộp thoại **Thêm ảnh vào thư viện**.
   * Bấm **Chọn ảnh** để chọn tệp hình ảnh từ máy tính, nhập **Chú thích** mô tả cho bức ảnh rồi bấm **Tải ảnh lên**.
3. Các hình ảnh đã đăng tải sẽ hiển thị trong mục **Thư viện ảnh** bên dưới để toàn thể thành viên cùng xem và lưu giữ kỷ niệm.
4. **Xóa ảnh (Trưởng chi, Trưởng họ, Quản trị viên):** bấm vào ảnh để mở khung xem lớn, bấm **Xóa ảnh**, rồi bấm **Xóa ảnh** lần nữa ở dòng xác nhận. Ảnh đang gắn với một tài liệu trong **Kho lưu trữ số** thì không xóa được; gỡ ảnh khỏi tài liệu trước.

![Màn hình Thư viện ảnh dòng họ](images/05_thu_vien_anh.png)

#### 2.2.3. Kho lưu trữ số (Tài liệu, sắc phong, gia phả cổ)

1. Trên thanh menu bên trái, chọn mục **Kho lưu trữ số**.
2. Tại đây lưu trữ các tệp tài liệu quan trọng của dòng họ (bản scan gia phả cổ, sắc phong, văn bia, di chúc...).
3. Người dùng có thể **Lọc danh mục** ở góc phải để tìm nhanh loại tài liệu cần xem và bấm nút **Tải xuống** trên từng mục để lưu tài liệu về máy.

![Màn hình Kho lưu trữ số](images/06_kho_luu_tru_so.png)

---

### 2.3. Phân hệ Cộng đồng & Báo cáo (Community & Reports)

#### 2.3.1. Danh bạ thành viên

1. Trên thanh menu bên trái, chọn mục **Danh bạ**.
2. Xem họ tên, quan hệ với bạn (ví dụ "dượng", "anh họ (bên nội)"), năm sinh, thế hệ, nghề nghiệp và tỉnh/thành đang sống của các thành viên. Danh bạ **không** hiện số điện thoại và địa chỉ chi tiết (quyền riêng tư, `privacy.md`); với trẻ dưới 16 tuổi chỉ hiện họ tên, quan hệ, năm sinh. Bấm vào một người để mở **trang cá nhân** của người đó.
3. Có thể lọc danh sách theo **Từ khóa tìm kiếm**, **Nghề nghiệp**, **Tỉnh/thành đang ở** hoặc **Thế hệ**, sau đó bấm **Tìm thành viên**. Quản trị viên có thể bấm **Xuất CSV** để tải danh bạ ra tệp bảng tính.

![Màn hình Danh bạ thành viên](images/07_danh_ba.png)

#### 2.3.2. Trang Tổng quan hệ thống

1. Trên thanh menu bên trái, chọn mục **Tổng quan**.
2. Màn hình hiển thị nhanh bốn chỉ số: **Sự kiện sắp tới**, **Thông báo chưa đọc**, **Bài đăng mới** và **Câu chuyện**, cùng khối **Tra cứu cách xưng hô**, khối **Cây gia phả** thu nhỏ, **Thành viên mới thêm** và **Sự kiện & ngày giỗ sắp tới**.

![Màn hình Tổng quan hệ thống](images/08_tong_quan.png)

#### 2.3.3. Thống kê nhân khẩu dòng họ

1. Trên thanh menu bên trái, chọn mục **Thống kê**.
2. Hệ thống trực quan hóa dữ liệu dòng họ thông qua các thẻ số liệu và biểu đồ:
   * Thẻ số liệu: **Tổng thành viên**, **Số đời**, **Bài đăng tuần gần nhất**, **Sự kiện sắp tới**.
   * Thẻ **Thành viên**: **Thành viên theo thế hệ** và **Thành viên theo độ tuổi** (biểu đồ cột), **Nghề nghiệp**, **Nơi ở** và **Cơ cấu giới tính**. Thẻ **Hoạt động**: **Bài đăng theo tuần** (8 tuần gần nhất) và **Sự kiện sắp tới**.
   * Ô **Chi họ** ở góc trên lọc theo chi; nút **Xuất CSV thành viên** tải danh sách về máy.

![Màn hình Thống kê nhân khẩu dòng họ](images/08_thong_ke.png)

#### 2.3.4. Xuất báo cáo gia phả

1. Trên thanh menu bên trái, chọn mục **Báo cáo**.
2. Chọn nhanh khoảng thời gian (**7 ngày**, **30 ngày**, **90 ngày**, **Năm nay**) hoặc nhập **Từ ngày**, **Đến ngày**; chọn **Chi họ** và **Loại báo cáo** (Gia phả, Hoạt động cộng đồng, Sự kiện). Mục **Thống kê** và **Báo cáo** chỉ hiện với Trưởng chi, Trưởng họ và Quản trị hệ thống.
3. Bấm **Xem trước PDF** để xem báo cáo ngay trong khung **Xem trước báo cáo**, rồi bấm **Tải PDF** để tải tệp về máy.

![Màn hình Xuất và xem trước Báo cáo](images/09_bao_cao.png)

---

## 3. Bảng tổng hợp lỗi thường gặp và cách xử lý

| STT | Mã lỗi / Thông báo hiển thị | Nguyên nhân | Cách khắc phục |
| :--- | :--- | :--- | :--- |
| 1 | **Không có quyền truy cập** (`403`, `PERM_001`) | Tài khoản đang đăng nhập thuộc nhóm quyền `MEMBER` nhưng cố truy cập vào chức năng quản trị hoặc chỉnh sửa dữ liệu. | Liên hệ `SYSTEM_ADMIN` hoặc `BRANCH_ADMIN` để được cấp quyền phù hợp nếu cần thao tác quản trị. |
| 2 | **Phiên đăng nhập hết hạn** (`401 Unauthorized`) | Người dùng không thao tác trên hệ thống trong thời gian dài khiến mã xác thực (Token) hết hiệu lực. | Tải lại trang (nhấn `F5`) và tiến hành đăng nhập lại vào hệ thống. |
| 3 | **Đã đủ cha và mẹ ruột** (`GEN_005`) | Thành viên đã có cha ruột (hoặc mẹ ruột) mà vẫn thêm người cùng vai trò. | Kiểm tra lại; nếu là cha/mẹ nuôi hoặc kế thì chọn loại **nuôi** hoặc **kế**. |
| 4 | **Quan hệ tạo vòng lặp tổ tiên** (`GEN_006`) | Chọn người là con cháu của thành viên làm cha/mẹ của chính thành viên đó. | Kiểm tra lại đúng người thuộc thế hệ trước. |
| 5 | **Cha/mẹ phải sinh trước con** (`GEN_007`) | Ngày sinh của cha/mẹ sau hoặc trùng ngày sinh của con. | Sửa lại ngày sinh hoặc chọn đúng người. |
| 6 | **Không được kết hôn giữa người thân** (`GEN_010`) | Kết hôn giữa người trực hệ hoặc anh chị em ruột; hoặc gán người đang hay đã từng là vợ/chồng làm cha/mẹ của nhau. | Kiểm tra lại người được chọn. |
| 7 | **Không thể xóa thành viên** (`GEN_004`) | Thành viên đang có ràng buộc dữ liệu trên cây gia phả (đang là cha/mẹ hoặc vợ/chồng của thành viên khác). | Gỡ bỏ các liên kết quan hệ (con cái, vợ/chồng) liên quan đến thành viên này trước khi thực hiện xóa. |
| 8 | **Không tìm thấy cách xưng hô giữa hai người** | Hai thành viên được chọn chưa được nối liên kết huyết thống hoặc hôn nhân trên cây gia phả (cây bị đứt nhánh). | Vào mục **Thành viên**, kiểm tra và bổ sung đầy đủ liên kết cha/mẹ cho cả hai nhánh để nối liền cây phả hệ. |
| 9 | **Lỗi tải lên hình ảnh / tài liệu** (`FILE_001` quá dung lượng, `FILE_002` sai định dạng) | Ảnh chỉ nhận `.jpg`, `.png`, `.webp` tối đa 5 MB; tệp `.pdf` tối đa 10 MB và chỉ tải được ở **Kho lưu trữ số**. | Nén giảm dung lượng tệp hoặc chuyển đổi sang định dạng chuẩn trước khi tải lên lại. |
| 10 | **Dữ liệu không hiển thị hoặc tải chậm** | Kết nối mạng không ổn định hoặc bộ lọc tìm kiếm đang áp dụng điều kiện quá hẹp. | Kiểm tra kết nối Internet, đặt lại các điều kiện lọc và nhấn `F5` để làm mới dữ liệu trang. |