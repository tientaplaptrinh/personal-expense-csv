import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs/promises';

function nav(page: Page, name: string) {
  return page.getByRole('navigation').getByRole('button', { name, exact: true }).click();
}
async function start(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Thêm giao dịch' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Tên ví').fill('Tiền mặt');
  await modal.getByLabel('Số dư đầu kỳ').fill('1,5tr');
  await modal.getByText('Lưu ví').click();
  await modal.getByLabel('Số tiền').fill('25k');
  await modal.getByLabel('Danh mục').selectOption('cat-food');
  await modal.getByLabel('Nội dung').fill('Bánh mì');
  await modal.getByText('Lưu giao dịch').click();
  await expect(page.getByTestId('kpi-expense')).toContainText('25.000 VND');
}

test('mobile manual edit, undo, budget and paired transfer persist offline', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const modal = page.getByRole('dialog');
  await nav(page, 'Giao dịch');
  await page.getByRole('button', { name: 'Sửa', exact: true }).click();
  await modal.getByLabel('Số tiền').fill('45k');
  await modal.getByText('Lưu giao dịch').click();
  await expect(page.getByText('-45.000 VND', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Sửa', exact: true }).click();
  await modal.getByText('Xóa giao dịch').click();
  await modal.getByText('Xác nhận xóa').click();
  await page.getByRole('button', { name: 'Hoàn tác', exact: true }).click();
  await expect(page.getByText('Bánh mì', { exact: true })).toBeVisible();
  await nav(page, 'Kế hoạch');
  await page.getByRole('button', { name: 'Thêm kế hoạch' }).click();
  await modal.getByLabel('Danh mục').selectOption('cat-food');
  await modal.getByLabel('Hạn mức').fill('50k');
  await modal.getByText('Lưu kế hoạch').click();
  await expect(page.getByTestId('budget-row')).toContainText('90% · Sắp hết');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await nav(page, 'Ví');
  await page.getByRole('button', { name: 'Tạo ví' }).click();
  await modal.getByLabel('Tên ví').fill('Ngân hàng');
  await modal.getByText('Lưu ví').click();
  await expect(page.getByText('Ngân hàng', { exact: true })).toBeVisible();
  await nav(page, 'Tổng quan');
  await page.getByRole('button', { name: 'Thêm giao dịch' }).click();
  await modal.getByText('Chuyển ví').click();
  await modal.getByLabel('Đến ví').selectOption({ label: 'Ngân hàng' });
  await modal.getByLabel('Số tiền').fill('1tr');
  await modal.getByText('Lưu giao dịch').click();
  await expect(page.getByText('Chuyển nội bộ', { exact: true }).first()).toBeAttached();
  await expect(modal).toHaveCount(0);
  await nav(page, 'Ví');
  await expect(page.getByText('455.000 ₫', { exact: true })).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId('kpi-expense')).toContainText('45.000 VND');
  await nav(page, 'Kế hoạch');
  await expect(page.getByTestId('budget-row')).toContainText('90%');
  await nav(page, 'Sao lưu');
  await expect(page.getByTestId('export-backup-btn')).toBeVisible();
});

test('encrypted backup rejects wrong password, restores into an independent browser', async ({
  page,
  browser,
}) => {
  await start(page);
  await nav(page, 'Sao lưu');
  const password = 'local-test-only-123';
  await page.getByLabel('Mật khẩu mã hóa').fill(password);
  await page.getByLabel('Xác nhận mật khẩu').fill(password);
  const event = page.waitForEvent('download');
  await page.getByTestId('export-backup-btn').click();
  const file = await (await event).path();
  expect(await fs.readFile(file, 'utf8')).not.toContain('Bánh mì');
  const target = await browser.newPage();
  try {
    await target.goto('/');
    await nav(target, 'Sao lưu');
    await target.getByLabel('Mật khẩu khôi phục').fill('wrong');
    await target.locator('#backup-file-input').setInputFiles(file);
    await expect(target.getByTestId('backup-validation-errors')).toContainText('Sai mật khẩu');
    await target.getByLabel('Mật khẩu khôi phục').fill(password);
    await target.locator('#backup-file-input').setInputFiles(file);
    await target.getByTestId('request-restore-btn').click();
    await target.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
    await expect(target.getByTestId('backup-status-banner')).toContainText('Khôi phục thành công');
    await nav(target, 'Ví');
    await expect(target.getByText('1.475.000 ₫').first()).toBeVisible();
  } finally {
    await target.close();
  }
});

test('saved CSV settings are available only for matching columns', async ({ page }) => {
  await start(page);
  await nav(page, 'Nhập CSV');
  await page.locator('#csv-file-input').setInputFiles('public/samples/saoke-kieu-a.csv');
  await page.getByText('Lưu mẫu cho tài khoản').click();
  await expect(page.getByText('Áp dụng mẫu đã lưu')).toBeVisible();
  await page.locator('#csv-file-input').setInputFiles('public/samples/saoke-kieu-b.csv');
  await expect(page.getByText('Áp dụng mẫu đã lưu')).toHaveCount(0);
  await page.reload();
  await nav(page, 'Nhập CSV');
  await page.locator('#csv-file-input').setInputFiles('public/samples/saoke-kieu-a.csv');
  await page.getByText('Áp dụng mẫu đã lưu').click();
  await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 5');
});
