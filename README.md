# Sổ Chi Tiêu — Quản lý chi tiêu cá nhân từ CSV sao kê ngân hàng

Ứng dụng web chạy **100% cục bộ trên trình duyệt** (local-first, lưu bằng IndexedDB qua Dexie). Không có backend, không đăng nhập, không telemetry và không gửi dữ liệu sao kê ra ngoài thiết bị.

## Tính năng chính

- **Tổng quan & Báo cáo**: Theo dõi Tổng thu (`+`), Tổng chi (`-`), Chênh lệch thu chi và biểu đồ chi tiêu theo danh mục (định dạng `vi-VN`, đơn vị `VND`, số nguyên an toàn). Tách riêng **Chế độ Demo (30 giao dịch mẫu trong 3 tháng)** để không trộn với dữ liệu nhập thật.
- **Đọc CSV đa định dạng**: Hỗ trợ UTF-8 có/không BOM, dấu phân cách `,`, `;`, `\t`, xuống dòng LF/CRLF, ô có ngoặc kép và mô tả nhiều dòng. Tự động gợi ý ánh xạ cột cho 3 kiểu sao kê phổ biến và cho phép chỉnh tay, chọn định dạng ngày (`DD/MM/YYYY`, `MM/DD/YYYY`, `YYYY-MM-DD`) và quy ước phân cách nghìn khi dữ liệu mơ hồ.
- **Lưu nguyên tử, chống trùng & hoàn tác**: Lưu giao dịch và lịch sử nhập trong cùng transaction IndexedDB; chặn nhập lại chính xác cùng tệp vào cùng tài khoản; chống trùng và phát hiện xung đột theo mã giao dịch; gợi ý nghi trùng khi thiếu mã (giữ được 2 giao dịch thật giống nhau); hoàn tác chính xác theo từng lần nhập.
- **Phân loại, lọc & xuất CSV**: Lọc theo từ khóa, tháng, khoảng ngày, tài khoản, danh mục (kể cả `Chưa phân loại`), chiều thu/chi; sắp xếp theo ngày/số tiền; sửa từng dòng hoặc hàng loạt; quy tắc tự động theo thứ tự ưu tiên và áp dụng hồi tố có bảo toàn chỉnh sửa tay; xuất CSV có chống formula injection (`=`, `+`, `-`, `@`, tab, CR).
- **Sao lưu & Khôi phục JSON**: Xuất/nhập bản sao lưu JSON kèm `schemaVersion`, kiểm tra schema/kiểu/ID trùng/tham chiếu trước khi thay thế dữ liệu hiện tại, khôi phục nguyên tử qua IndexedDB transaction và hỗ trợ migration schema.

## Chạy từ checkout sạch

Yêu cầu Node.js `>= 20` (đã kiểm thử trên Node `v26.13.0`). Trên Windows PowerShell nếu ExecutionPolicy chặn `npm.ps1`, dùng `npm.cmd` và `npx.cmd`.

```powershell
# 1. Cài dependencies
npm.cmd install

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

1. Vào mục **Sao lưu** trên thanh điều hướng.
2. Bấm **Tải bản sao lưu JSON** để xuất file `.json` chứa toàn bộ `accounts`, `categories`, `transactions`, `importBatches`, `rules` cùng `schemaVersion` và `exportedAt`.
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
