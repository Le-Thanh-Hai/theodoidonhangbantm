# Điều phối đơn hàng

Website tiếng Việt dùng Cloudflare Workers, D1 và TypeScript. Admin phân công và theo dõi toàn bộ đơn. Mỗi tài khoản nhân viên xem và cập nhật tiến độ, trạng thái, nội dung và vướng mắc của phần đơn được giao. Hệ thống lưu nhật ký truy cập, các phiên nhập Excel, lịch sử sửa từng dòng và phiên bản chốt báo cáo tuần.

## Chạy thử trên máy tính

1. Cài Node.js 24 LTS. Giải nén và mở PowerShell trong thư mục có tệp `package.json`.
2. Chạy các lệnh sau.

   ```powershell
   npm ci
   node scripts/local-secrets.mjs
   npm run migrate
   npm run dev
   ```

3. Mở `http://localhost:8787/setup-admin`. Mở tệp `.dev.vars` trên máy, sao chép giá trị của `SETUP_TOKEN`, nhập cùng email và mật khẩu Admin do anh tự chọn. Dùng ít nhất 14 ký tự.
4. Đăng nhập và mở **Tài khoản**. Chọn **Tạo tài khoản mẫu** để cấp NV01–NV10 theo họ tên trong Word. Có thể cấp từng tài khoản và nhập email thật ngay từ đầu. Email mẫu dùng miền `example.com`. Mỗi mật khẩu khởi tạo được tạo riêng, hiển thị một lần và phải đổi ở lần đăng nhập đầu. Tài khoản hiện tại và mật khẩu Word không được đưa vào gói mã nguồn.
5. Chạy `npm run check` để kiểm tra TypeScript. Dữ liệu chạy thử nằm trong `.wrangler/`.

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

## Đưa lên Worker theodoidonhangbantm qua GitHub

1. Giải nén và đưa các tệp vào thư mục gốc của repo đã kết nối với Worker **theodoidonhangbantm**. Kiểm tra `package.json`, `wrangler.jsonc`, `public/`, `src/` và `migrations/` cùng nằm ở thư mục gốc đã chọn trong Workers Builds.
2. Trong Cloudflare, mở **Workers & Pages → theodoidonhangbantm → Settings → Builds**. Để trống mục **Build command** vì Wrangler chạy `npm run build` từ cấu hình dự án. Đặt **Deploy command** là `npx wrangler deploy`. Sau đó commit nguồn lên nhánh đã kết nối hoặc chạy lại build.
3. Cấu hình dùng binding `DB` với D1 tên `quan-ly-don-hang`. Wrangler hỗ trợ tự tìm hoặc cấp phát D1 theo cấu hình không chứa ID. Nếu build báo thiếu quyền cấp phát, hãy xác nhận tài khoản Cloudflare chứa Worker và D1. Nếu đã có D1 chứa dữ liệu cần giữ, kiểm tra UUID trong **Storage & databases → D1** và khai báo UUID thật trong `d1_databases[0].database_id` trước khi deploy. Giữ `database_name` đúng tên D1 đó.
4. Sau deploy đầu tiên, tạo bảng bằng migration từ PowerShell ở thư mục dự án. Lệnh dưới dùng D1 tên `quan-ly-don-hang`. Nếu đã khai báo D1 khác tên, truyền tên D1 thật cho lệnh migration, ví dụ `npx wrangler d1 migrations apply TEN_D1 --remote`.

   ```powershell
   npm ci
   npx wrangler login
   npm run migrate:remote
   ```

   Nếu D1 đã tồn tại, có thể chạy bước migration trước khi GitHub triển khai. Wrangler ghi nhận các migration đã áp dụng nên chạy lại sẽ chỉ áp dụng các migration còn thiếu.

5. Trong **Settings → Variables and Secrets**, thêm hai biến kiểu **Secret** là `SETUP_TOKEN` và `PASSWORD_PEPPER`. Tạo hai giá trị riêng, ngẫu nhiên và có ít nhất 32 ký tự. Có thể dùng `node scripts/local-secrets.mjs .env.production-secrets` để tạo tệp riêng trên máy. Giữ tệp này ngoài GitHub. Nếu nâng cấp hệ thống đang dùng, giữ nguyên `PASSWORD_PEPPER` hiện tại để mật khẩu tiếp tục xác thực được.
6. Mở URL Worker đang hoạt động, thêm `/setup-admin`, nhập khóa `SETUP_TOKEN` và đặt mật khẩu Admin. Sau khi tạo Admin, có thể xóa riêng `SETUP_TOKEN` khỏi Worker. Nếu đã có Admin, mở thẳng trang đăng nhập.
7. Kiểm tra đăng nhập, tạo tài khoản mẫu và thử nhập vài dòng. Có thể sao lưu bằng D1 Time Travel hoặc `npx wrangler d1 export DB --remote --output backup.sql`. Lưu bản sao ở kho nội bộ.

### Triển khai bằng Wrangler trên máy

Chạy `npm ci`, `npx wrangler login`, sau đó `npm run deploy`. Tiếp tục chạy migration và đặt secrets như trên. Khi có sẵn tệp secrets riêng trên máy, có thể triển khai và nạp hai secret cùng lúc bằng `npm run deploy -- --secrets-file .env.production-secrets`.

[Nguồn Cloudflare về tự cấp phát tài nguyên](https://developers.cloudflare.com/changelog/post/2025-10-24-automatic-resource-provisioning/) · [Cấu hình Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) · [D1 migrations](https://developers.cloudflare.com/d1/reference/migrations/) · [Workers secrets](https://developers.cloudflare.com/workers/configuration/secrets/)
