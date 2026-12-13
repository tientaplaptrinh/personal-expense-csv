import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const samplePath = (name: string) => path.resolve('public/samples', name);

test.describe('Phase 5 — Sao lưu JSON, khôi phục nguyên tử giữa hai phiên độc lập', () => {
  test('exports backup from session A, rejects invalid backups without harming session B data, then restores session A backup into session B', async ({
    browser,
  }) => {
    const contextA = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const contextB = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageA = await contextA.newPage();
    const pageB = await contextB.newPage();

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sochitieu-p5-'));

    try {
      // --- Session A: create rule, account, import Mẫu A, edit category manually, export JSON ---
      await pageA.goto('/');
      await pageA
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      await pageA.getByRole('button', { name: /Quy tắc/ }).click();
      await pageA.getByLabel('Từ khóa mô tả *').fill('GRAB');
      await pageA.getByLabel('Gán vào danh mục *').selectOption('cat-transport');
      await pageA.getByRole('button', { name: 'Thêm quy tắc' }).click();

      await pageA
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();
      await pageA.getByLabel('Tên tài khoản *').fill('Tài khoản Phiên A');
      await pageA.getByRole('button', { name: 'Lưu tài khoản' }).click();
      await pageA.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-a.csv'));
      await pageA.getByTestId('confirm-import-button').click();
      await expect(pageA.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5');

      await pageA
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      await pageA
        .getByLabel('Danh mục cho GRAB CAR di chuyển sân bay')
        .selectOption('cat-shopping');

      await pageA
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Sao lưu' })
        .click();

      const [download] = await Promise.all([
        pageA.waitForEvent('download'),
        pageA.getByTestId('export-backup-btn').click(),
      ]);
      const backupFile = path.join(tmpDir, 'backup-session-a.json');
      await download.saveAs(backupFile);

      // --- Session B: create distinct pre-existing data ---
      await pageB.goto('/');
      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();
      await pageB.getByLabel('Tên tài khoản *').fill('Tài khoản Phiên B');
      await pageB.getByRole('button', { name: 'Lưu tài khoản' }).click();
      await pageB.locator('#csv-file-input').setInputFiles(samplePath('saoke-kieu-b.csv'));
      await pageB.getByTestId('confirm-import-button').click();
      await expect(pageB.getByTestId('import-commit-banner')).toContainText('Đã lưu thành công 5');

      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Tổng quan' })
        .click();
      await expect(pageB.getByTestId('kpi-income')).toContainText('+5.120.000 VND');

      // Try restoring an invalid/corrupted backup file in Session B -> rejected, existing data stays intact!
      const badJsonPath = path.join(tmpDir, 'bad-backup.json');
      fs.writeFileSync(
        badJsonPath,
        JSON.stringify({ schemaVersion: 999, exportedAt: '2026-04-01T00:00:00Z', data: {} }),
        'utf8'
      );

      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Sao lưu' })
        .click();
      await pageB.locator('#backup-file-input').setInputFiles(badJsonPath);
      await expect(pageB.getByTestId('backup-validation-errors')).toBeVisible();

      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Tổng quan' })
        .click();
      await expect(pageB.getByTestId('kpi-income')).toContainText('+5.120.000 VND');

      // Now restore valid backup from Session A into Session B
      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Sao lưu' })
        .click();
      await pageB.locator('#backup-file-input').setInputFiles(backupFile);
      await expect(pageB.getByTestId('backup-valid-preview')).toContainText('5 giao dịch');
      await pageB.getByTestId('request-restore-btn').click();
      await pageB.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
      await expect(pageB.getByTestId('backup-status-banner')).toContainText('Khôi phục thành công');

      // Reload Session B and verify parity with Session A (totals, manual category, rule, import history)
      await pageB.reload();
      await expect(pageB.getByTestId('kpi-income')).toContainText('+24.350.000 VND');
      await expect(pageB.getByTestId('kpi-expense')).toContainText('-2.275.000 VND');

      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Giao dịch' })
        .click();
      await expect(
        pageB.getByLabel('Danh mục cho GRAB CAR di chuyển sân bay')
      ).toHaveValue('cat-shopping');
      await expect(pageB.getByRole('button', { name: /Quy tắc \(1\)/ })).toBeVisible();

      await pageB
        .getByRole('navigation', { name: 'Điều hướng chính' })
        .getByRole('button', { name: 'Nhập CSV' })
        .click();
      await expect(pageB.getByTestId('import-history-panel')).toContainText('saoke-kieu-a.csv');
      await expect(pageB.getByTestId('import-history-panel')).toContainText('Tài khoản Phiên A');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      await contextA.close();
      await contextB.close();
    }
  });
});
