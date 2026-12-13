import path from 'node:path';
import { expect, test } from '@playwright/test';

const samplePath = (name: string) => path.resolve('public/samples', name);

test.describe('Phase 2 — Nạp CSV, ánh xạ cột và xem trước lỗi', () => {
  test('uploads all 3 bank formats, switches ambiguous date format, and displays row/field errors', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();

    const fileInput = page.locator('#csv-file-input');

    // 1. Mẫu A (BOM + CRLF + multiline + ambiguous date 03/04/2026)
    await fileInput.setInputFiles(samplePath('saoke-kieu-a.csv'));
    await expect(page.getByText('Có UTF-8 BOM')).toBeVisible();
    await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 5');
    await expect(page.getByTestId('preview-error-count')).toContainText('Lỗi: 0');
    await expect(page.getByTestId('csv-ambiguity-banner')).toBeVisible();
    await expect(page.getByRole('cell', { name: '2026-04-03' })).toBeVisible();

    // Switch date format DMY -> MDY and verify 03/04/2026 updates in preview
    await page.getByLabel('Định dạng ngày').selectOption('MDY');
    await expect(page.getByRole('cell', { name: '2026-03-04' })).toBeVisible();
    await page.getByLabel('Định dạng ngày').selectOption('DMY');

    // 2. Mẫu B (semicolon, Ghi nợ / Ghi có / Mã GD)
    await fileInput.setInputFiles(samplePath('saoke-kieu-b.csv'));
    await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 5');
    await expect(page.getByLabel('Kiểu cột số tiền')).toHaveValue('debit_credit');
    await expect(page.getByRole('cell', { name: 'FT260403001' })).toBeVisible();
    await expect(page.getByRole('cell', { name: '+5.000.000 VND' })).toBeVisible();

    // 3. Mẫu C (tab, date/description/amount/type)
    await fileInput.setInputFiles(samplePath('saoke-kieu-c.csv'));
    await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 5');
    await expect(page.getByLabel('Kiểu cột số tiền')).toHaveValue('amount_with_type');
    await expect(page.getByRole('cell', { name: '+8.500.000 VND' })).toBeVisible();
    await expect(page.getByRole('cell', { name: '-135.000 VND' })).toBeVisible();

    // 4. Error sample CSV
    await fileInput.setInputFiles(samplePath('saoke-co-loi.csv'));
    await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 2');
    await expect(page.getByTestId('preview-error-count')).toContainText('Lỗi: 4');
    await expect(page.getByText('Ngày không tồn tại theo DD/MM/YYYY ("31/02/2026")')).toBeVisible();
    await expect(
      page.getByText('Số tiền vượt giới hạn số nguyên an toàn ("9007199254740993")')
    ).toBeVisible();

    // 5. Debit + Credit both positive error sample
    await fileInput.setInputFiles(samplePath('saoke-loi-ghi-no-co.csv'));
    await expect(page.getByTestId('preview-valid-count')).toContainText('Hợp lệ: 1');
    await expect(page.getByTestId('preview-error-count')).toContainText('Lỗi: 1');
    await expect(page.getByText('Một dòng không thể vừa có Ghi nợ dương vừa có Ghi có dương')).toBeVisible();
  });
});
