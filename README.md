# Sổ Chi Tiêu — Quản lý tài chính cá nhân

Ứng dụng web chạy **100% cục bộ trên trình duyệt** (local-first, lưu bằng IndexedDB qua Dexie). Không có backend, không đăng nhập, không telemetry và không gửi dữ liệu sao kê ra ngoài thiết bị.

## Bắt đầu trong vài phút

1. Chọn **Thêm giao dịch** để tạo ví đầu tiên. Số dư đầu kỳ là số tiền ngay trước giao dịch sớm nhất trong sổ. Có thể nhập `25k`, `1,5tr` hoặc `1.500.000`. Trong **Giao dịch**, chọn **Sửa** để điều chỉnh hoặc xóa khoản nhập tay. Có thể hoàn tác ngay sau khi xóa.
2. Nếu chuyển tiền giữa hai ví, chọn **Chuyển ví**. Nếu đã nhập hai sao kê, mở **Ví → Đối chiếu chuyển khoản** để xem các cặp cùng số tiền, ngược chiều, khác ví và lệch tối đa một ngày. Xác nhận ghép để loại khỏi báo cáo thu chi và ngân sách. Mở **Giao dịch → Chuyển nội bộ → Chi tiết** để bỏ ghép. Hoàn tác một lần nhập CSV sẽ gỡ liên kết với dòng còn lại.
3. Vào **Kế hoạch** để đặt hạn mức theo tháng và danh mục. Các mốc 80%, 90%, 100% được tính theo khoản chi đã ghi. Dự báo tháng này lấy mức chi trung bình đến hôm nay nhân số ngày trong tháng. Sao chép tháng trước chỉ thêm những hạn mức còn thiếu.
4. Theo dõi tiến độ tiết kiệm, khoản vay, khoản cho vay và lịch thu chi hàng tháng. Lịch được gợi ý khi có đúng một giao dịch cùng ví, nội dung và số tiền mỗi tháng trong ba tháng liên tiếp, với ngày lệch tối đa ba ngày so với kỳ cuối. Kế hoạch không tự ghi giao dịch hay sửa số dư.
5. Chọn **Tổng quan** để so sánh 6 hoặc 12 tháng và xem lịch chi theo ngày. Tỷ lệ tiết kiệm bằng chênh lệch thu chi chia cho tổng thu. Các khoản hoàn tiền dương vẫn được tính vào thu. Khi chọn một tháng, biểu đồ kết thúc ở tháng đó và giữ các bộ lọc khác. Độ đầy đủ phụ thuộc vào dữ liệu đã nhập.

## Dữ liệu trên thiết bị

- Trình duyệt lưu sổ theo địa chỉ web, cổng và hồ sơ người dùng. Hãy xuất bản sao trước khi đổi địa chỉ, xóa dữ liệu trang hoặc chuyển máy. Phiên bản mới nâng IndexedDB lên v4, giữ dữ liệu cũ. Chế độ Demo tách riêng dữ liệu thật.
- Tại **Nhập CSV**, lưu mẫu ánh xạ cho tài khoản. Tùy chọn áp dụng lại chỉ xuất hiện khi tiêu đề, thứ tự cột và dấu phân cách trùng khớp. Kiểm tra ngày và dấu tiền trước khi xác nhận. Các mẫu này là tùy chọn cục bộ và được xóa khi khôi phục sổ. Chưa chứng nhận tương thích với từng ngân hàng.
- Khi xuất, có thể đặt mật khẩu từ 10 ký tự để mã hóa tệp bằng AES-GCM 256 bit, khóa dẫn xuất bằng PBKDF2-SHA256 với 600.000 vòng. Giữ riêng mật khẩu vì ứng dụng không thể cấp lại. Để trống để tải JSON thường. Khi nhập tệp mã hóa, điền mật khẩu khôi phục trước khi chọn tệp. Mã hóa áp dụng cho bản xuất, dữ liệu trong trình duyệt vẫn ở dạng thông thường.
- Bản production hỗ trợ cài đặt và mở ngoại tuyến sau lần tải đầu qua HTTPS hoặc localhost. Bộ nhớ đệm chỉ chứa giao diện và tệp mẫu. Đóng các thẻ cũ và mở lại để nhận phiên bản mới. Nếu triển khai ở thư mục con, đặt `VITE_BASE_PATH` theo đường dẫn có dấu gạch chéo đầu và cuối trước khi build.

## Tính năng nền tảng

- **Tổng quan & Báo cáo**: Theo dõi Tổng thu (`+`), Tổng chi (`-`), Chênh lệch thu chi và biểu đồ chi tiêu theo danh mục (định dạng `vi-VN`, đơn vị `VND`, số nguyên an toàn). Tách riêng **Chế độ Demo (30 giao dịch mẫu trong 3 tháng)** để không trộn với dữ liệu nhập thật.
- **Đọc CSV đa định dạng**: Hỗ trợ UTF-8 có/không BOM, dấu phân cách `,`, `;`, `\t`, xuống dòng LF/CRLF, ô có ngoặc kép và mô tả nhiều dòng. Tự động gợi ý ánh xạ cột cho 3 kiểu sao kê phổ biến và cho phép chỉnh tay, chọn định dạng ngày (`DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`) và quy ước phân cách nghìn khi dữ liệu mơ hồ.
- **Lưu nguyên tử, chống trùng & hoàn tác**: Lưu giao dịch và lịch sử nhập trong cùng transaction IndexedDB; chặn nhập lại chính xác cùng tệp vào cùng tài khoản; chống trùng và phát hiện xung đột theo mã giao dịch; gợi ý nghi trùng khi thiếu mã (giữ được 2 giao dịch thật giống nhau); hoàn tác chính xác theo từng lần nhập.
- **Phân loại, lọc & xuất CSV**: Lọc theo từ khóa, tháng, khoảng ngày, tài khoản, danh mục (kể cả `Chưa phân loại`), chiều thu/chi; sắp xếp theo ngày/số tiền; sửa từng dòng hoặc hàng loạt; quy tắc tự động theo thứ tự ưu tiên và áp dụng hồi tố có bảo toàn chỉnh sửa tay; xuất CSV có chống formula injection (`=`, `+`, `-`, `@`, tab, CR).
- **Sao lưu & Khôi phục JSON**: Xuất/nhập bản sao lưu JSON kèm `schemaVersion`, kiểm tra schema/kiểu/ID trùng/tham chiếu trước khi thay thế dữ liệu hiện tại, khôi phục nguyên tử qua IndexedDB transaction và hỗ trợ migration schema.

## Chạy từ checkout sạch

Yêu cầu Node.js `>= 20` (đã kiểm thử trên Node `v26.13.0`). Trên Windows PowerShell nếu ExecutionPolicy chặn `npm.ps1`, dùng `npm.cmd` và `npx.cmd`.

```powershell
# 1. Cài các thư viện
npm.cmd ci

# 2. Cài trình duyệt Playwright (nếu máy chưa có sẵn cache Chromium)
npx.cmd playwright install chromium

# 3. Chạy dev server (http://localhost:5173)
npm.cmd run dev

# 4. Kiểm tra TypeScript, unit test, E2E và production build
npm.cmd run typecheck
npm.cmd test
npm.cmd run build
npm.cmd run test:e2e
```

## Vị trí các tệp CSV mẫu

Các CSV giả nằm trong thư mục `public/samples/` (và có nút nạp nhanh trực tiếp trong màn hình **Nhập CSV**):

| Tệp | Kiểu sao kê | Đặc điểm kiểm thử |
| --- | --- | --- |
| `public/samples/saoke-kieu-a.csv` | Kiểu A (`Ngày,Mô tả,Số tiền`) | Có UTF-8 BOM, CRLF, dấu phẩy trong ngoặc kép, mô tả nhiều dòng, ngày mơ hồ `03/04/2026`, khoản thu lương và hoàn tiền (**nên thử tệp này đầu tiên**) |
| `public/samples/saoke-kieu-b.csv` | Kiểu B (`Ngày giao dịch;Nội dung;Ghi nợ;Ghi có;Mã giao dịch`) | Không BOM, LF, phân cách `;`, cột Ghi nợ/Ghi có riêng, mã giao dịch `FT...` |
| `public/samples/saoke-kieu-c.csv` | Kiểu C (`date\tdescription\tamount\ttype`) | Phân cách Tab, cột `type` (`thu` / `chi`) |
| `public/samples/saoke-co-loi.csv` | Mẫu kiểm tra lỗi | Chứa ngày không tồn tại `31/02/2026`, số tiền sai `-85abc`, mô tả trống, số vượt `MAX_SAFE_INTEGER` |
| `public/samples/saoke-loi-ghi-no-co.csv` | Mẫu lỗi Ghi nợ + Ghi có | Dòng có cả Ghi nợ dương và Ghi có dương cùng lúc |

## Sao lưu & Khôi phục

Bản sao mới dùng schema v3 và có thể đọc cả bản v1, v2. Khi thay thế sổ bằng bản cũ, các kế hoạch không có trong bản đó sẽ mất. Hãy tải bản sao hiện tại trước khi thay thế.

1. Vào mục **Sao lưu** trên thanh điều hướng.
2. Bấm **Tải bản sao lưu JSON** để xuất file `.json` chứa toàn bộ `accounts`, `categories`, `transactions`, `importBatches`, `rules`, `plans` cùng `schemaVersion` và `exportedAt`.
3. Để khôi phục: chọn tệp `.json`, kiểm tra thông tin bản ghi sau bước thẩm định schema/tham chiếu, rồi xác nhận **Khôi phục và thay thế dữ liệu hiện tại**. Nếu tệp lỗi hoặc phiên bản không hỗ trợ, dữ liệu đang có được giữ nguyên vẹn.

## Chạy Benchmark CSV lớn (1.000 / 10.000 / 50.000 dòng)

```powershell
# Sinh dữ liệu giả có seed cố định (mặc định seed=20261213, tỷ lệ lỗi 2%) vào benchmarks/data/
npm.cmd run benchmark:gen

# Build bản production và chạy 3 lần đo trên Chromium headless (lưu báo cáo vào benchmarks/)
npm.cmd run build
node scripts/run-benchmark.mjs --label=after
```

Kết quả đo trước/sau được lưu tại `benchmarks/report-before.json` và `benchmarks/report-after.json`.
