import type { Account, Category, Transaction } from '../domain/types.ts';

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'Ăn uống', color: '#C25E3E', kind: 'expense', isSystem: true },
  { id: 'cat-transport', name: 'Đi lại', color: '#2F6C8F', kind: 'expense', isSystem: true },
  { id: 'cat-shopping', name: 'Mua sắm', color: '#7D5BA6', kind: 'expense', isSystem: true },
  { id: 'cat-bills', name: 'Hóa đơn', color: '#A37B2B', kind: 'expense', isSystem: true },
  { id: 'cat-salary', name: 'Lương', color: '#2E6F4E', kind: 'income', isSystem: true },
  { id: 'cat-refund', name: 'Hoàn tiền', color: '#1F7A70', kind: 'income', isSystem: true },
];

export const DEMO_ACCOUNTS: Account[] = [
  {
    id: 'acc-vcb',
    name: 'Vietcombank ••4821',
    bankName: 'Vietcombank',
    accountMask: '4821',
    createdAt: '2026-10-01T00:00:00.000Z',
  },
  {
    id: 'acc-tcb',
    name: 'Techcombank ••9014',
    bankName: 'Techcombank',
    accountMask: '9014',
    createdAt: '2026-10-01T00:00:00.000Z',
  },
  {
    id: 'acc-cash',
    name: 'Ví tiền mặt',
    bankName: 'Tiền mặt',
    createdAt: '2026-10-01T00:00:00.000Z',
  },
];

interface RawDemoRow {
  id: string;
  date: string;
  description: string;
  amount: number;
  categoryId: string;
  accountId: string;
}

const RAW_DEMO_ROWS: RawDemoRow[] = [
  // Tháng 10/2026 (10 giao dịch)
  { id: 'demo-01', date: '2026-10-05', description: 'Lương tháng 10 - Công ty Minh Tâm', amount: 22000000, categoryId: 'cat-salary', accountId: 'acc-vcb' },
  { id: 'demo-02', date: '2026-10-06', description: 'Tiền thuê nhà và điện nước tháng 10', amount: -5500000, categoryId: 'cat-bills', accountId: 'acc-vcb' },
  { id: 'demo-03', date: '2026-10-08', description: 'Cơm trưa văn phòng & cà phê sáng', amount: -165000, categoryId: 'cat-food', accountId: 'acc-cash' },
  { id: 'demo-04', date: '2026-10-11', description: 'GRAB CAR di chuyển đi họp khách hàng', amount: -120000, categoryId: 'cat-transport', accountId: 'acc-tcb' },
  { id: 'demo-05', date: '2026-10-14', description: 'Siêu thị WinMart thực phẩm trong tuần', amount: -890000, categoryId: 'cat-food', accountId: 'acc-tcb' },
  { id: 'demo-06', date: '2026-10-17', description: 'Mua áo sơ mi công sở Uniqlo', amount: -690000, categoryId: 'cat-shopping', accountId: 'acc-tcb' },
  { id: 'demo-07', date: '2026-10-20', description: 'Hoàn tiền đơn hàng Shopee hủy do hết kho', amount: 340000, categoryId: 'cat-refund', accountId: 'acc-tcb' },
  { id: 'demo-08', date: '2026-10-23', description: 'Đổ xăng xe máy Petrolimex', amount: -110000, categoryId: 'cat-transport', accountId: 'acc-cash' },
  { id: 'demo-09', date: '2026-10-26', description: 'Ăn tối cùng gia đình cuối tuần', amount: -780000, categoryId: 'cat-food', accountId: 'acc-vcb' },
  { id: 'demo-10', date: '2026-10-29', description: 'Mua tai nghe họp trực tuyến', amount: -1250000, categoryId: 'cat-shopping', accountId: 'acc-tcb' },

  // Tháng 11/2026 (10 giao dịch)
  { id: 'demo-11', date: '2026-11-05', description: 'Lương tháng 11 - Công ty Minh Tâm', amount: 22000000, categoryId: 'cat-salary', accountId: 'acc-vcb' },
  { id: 'demo-12', date: '2026-11-06', description: 'Tiền thuê nhà và internet tháng 11', amount: -5620000, categoryId: 'cat-bills', accountId: 'acc-vcb' },
  { id: 'demo-13', date: '2026-11-09', description: 'Phở sáng và trà đá', amount: -85000, categoryId: 'cat-food', accountId: 'acc-cash' },
  { id: 'demo-14', date: '2026-11-11', description: 'Vé tàu khứ hồi công tác Đà Nẵng', amount: -1450000, categoryId: 'cat-transport', accountId: 'acc-vcb' },
  { id: 'demo-15', date: '2026-11-14', description: 'Hoàn tiền vé tàu do thay đổi lịch trình', amount: 725000, categoryId: 'cat-refund', accountId: 'acc-vcb' },
  { id: 'demo-16', date: '2026-11-16', description: 'Mua trái cây và rau củ chợ địa phương', amount: -420000, categoryId: 'cat-food', accountId: 'acc-cash' },
  { id: 'demo-17', date: '2026-11-19', description: 'Mua sách chuyên môn và sổ tay', amount: -540000, categoryId: 'cat-shopping', accountId: 'acc-tcb' },
  { id: 'demo-18', date: '2026-11-22', description: 'GRAB BIKE di chuyển nội thành', amount: -95000, categoryId: 'cat-transport', accountId: 'acc-tcb' },
  { id: 'demo-19', date: '2026-11-25', description: 'Bữa trưa họp nhóm dự án quý 4', amount: -610000, categoryId: 'cat-food', accountId: 'acc-tcb' },
  { id: 'demo-20', date: '2026-11-28', description: 'Mua giày chạy bộ thể thao', amount: -1850000, categoryId: 'cat-shopping', accountId: 'acc-tcb' },

  // Tháng 12/2026 (10 giao dịch)
  { id: 'demo-21', date: '2026-12-02', description: 'Cơm trưa tuần đầu tháng 12', amount: -320000, categoryId: 'cat-food', accountId: 'acc-cash' },
  { id: 'demo-22', date: '2026-12-04', description: 'GRAB EXPRESS giao hồ sơ hợp đồng', amount: -68000, categoryId: 'cat-transport', accountId: 'acc-tcb' },
  { id: 'demo-23', date: '2026-12-05', description: 'Lương tháng 12 - Công ty Minh Tâm', amount: 23500000, categoryId: 'cat-salary', accountId: 'acc-vcb' },
  { id: 'demo-24', date: '2026-12-06', description: 'Tiền thuê nhà và điện tháng 12', amount: -5780000, categoryId: 'cat-bills', accountId: 'acc-vcb' },
  { id: 'demo-25', date: '2026-12-08', description: 'Siêu thị Coopmart đồ dùng bếp', amount: -940000, categoryId: 'cat-food', accountId: 'acc-tcb' },
  { id: 'demo-26', date: '2026-12-09', description: 'Mua bàn phím cơ làm việc', amount: -1650000, categoryId: 'cat-shopping', accountId: 'acc-tcb' },
  { id: 'demo-27', date: '2026-12-10', description: 'Hoàn tiền bảo hành phụ kiện lỗi', amount: 450000, categoryId: 'cat-refund', accountId: 'acc-tcb' },
  { id: 'demo-28', date: '2026-12-11', description: 'Nạp thẻ gửi xe và phí cầu đường', amount: -180000, categoryId: 'cat-transport', accountId: 'acc-cash' },
  { id: 'demo-29', date: '2026-12-12', description: 'Quà tặng sinh nhật đồng nghiệp', amount: -850000, categoryId: 'cat-shopping', accountId: 'acc-vcb' },
  { id: 'demo-30', date: '2026-12-13', description: 'Cà phê và bánh ngọt cuối tuần', amount: -145000, categoryId: 'cat-food', accountId: 'acc-cash' },
];

export const DEMO_TRANSACTIONS: Transaction[] = RAW_DEMO_ROWS.map((row) => ({
  id: row.id,
  accountId: row.accountId,
  date: row.date,
  description: row.description,
  normalizedDescription: row.description.trim().replace(/\s+/g, ' ').toLowerCase(),
  amount: row.amount,
  categoryId: row.categoryId,
  categorySource: 'default',
  fingerprint: `demo:${row.id}`,
  createdAt: `${row.date}T09:00:00.000Z`,
  updatedAt: `${row.date}T09:00:00.000Z`,
}));
