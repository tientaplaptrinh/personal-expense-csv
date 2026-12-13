import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('public/samples');
fs.mkdirSync(outDir, { recursive: true });

// Kiểu A: Ngày, Mô tả, Số tiền có dấu (UTF-8 BOM + CRLF + dấu phẩy + ngoặc kép nhiều dòng)
const csvA =
  '\uFEFF' +
  [
    'Ngày,Mô tả,Số tiền',
    '03/04/2026,Lương tháng 4 - Công ty Minh Tâm,+24.000.000',
    '05/04/2026,"Thanh toán WinMart, hóa đơn gồm:\r\nSữa tươi và rau củ",-485.000',
    '08/04/2026,GRAB CAR di chuyển sân bay,-240.000',
    '12/04/2026,Hoàn tiền đơn hàng Shopee hủy,+350.000',
    '18/04/2026,Mua tai nghe chống ồn,-1.550.000',
  ].join('\r\n') +
  '\r\n';
fs.writeFileSync(path.join(outDir, 'saoke-kieu-a.csv'), csvA, 'utf8');

// Kiểu B: Ngày giao dịch; Nội dung; Ghi nợ; Ghi có; Mã giao dịch (No BOM + LF + chấm phẩy)
const csvB =
  [
    'Ngày giao dịch;Nội dung;Ghi nợ;Ghi có;Mã giao dịch',
    '03/04/2026;Nhận thưởng quý 1;;5.000.000;FT260403001',
    '06/04/2026;"Mua thiết bị văn phòng; bảo hành 12 tháng\nKèm hóa đơn VAT";1.850.000;;FT260406002',
    '10/04/2026;GRAB BIKE giao nhận hồ sơ;75.000;;FT260410003',
    '15/04/2026;Hoàn tiền phí dịch vụ thẻ;;120.000;FT260415004',
    '20/04/2026;Thanh toán tiền điện EVN;940.000;;FT260420005',
  ].join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'saoke-kieu-b.csv'), csvB, 'utf8');

// Kiểu C: date\tdescription\tamount\ttype (Tab-delimited + LF)
const csvC =
  [
    'date\tdescription\tamount\ttype',
    '03/04/2026\tChuyển khoản thu nhập freelance\t8.500.000\tthu',
    '07/04/2026\tCà phê họp khách hàng\t135.000\tchi',
    '14/04/2026\tGRAB FOOD đặt cơm trưa\t95.000\tchi',
    '19/04/2026\tHoàn tiền thanh toán lỗi\t210.000\tthu',
    '25/04/2026\tMua sách kỹ thuật\t420.000\tchi',
  ].join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'saoke-kieu-c.csv'), csvC, 'utf8');

// Mẫu có lỗi để kiểm thử xem trước lỗi & chụp màn hình
const csvError =
  [
    'Ngày,Mô tả,Số tiền',
    '03/04/2026,Lương tháng 4,+20.000.000',
    '31/02/2026,Ngày không tồn tại trên lịch,-150.000',
    '10/04/2026,GRAB CAR đi làm,-85abc',
    '12/04/2026,,-300.000',
    '15/04/2026,Số tiền vượt giới hạn số nguyên an toàn,9007199254740993',
    '18/04/2026,Ăn tối nhà hàng,-650.000',
  ].join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'saoke-co-loi.csv'), csvError, 'utf8');

// Mẫu lỗi Kiểu B: cả Ghi nợ và Ghi có đều dương trên cùng 1 dòng
const csvErrorDebitCredit =
  [
    'Ngày giao dịch;Nội dung;Ghi nợ;Ghi có;Mã giao dịch',
    '03/04/2026;Giao dịch hợp lệ;120.000;;FT260403101',
    '04/04/2026;Dòng lỗi cả Ghi nợ và Ghi có dương;150.000;200.000;FT260404102',
  ].join('\n') + '\n';
fs.writeFileSync(path.join(outDir, 'saoke-loi-ghi-no-co.csv'), csvErrorDebitCredit, 'utf8');

console.log('Generated sample CSVs in', outDir);
