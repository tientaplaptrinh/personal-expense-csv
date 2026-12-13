import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR ??
  'C:/Users/DELL INSPIRON 5515/.gemini/antigravity/brain/050570ba-f9cd-4e1b-a22b-31bf25783848/screenshots';

const samplePath = (name: string) => path.resolve('public/samples', name);

test.describe('Phase 7 — End-to-End QA & Final Screenshots', () => {
  test('desktop full QA: mapping override, error preview screenshot, same CSV into two accounts, double-click guard, dialog focus return, refresh, undo after edit, backup/restore, and dashboard screenshot', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sochitieu-p7-'));

    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto('/');

      // Verify empty state initially
      await expect(page.getByTestId('empty-state')).toBeVisible();

      // 1. Go to Import CSV & create two accounts
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();

      await page.getByLabel('Tên tài khoản *').fill('Vietcombank Chính');
      await page.getByRole('button', { name: 'Lưu tài khoản' }).click();
      await expect(page.getByLabel('Chọn tài khoản cục bộ *')).toContainText('Vietcombank Chính');

      await page.getByRole('button', { name: 'Tạo tài khoản mới' }).click();
      await page.getByLabel('Tên tài khoản *').fill('Techcombank Phụ');
      await page.getByRole('button', { name: 'Lưu tài khoản' }).click();
      await expect(page.getByLabel('Chọn tài khoản cục bộ *')).toContainText('Techcombank Phụ');

      // 2. Upload error sample CSV & capture error preview screenshot
      await page.getByLabel('Chọn tài khoản cục bộ *').selectOption({ label: 'Vietcombank Chính' });
      await page.locator('#csv-file-input').setInputFiles(samplePath('saoke-co-loi.csv'));
      await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 2');
      await expect(page.getByTestId('preview-error-count')).toContainText('Lỗi: 4');
      await expect(page.getByTestId('commit-plan-summary')).toContainText(
        'Sẽ lưu 2 dòng hợp lệ và bỏ qua 4 dòng lỗi'
      );

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'phase7-csv-error-preview.png'),
        fullPage: true,
      });

      // Test mapping override & recovery
      await page.getByLabel('Cột Mô tả *').selectOption('');
      await expect(page.getByTestId('csv-mapping-errors')).toBeVisible();
      await page.getByLabel('Cột Mô tả *').selectOption('1');
      await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 2');

      // 3. Import Mẫu A into Vietcombank Chính with rapid double-click on confirm
      await page.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-a.csv'));
      await expect(page.getByTestId('confirm-import-button')).toBeEnabled();
      await page.getByTestId('confirm-import-button').dblclick();
      await expect(page.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5 giao dịch');

      // 4. Import the EXACT SAME CSV (saoke-kieu-a.csv) into Techcombank Phụ -> must succeed!
      await page.getByLabel('Chọn tài khoản cục bộ *').selectOption({ label: 'Techcombank Phụ' });
      await expect(page.getByTestId('confirm-import-button')).toBeEnabled();
      await page.getByTestId('confirm-import-button').click();
      await expect(page.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5 giao dịch');

      // 5. Manually edit category on one transaction, refresh page, then verify & undo that batch
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();

      const firstGrabSelect = page
        .getByLabel('Danh mục cho GRAB CAR di chuyển sân bay')
        .first();
      await firstGrabSelect.selectOption('cat-transport');

      await page.reload();
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      await expect(
        page.getByLabel('Danh mục cho GRAB CAR di chuyển sân bay').first()
      ).toHaveValue('cat-transport');

      // Also categorize remaining rows for a rich Dashboard screenshot before undo test
      await page
        .getByLabel('Danh mục cho Mua tai nghe chống ồn')
        .first()
        .selectOption('cat-shopping');
      await page
        .getByLabel(/Danh mục cho Thanh toán WinMart/)
        .first()
        .selectOption('cat-food');

      // Capture final Desktop Dashboard screenshot with real persisted data
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Tổng quan' })
        .click();
      await expect(page.getByTestId('kpi-income')).toContainText('+48.700.000 VND');
      await expect(page.getByTestId('kpi-expense')).toContainText('-4.550.000 VND');

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'phase7-dashboard-desktop.png'),
        fullPage: true,
      });

      // 6. Test dialog focus restoration on Escape, then Undo Techcombank batch after manual edit
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();
      const firstUndoBtn = page.getByRole('button', { name: 'Hoàn tác' }).first();
      await firstUndoBtn.click();
      await expect(page.getByRole('dialog')).toBeVisible();

      // Press Escape -> focus returns to triggering Hoàn tác button
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await expect(firstUndoBtn).toBeFocused();

      // Confirm undo -> deletes 5 rows from that batch
      await firstUndoBtn.click();
      await page.getByRole('button', { name: 'Xóa 5 giao dịch' }).click();
      await expect(page.getByTestId('import-commit-banner')).toContainText('xóa 5 giao dịch');

      // 7. Export CSV + Backup JSON + Restore JSON round-trip
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      const [csvDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('export-csv-button').click(),
      ]);
      expect(await csvDownload.path()).toBeTruthy();

      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Sao lưu' })
        .click();
      const [backupDownload] = await Promise.all([
        page.waitForEvent('download'),
        page.getByTestId('export-backup-btn').click(),
      ]);
      const backupFile = path.join(tmpDir, 'qa-backup.json');
      await backupDownload.saveAs(backupFile);

      await page.locator('#backup-file-input').setInputFiles(backupFile);
      await page.getByTestId('request-restore-btn').click();
      await page.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
      await expect(page.getByTestId('backup-status-banner')).toContainText('Khôi phục thành công');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test('mobile 390x844 full QA: empty state, long description wrap, error CSV, import, report & mobile transactions screenshot', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sochitieu-p7-mob-'));

    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/');

      // Empty state overflow check
      await expect(page.getByTestId('empty-state')).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
      ).toBe(false);

      // Go to Import CSV on mobile
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();

      await page.getByLabel('Tên tài khoản *').fill('Ví Mobile');
      await page.getByRole('button', { name: 'Lưu tài khoản' }).click();

      // Upload CSV with very long unbroken description + error row
      const mobileCsvPath = path.join(tmpDir, 'mobile-long.csv');
      fs.writeFileSync(
        mobileCsvPath,
        [
          'Ngày,Mô tả,Số tiền',
          '03/04/2026,MUA_HANG_ONLINE_SIEU_DAI_KHONG_KHOANG_TRANG_123456789012345678901234567890,-350.000',
          '05/04/2026,Lương chuyển khoản tháng 4,+18.000.000',
          '10/04/2026,GRAB CAR sân bay,-190.000',
          '31/02/2026,Dòng lỗi ngày không hợp lệ,-50.000',
        ].join('\n'),
        'utf8'
      );

      await page.locator('#csv-file-input').setInputFiles(mobileCsvPath);
      await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 3');
      await expect(page.getByTestId('preview-error-count')).toContainText('Lỗi: 1');

      // Ensure page itself does not horizontally overflow (preview table scrolls internally inside overflow-x-auto)
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
      ).toBe(false);

      await page.getByTestId('confirm-import-button').click();
      await expect(page.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 3');

      // Check Overview report on mobile
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Tổng quan' })
        .click();
      await expect(page.getByTestId('kpi-income')).toContainText('+18.000.000 VND');
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
      ).toBe(false);

      // Check Transactions list on mobile & capture final Mobile Transactions screenshot
      await page
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      await expect(
        page.getByText('MUA_HANG_ONLINE_SIEU_DAI_KHONG_KHOANG_TRANG_123456789012345678901234567890')
      ).toBeVisible();

      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth
        )
      ).toBe(false);

      await expect(
        page
          .getByRole('navigation', { name: 'Điều hướng chính' })
          .getByRole('button', { name: 'Giao dịch' })
      ).toHaveCSS('background-color', 'rgb(23, 25, 28)');

      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, 'phase7-transactions-mobile.png'),
        fullPage: true,
      });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
