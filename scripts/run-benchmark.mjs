import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from '@playwright/test';

function resolveChromiumExecutable() {
  try {
    const def = chromium.executablePath();
    if (def && fs.existsSync(def)) return def;
  } catch {
    // fallback
  }
  const cache = path.join(os.homedir(), 'AppData', 'Local', 'ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  const dirs = fs
    .readdirSync(cache)
    .filter((d) => d.startsWith('chromium-') && !d.includes('headless'))
    .sort()
    .reverse();
  for (const dir of dirs) {
    const exe = path.join(cache, dir, 'chrome-win64', 'chrome.exe');
    if (fs.existsSync(exe)) return exe;
  }
  return undefined;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 !== 0
    ? sorted[mid]
    : Math.round(((sorted[mid - 1] + sorted[mid]) / 2) * 100) / 100;
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Preview server failed to respond at ${url}`);
}

function formatExpectedVnd(val) {
  const abs = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(
    Math.abs(val)
  );
  if (val < 0) return `-${abs} VND`;
  if (val > 0) return `+${abs} VND`;
  return `${abs} VND`;
}

async function runSingleTrial(browser, baseUrl, filePath, expected) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();

  try {
    await page.goto(baseUrl);
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Nhập CSV' })
      .click();

    await page.getByLabel('Tên tài khoản *').fill('Bench Account');
    await page.getByRole('button', { name: 'Lưu tài khoản' }).click();

    // 1. Measure file select -> preview ready + probe main-thread max frame stall during 50k parse
    await page.evaluate(() => {
      window.__maxFrameGapMs = 0;
      window.__lastFrameTs = performance.now();
      window.__probeRunning = true;
      function tick(now) {
        const gap = now - window.__lastFrameTs;
        if (gap > window.__maxFrameGapMs) window.__maxFrameGapMs = gap;
        window.__lastFrameTs = now;
        if (window.__probeRunning) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });

    const t0 = performance.now();
    await page.locator('#csv-file-input').setInputFiles(filePath);
    await page.getByTestId('confirm-import-button').waitFor({ state: 'visible', timeout: 60000 });
    const previewMs = Math.round((performance.now() - t0) * 100) / 100;

    const maxPreviewFrameGapMs = await page.evaluate(() => {
      window.__probeRunning = false;
      return Math.round(window.__maxFrameGapMs * 100) / 100;
    });

    const validText = await page.getByTestId('preview-valid-count').textContent();
    const errorText = await page.getByTestId('preview-error-count').textContent();
    if (
      !validText?.includes(String(expected.validCount)) ||
      !errorText?.includes(String(expected.errorCount))
    ) {
      throw new Error(
        `Count mismatch for ${expected.rowCount}: got valid="${validText}", error="${errorText}"`
      );
    }

    // 2. Measure confirm click -> saved to IndexedDB + banner visible
    const t1 = performance.now();
    await page.getByTestId('confirm-import-button').click();
    await page.getByTestId('import-commit-banner').waitFor({ state: 'visible', timeout: 120000 });
    const commitMs = Math.round((performance.now() - t1) * 100) / 100;

    // 3. Navigate to Transactions & verify Dashboard totals + measure filter update
    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Tổng quan' })
      .click();
    const incomeText = await page.getByTestId('kpi-income').textContent();
    const expenseText = await page.getByTestId('kpi-expense').textContent();
    const expectedIncomeStr = formatExpectedVnd(expected.totalIncome);
    const expectedExpenseStr = formatExpectedVnd(-expected.totalExpense);
    if (!incomeText?.includes(expectedIncomeStr) || !expenseText?.includes(expectedExpenseStr)) {
      throw new Error(
        `Total mismatch: expected income=${expectedIncomeStr}, expense=${expectedExpenseStr}, got income="${incomeText}", expense="${expenseText}"`
      );
    }

    await page
      .getByRole('navigation', { name: 'Điều hướng chính' })
      .getByRole('button', { name: 'Giao dịch' })
      .click();

    const t2 = performance.now();
    await page.getByLabel('Tìm theo mô tả / mã giao dịch').fill('GRAB');
    await page.waitForFunction(
      () => {
        const heading = document.querySelector('#transactions-heading')?.nextElementSibling?.textContent ?? '';
        return !heading.includes('49000 /') && !heading.includes('9800 /') && !heading.includes('980 /');
      },
      { timeout: 30000 }
    );
    const filterMs = Math.round((performance.now() - t2) * 100) / 100;

    return { previewMs, maxPreviewFrameGapMs, commitMs, filterMs };
  } finally {
    await context.close();
  }
}

async function main() {
  const labelArg = process.argv.find((a) => a.startsWith('--label='));
  const label = labelArg ? labelArg.split('=')[1] : 'run';

  const manifestPath = path.resolve('benchmarks/data/manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Missing benchmarks/data/manifest.json. Run npm.cmd run benchmark:gen first.');
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));

  const port = 4179;
  const baseUrl = `http://127.0.0.1:${port}`;
  const viteBin = path.resolve('node_modules/vite/bin/vite.js');
  const server = spawn(process.execPath, [viteBin, 'preview', '--port', String(port), '--host', '127.0.0.1'], {
    stdio: 'ignore',
  });

  try {
    await waitForServer(baseUrl);
    const executablePath = resolveChromiumExecutable();
    const browser = await chromium.launch({
      headless: true,
      executablePath,
    });

    const cpuInfo = os.cpus()[0]?.model ?? 'Unknown CPU';
    const report = {
      label,
      timestamp: new Date().toISOString(),
      environment: {
        os: `${os.platform()} ${os.release()} (${os.arch()})`,
        cpu: `${cpuInfo} (${os.cpus().length} cores)`,
        totalMemGb: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
        nodeVersion: process.version,
        browserVersion: browser.version(),
      },
      results: {},
    };

    try {
      for (const sizeKey of ['1000', '10000', '50000']) {
        const entry = manifest[sizeKey];
        const trials = [];
        for (let i = 0; i < 3; i++) {
          const metrics = await runSingleTrial(browser, baseUrl, entry.filePath, entry);
          trials.push(metrics);
          console.log(
            `[${label}] ${sizeKey} rows trial ${i + 1}/3: preview=${metrics.previewMs}ms, commit=${metrics.commitMs}ms, filter=${metrics.filterMs}ms`
          );
        }
        report.results[sizeKey] = {
          validCount: entry.validCount,
          errorCount: entry.errorCount,
          netAmount: entry.netAmount,
          trials,
          medianPreviewMs: median(trials.map((t) => t.previewMs)),
          medianMaxFrameGapMs: median(trials.map((t) => t.maxPreviewFrameGapMs)),
          medianCommitMs: median(trials.map((t) => t.commitMs)),
          medianFilterMs: median(trials.map((t) => t.filterMs)),
        };
      }
    } finally {
      await browser.close();
    }

    const outReportPath = path.resolve(`benchmarks/report-${label}.json`);
    fs.writeFileSync(outReportPath, JSON.stringify(report, null, 2), 'utf8');
    console.log('Saved benchmark report:', outReportPath);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    server.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
