import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';

const SCREENSHOT_DIR =
  process.env.SCREENSHOT_DIR ??
  'C:/Users/DELL INSPIRON 5515/.gemini/antigravity/brain/050570ba-f9cd-4e1b-a22b-31bf25783848/screenshots';

test.describe('Phase 1 — Dashboard mẫu & Responsive', () => {
  test('verifies two months against fixture totals, empty state, keyboard nav, and captures desktop & mobile screenshots', async ({
    page,
  }) => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

    // 1. Desktop 1440x900
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Tổng quan thu chi' })).toBeVisible();

    // Month 2026-12 exact fixture totals
    const monthSelect = page.getByLabel('Kỳ báo cáo');
    await expect(monthSelect).toHaveValue('2026-12');
    await expect(page.getByTestId('kpi-income')).toContainText('+23.950.000 VND');
    await expect(page.getByTestId('kpi-expense')).toContainText('-9.933.000 VND');
    await expect(page.getByTestId('kpi-net')).toContainText('+14.017.000 VND');

    // No horizontal overflow on desktop
    const desktopOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(desktopOverflow).toBe(false);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase1-dashboard-desktop.png'),
      fullPage: true,
    });

    // Switch to 2026-10 and verify exact fixture totals
    await monthSelect.selectOption('2026-10');
    await expect(page.getByTestId('kpi-income')).toContainText('+22.340.000 VND');
    await expect(page.getByTestId('kpi-expense')).toContainText('-9.505.000 VND');
    await expect(page.getByTestId('kpi-net')).toContainText('+12.835.000 VND');

    // Keyboard navigation between tabs
    await page.getByRole('button', { name: 'Giao dịch' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { name: 'Danh sách giao dịch' })).toBeVisible();
    await expect(
      page.getByRole('cell', { name: 'Lương tháng 10 - Công ty Minh Tâm' })
    ).toBeVisible();

    await page.getByRole('button', { name: 'Nhập CSV' }).click();
    await expect(page.getByRole('heading', { name: 'Nhập sao kê CSV' })).toBeVisible();

    // Verify empty state toggle
    await page.getByRole('button', { name: 'Tổng quan' }).click();
    await page.getByRole('button', { name: 'Trạng thái trống' }).click();
    await expect(page.getByTestId('empty-state')).toBeVisible();
    await page.getByRole('button', { name: 'Xem dữ liệu mẫu (Demo)' }).click();
    await expect(page.getByTestId('kpi-income')).toBeVisible();

    // 2. Mobile 390x844
    await page.setViewportSize({ width: 390, height: 844 });
    await monthSelect.selectOption('2026-12');
    await expect(page.getByTestId('kpi-income')).toContainText('+23.950.000 VND');

    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileOverflow).toBe(false);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, 'phase1-dashboard-mobile.png'),
      fullPage: true,
    });

    // Check Transactions mobile cards have no horizontal overflow
    await page.getByRole('button', { name: 'Giao dịch' }).click();
    await expect(page.getByRole('heading', { name: 'Danh sách giao dịch' })).toBeVisible();
    const mobileTxOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(mobileTxOverflow).toBe(false);
  });
});
