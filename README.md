# Điều phối đơn hàng

Website tiếng Việt dùng Cloudflare Workers, D1 và TypeScript. Admin phân công và theo dõi toàn bộ đơn. Mỗi tài khoản nhân viên xem và cập nhật tiến độ, trạng thái, nội dung và vướng mắc của phần đơn được giao. Hệ thống lưu nhật ký truy cập, các phiên nhập Excel, lịch sử sửa từng dòng và phiên bản chốt báo cáo tuần.

## Chạy thử trên máy tính

1. Cài Node.js 24 LTS. Giải nén và mở PowerShell trong thư mục chứa `package.json`.
2. Chạy tuần tự.

   ```powershell
   npm ci
   npm run migrate
   npm run dev
   ```

3. Mở `http://localhost:8787`. Đăng nhập bằng mã hoặc email trong danh mục anh đã cung cấp. Admin dùng `ADMIN` hoặc `admin@pvcfc.com.vn`. Nhân viên dùng `NV01`–`NV10` hoặc `nv01@pvcfc.com.vn`–`nv10@pvcfc.com.vn`.
4. Website yêu cầu mỗi tài khoản đặt mật khẩu riêng dài ít nhất 14 ký tự trong lần đăng nhập đầu. Sau khi đổi, đăng nhập lại bằng mật khẩu mới. Admin có thể chỉnh thông tin tài khoản và cấp lại mật khẩu khởi tạo trong mục **Tài khoản**.

Migration `0002_seed_accounts.sql` tạo 11 tài khoản với mật khẩu mặc định theo danh mục đã cung cấp. Migration chứa giá trị băm và salt của từng tài khoản. Lệnh migration có thể chạy lại mà không ghi đè tài khoản hoặc mật khẩu đã thay đổi. Người dùng có thể đăng nhập ngay ở trang chủ sau khi migrations chạy xong.

## Nhập Excel nghiệp vụ

Chọn **Nhập Excel** rồi tải tệp gốc. Mẫu Ban Thương mại tự chọn **Chi tiết ĐH**, tiêu đề dòng 6. Kiểm tra cột, kết quả từng dòng và danh sách lỗi trước khi xác nhận ghi. Các sheet tổng hợp, kế hoạch năm và quy tắc báo cáo được dùng làm ngữ cảnh. Nguồn nhập mặc định là bảng chi tiết nghiệp vụ.

| Trường trên website | Nguồn Excel |
|---|---|
| Số đơn | T nếu có dạng mã, nếu thiếu dùng C, sau đó dùng số YCMS khi cả hai cột chứa diễn giải hoặc không có mã |
| Tên đơn | U, khi trống dùng D |
| Phần, YCMS, năm KHMS, STT | V, I, BG, A |
| Giai đoạn | AA |
| Nội dung cập nhật ban đầu | AC, tức báo cáo tuần 22 |
| Hạn cần theo dõi | AY nếu có ngày, khi trống dùng M. Mốc tháng, quý hoặc BDTT giữ trong chi tiết nguồn |
| Người thực hiện gốc, đơn vị | P và Q, lần lượt dùng N hoặc G khi Q trống |
| Loại, số hợp đồng, nhà cung cấp | R, AL, AN |
| Dữ liệu đối chiếu | Toàn bộ giá trị có nội dung ở dòng nguồn, gồm cả tuần 20 (AB) |

Mỗi dòng nghiệp vụ là một phần/dòng theo dõi. Khóa nhập mẫu ghép số đơn, số phần, YCMS, năm KHMS, STT và mã kỹ thuật. Những dòng trùng cả tổ hợp này sử dụng thêm số dòng Excel để giữ riêng. Với các dòng đó, giữ nguyên vị trí khi nhập cập nhật. Mẫu Excel khác có thể ghép cột thủ công. Với mẫu khác, khóa là số đơn hoặc tổ hợp số đơn, phần và năm khi có phần.

Giai đoạn Excel giữ nguyên. Giai đoạn trống hoặc 0 đi vào **Chưa triển khai**, 7 vào **Đã hủy**, 12 vào **Chờ xử lý**, các giai đoạn nghiệp vụ còn lại vào **Đang triển khai**. Admin rà soát và điều chỉnh nếu nghiệp vụ yêu cầu cách hiểu khác. Trạng thái **Hoàn thành** yêu cầu 100%. Giá trị tiến độ trống được hiển thị bằng dấu gạch ngang.

Tên ở cột P chỉ phục vụ đối chiếu vì tập tin có tên viết tắt và tài khoản mẫu không tương ứng với nhân sự trong Excel. Admin phân công trong **Quản lý đơn hàng**. Mẫu chung hỗ trợ nhập cột mã phụ trách nếu tài khoản tương ứng đã hoạt động.

File mẫu đã được nhập thử với 347 dòng. Hai dòng thiếu tên được giữ lại với nhãn cần bổ sung. Có 75 dòng dùng mốc dạng tháng, quý, năm hoặc diễn giải, nên để trống hạn dạng ngày và giữ nguyên giá trị nguồn để đối chiếu.

Mặc định chỉ thêm dòng mới. Chế độ cập nhật theo khóa yêu cầu xem giá trị thay đổi trước khi ghi. Giữ nguyên các cột tạo khóa khi nhập cập nhật. Đổi thành phần khóa sẽ tạo một dòng mới. Các lô đã ghi giữ kết quả khi phiên bị gián đoạn. Có thể mở lại phiên đã xem trước đầy đủ để tiếp tục. Nếu phiên xem trước chưa đủ dòng và tab cũ đã đóng, tạo phiên mới. Hạn mức là 8 MB cho tệp nén, 48 MB khi giải nén và 5.000 dòng nghiệp vụ mỗi sheet. Bộ đọc sử dụng dữ liệu ô đã lưu trong XLSX. Nếu tệp có công thức chưa có kết quả lưu, mở Excel, tính lại và lưu trước khi nhập.

## Đọc dashboard và chốt báo cáo

- Dashboard hiển thị số phần theo trạng thái và người phụ trách, đơn sắp đến hạn hoặc quá hạn. Hạn giao được tính theo ngày tại Việt Nam. Đơn còn mở được đánh dấu quá hạn sau khi ngày hạn đã kết thúc.
- Online là ước tính theo người dùng có ít nhất một phiên hợp lệ hoạt động trong 5 phút qua. Khi trang hiển thị, nhịp kiểm tra chạy mỗi 2 phút.
- Tuần bắt đầu thứ Hai lúc 00:00 theo giờ Việt Nam. Đơn mới ghi nhận được tính từ lúc tạo hoặc nhập lên website. “Có cập nhật” tính từ phiên bản thứ hai. “Hoàn thành trong tuần” cần có chuyển trạng thái trong kỳ và vẫn hoàn thành ở cuối kỳ. Tồn, quá hạn và vướng mắc sử dụng dữ liệu cuối kỳ. Các chỉ số có thể chồng nhau.
- Báo cáo hiện tại có chế độ nháp. Với kỳ đã kết thúc và có lịch sử, Admin chốt và xuất Excel gồm **Tổng hợp** và **Chi tiết**. Chốt lại cần lý do và giữ các phiên bản cũ. Có thể điều chỉnh một dòng mỗi lần chốt lại, gồm người phụ trách, trạng thái, tiến độ, hạn, vướng mắc và cờ hoàn thành trong tuần.
- Các cột báo cáo tuần trong Excel cũ là dữ liệu đối chiếu. Hệ thống dựng số liệu theo lịch sử kể từ lần nhập đầu tiên. Bản chốt được lưu cố định. Các điều chỉnh báo cáo chỉ áp dụng cho phiên bản mới. Lịch sử đơn hàng vẫn phản ánh dữ liệu tác nghiệp.

## Triển khai bản riêng trên Cloudflare

Bản này dùng Worker `theodoidonhangbantm-dangnhap` và cơ sở dữ liệu D1 `quan-ly-don-hang-dang-nhap`. Tạo Worker mới và để Wrangler tìm hoặc tạo D1 theo tên cấu hình. Giữ cơ sở dữ liệu này riêng với bản v2 vì bản cũ sử dụng cấu hình xác thực khác. Dữ liệu nghiệp vụ từ bản cũ có thể nhập lại qua Excel sau khi đăng nhập.

1. Với GitHub, đưa nội dung gói lên thư mục gốc của repo hoặc nhánh dùng cho Worker mới. Trong **Workers Builds**, dùng **Deploy command** `npx wrangler deploy`. Có thể để trống **Build command** vì Wrangler chạy lệnh build từ `wrangler.jsonc`.
2. Với dòng lệnh trên máy, chạy `npm ci`, `npx wrangler login` và `npm run deploy`.
3. Sau lần deploy đầu, chạy `npm run migrate:remote` từ thư mục dự án để tạo bảng và nạp tài khoản mẫu. Sau đó mở URL mới do Cloudflare cung cấp và đăng nhập tại trang chủ.

Mật khẩu mặc định trong danh mục ngắn và dễ đoán. Nếu chạy trên Cloudflare, nên giới hạn người có thể truy cập bằng Cloudflare Access trước khi nạp tài khoản mẫu. Mỗi người đổi mật khẩu trước khi dùng chức năng nghiệp vụ. Nhập dữ liệu thật sau khi tài khoản đã được bàn giao và đổi mật khẩu.

[Nguồn Cloudflare về tự cấp phát tài nguyên](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/) · [Cấu hình Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/)
