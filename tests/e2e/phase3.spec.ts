import path from 'node:path';
import { expect, test } from '@playwright/test';

const samplePath = (name: string) => path.resolve('public/samples', name);

test.describe('Phase 3 — IndexedDB persistence, deduplication & undo', () => {
  test('imports CSV, persists across reload, blocks re-import of same file, and undoes batch cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');

    // Go to Import CSV
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();

    // Create local account
    await page.getByLabel('Tên tài khoản *').fill('Vietcombank Cá Nhân');
    await page.getByRole('button', { name: 'Lưu tài khoản' }).click();
    await expect(page.getByLabel('Chọn tài khoản cục bộ *')).toContainText('Vietcombank Cá Nhân');

    // Upload Mẫu A (+24.000.000 + 350.000 = +24.350.000 income; 485k + 240k + 1.550k = 2.275.000 expense; net = +22.075.000)
    await page.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-a.csv'));
    await expect(page.getByTestId('commit-plan-summary')).toContainText('Sẽ lưu 5 dòng hợp lệ');

    await page.getByTestId('confirm-import-button').click();
    await expect(page.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5 giao dịch');

    // Reload browser and verify persistence in Dashboard & Import history
    await page.reload();
    await expect(page.getByTestId('kpi-income')).toContainText('+24.350.000 VND');
    await expect(page.getByTestId('kpi-expense')).toContainText('-2.275.000 VND');
    await expect(page.getByTestId('kpi-net')).toContainText('+22.075.000 VND');

    // Navigate to Import CSV and verify history + re-import prevention
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();
    await expect(page.getByTestId('import-history-panel')).toContainText('saoke-kieu-a.csv');
    await expect(page.getByTestId('import-history-panel')).toContainText('Đã lưu 5');

    // Re-upload exact same file into same account -> blocked
    await page.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-a.csv'));
    await expect(page.getByTestId('duplicate-file-warning')).toBeVisible();

    // Verify transaction count stays 5
    await page.getByRole('button', { name: 'Giao dịch', exact:true }).click();
    await expect(page.getByText('5 giao dịch')).toBeVisible();

    // Go back to Import CSV and Undo batch
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();
    await page.getByRole('button', { name: 'Hoàn tác' }).click();
    await expect(page.getByRole('dialog')).toContainText('xóa 5 giao dịch');
    await page.getByRole('button', { name: 'Xóa 5 giao dịch' }).click();
    await expect(page.getByTestId('import-commit-banner')).toContainText('xóa 5 giao dịch');

    // Verify Dashboard updated back to empty state
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Tổng quan' })
      .click();
    await expect(page.getByTestId('empty-state')).toBeVisible();
  });
});
