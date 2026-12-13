import { FileCsv, Lock, Table, WarningCircle } from '@phosphor-icons/react';

export function ImportPlaceholderPage() {
  return (
    <section aria-labelledby="import-heading" className="space-y-6">
      <div>
        <h1 id="import-heading" className="text-2xl font-semibold tracking-tight text-[#1A1D1F]">
          Nhập sao kê CSV
        </h1>
        <p className="mt-1 text-sm text-[#5C6166]">
          Mọi dữ liệu sao kê được đọc trực tiếp trên trình duyệt và lưu cục bộ trong thiết bị, không gửi ra ngoài.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-[#E4E2DC] bg-white p-4">
          <span className="font-mono-num text-xs font-semibold text-[#5C6166]">BƯỚC 1</span>
          <h2 className="mt-1 text-sm font-semibold text-[#1A1D1F]">Chọn tệp CSV & Tài khoản</h2>
          <p className="mt-1 text-xs text-[#5C6166]">
            Hỗ trợ UTF-8 (có/không BOM), dấu phẩy, chấm phẩy hoặc tab, mô tả nhiều dòng.
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E2DC] bg-white p-4">
          <span className="font-mono-num text-xs font-semibold text-[#5C6166]">BƯỚC 2</span>
          <h2 className="mt-1 text-sm font-semibold text-[#1A1D1F]">Ánh xạ cột & Định dạng</h2>
          <p className="mt-1 text-xs text-[#5C6166]">
            Tự động gợi ý cột, tùy chọn định dạng ngày DD/MM hoặc MM/DD và dấu phân cách nghìn.
          </p>
        </div>
        <div className="rounded-xl border border-[#E4E2DC] bg-white p-4">
          <span className="font-mono-num text-xs font-semibold text-[#5C6166]">BƯỚC 3</span>
          <h2 className="mt-1 text-sm font-semibold text-[#1A1D1F]">Xem trước & Chống trùng</h2>
          <p className="mt-1 text-xs text-[#5C6166]">
            Kiểm tra dòng hợp lệ, dòng lỗi, nghi trùng trước khi lưu vào IndexedDB.
          </p>
        </div>
      </div>

      <div className="rounded-xl border border-dashed border-[#C7C3B9] bg-white p-8 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl border border-[#E4E2DC] bg-[#F7F6F3] text-[#1A1D1F]">
          <FileCsv size={24} />
        </div>
        <h2 className="text-base font-semibold text-[#1A1D1F]">
          Khu vực nạp tệp CSV (Sẵn sàng cho Phase 2)
        </h2>
        <p className="mx-auto mt-2 max-w-lg text-sm text-[#5C6166]">
          Giao diện nhập và xem trước CSV đang được chuẩn bị cho bước tiếp theo. Hỗ trợ ba cấu trúc sao kê phổ biến:
        </p>

        <div className="mx-auto mt-5 grid max-w-3xl grid-cols-1 gap-3 text-left sm:grid-cols-3">
          <div className="rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1D1F]">
              <Table size={15} /> Kiểu A
            </div>
            <p className="mt-1 text-xs text-[#5C6166]">Ngày, Mô tả, Số tiền có dấu (+/-)</p>
          </div>
          <div className="rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1D1F]">
              <Table size={15} /> Kiểu B
            </div>
            <p className="mt-1 text-xs text-[#5C6166]">Ngày giao dịch, Nội dung, Ghi nợ, Ghi có, Mã giao dịch</p>
          </div>
          <div className="rounded-lg border border-[#E4E2DC] bg-[#F7F6F3] p-3">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1A1D1F]">
              <Table size={15} /> Kiểu C
            </div>
            <p className="mt-1 text-xs text-[#5C6166]">date, description, amount, type (thu/chi)</p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs text-[#5C6166]">
          <span className="inline-flex items-center gap-1.5">
            <Lock size={14} /> Xử lý 100% cục bộ trên trình duyệt
          </span>
          <span className="inline-flex items-center gap-1.5">
            <WarningCircle size={14} /> Chưa ghi dữ liệu cho tới khi xác nhận
          </span>
        </div>
      </div>
    </section>
  );
}
