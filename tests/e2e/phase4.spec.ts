import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const samplePath = (name: string) => path.resolve('public/samples', name);

test.describe('Phase 4 — Phân loại, quy tắc, bộ lọc & xuất CSV', () => {
  test('creates rules, imports CSV, edits category manually, applies rules retroactively keeping manual edit, filters, prunes hidden selection, and exports filtered CSV', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // 1. Create rule: GRAB -> Đi lại
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Giao dịch' })
      .click();
    await page.getByRole('button', { name: /Quy tắc/ }).click();
    await page.getByLabel('Từ khóa mô tả *').fill('GRAB');
    await page.getByLabel('Gán vào danh mục *').selectOption('cat-transport');
    await page.getByRole('button', { name: 'Thêm quy tắc' }).click();
    await expect(page.getByTestId('rules-status-banner')).toContainText('Đã thêm quy tắc mới');

    // 2. Import Mẫu A into account
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();
    await page.getByLabel('Tên tài khoản *').fill('VCB Test P4');
    await page.getByRole('button', { name: 'Lưu tài khoản' }).click();
    await page.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-a.csv'));
    await page.getByTestId('confirm-import-button').click();
    await expect(page.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5 giao dịch');

    // 3. Verify GRAB row auto-classified as Đi lại, manually edit WinMart row to Ăn uống, and manually override GRAB row to Mua sắm
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Giao dịch' })
      .click();

    const grabSelect = page.getByLabel('Danh mục cho GRAB CAR di chuyển sân bay');
    await expect(grabSelect).toHaveValue('cat-transport');

    // Manually override GRAB CAR -> Mua sắm (manual edit must stay intact after retroactive run!)
    await grabSelect.selectOption('cat-shopping');

    // 4. Add second rule: WinMart -> Ăn uống, then preview & confirm retroactive apply
    await page.getByRole('button', { name: /Quy tắc/ }).click();
    await page.getByLabel('Từ khóa mô tả *').fill('WinMart');
    await page.getByLabel('Gán vào danh mục *').selectOption('cat-food');
    await page.getByRole('button', { name: 'Thêm quy tắc' }).click();

    // Also add higher priority rule for GRAB -> Hóa đơn to prove manual override is NOT overwritten!
    await page.getByLabel('Từ khóa mô tả *').fill('GRAB CAR');
    await page.getByLabel('Gán vào danh mục *').selectOption('cat-bills');
    await page.getByRole('button', { name: 'Thêm quy tắc' }).click();

    await page.getByTestId('preview-retroactive-btn').click();
    await expect(page.getByTestId('retroactive-preview-panel')).toContainText('1 giao dịch sẽ đổi danh mục');
    await expect(page.getByTestId('retroactive-preview-panel')).toContainText('Bảo toàn nguyên vẹn 1 giao dịch đã chỉnh tay');
    await page.getByTestId('confirm-retroactive-btn').click();
    await expect(page.getByTestId('rules-status-banner')).toContainText('giữ nguyên 1 giao dịch đã chỉnh tay');

    // Verify manual edit remained cat-shopping while WinMart updated to cat-food
    await page.getByRole('button', { name: /Danh sách/ }).click();
    await expect(page.getByLabel('Danh mục cho GRAB CAR di chuyển sân bay')).toHaveValue('cat-shopping');
    await expect(
      page.getByLabel(/Danh mục cho Thanh toán WinMart/)
    ).toHaveValue('cat-food');

    // 5. Select all 5 filtered rows, then filter down to 'WinMart' -> selection count prunes from 5 to 1!
    await page.getByLabel('Chọn tất cả giao dịch đang lọc').check();
    await expect(page.getByTestId('bulk-action-bar')).toContainText('Đã chọn 5 giao dịch');

    await page.getByLabel('Tìm theo mô tả / mã giao dịch').fill('WinMart');
    await expect(page.getByTestId('bulk-action-bar')).toContainText('Đã chọn 1 giao dịch');

    // Clear search and filter by expense only -> 3 expense rows, export CSV and verify contents
    await page.getByLabel('Tìm theo mô tả / mã giao dịch').fill('');
    await page.getByLabel('Chiều thu / chi').selectOption('expense');
    await expect(page.getByTestId('export-csv-button')).toContainText('Xuất CSV (3)');

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-csv-button').click(),
    ]);
    const downloadPath = await download.path();
    expect(downloadPath).toBeTruthy();
    const csvOut = fs.readFileSync(downloadPath!, 'utf8');
    expect(csvOut).toContain('GRAB CAR di chuyển sân bay');
    expect(csvOut).not.toContain('Lương tháng 4'); // income filtered out!

    // 6. Check Dashboard reflects active filter (income-only -> zero-expense state without NaN)
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Tổng quan' })
      .click();
    await page.getByLabel('Chiều thu / chi').selectOption('income');
    await expect(page.getByTestId('zero-expense-state')).toBeVisible();
    await expect(page.getByTestId('kpi-income')).toContainText('+24.350.000 VND');
  });
});
