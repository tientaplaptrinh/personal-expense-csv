import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function formatThousandDot(absInt) {
  return String(absInt).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

const TEMPLATES = [
  { desc: 'GRAB CAR di chuyển nội thành', kind: 'expense', min: 35000, max: 320000 },
  { desc: 'Siêu thị WinMart thực phẩm', kind: 'expense', min: 120000, max: 1450000 },
  { desc: 'Cà phê và ăn trưa văn phòng', kind: 'expense', min: 45000, max: 250000 },
  { desc: 'Mua sắm Shopee đồ gia dụng', kind: 'expense', min: 90000, max: 2100000 },
  { desc: 'Thanh toán tiền điện EVN', kind: 'expense', min: 450000, max: 1850000 },
  { desc: 'Lương chuyển khoản hàng tháng', kind: 'income', min: 15000000, max: 28000000 },
  { desc: 'Hoàn tiền đơn hàng khuyến mãi', kind: 'income', min: 50000, max: 650000 },
];

const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function generateDataset(rowCount, seed = 20261213) {
  const rng = mulberry32(seed + rowCount);
  const lines = ['Ngày,Mô tả,Số tiền'];

  let validCount = 0;
  let errorCount = 0;
  let totalIncome = 0;
  let totalExpense = 0;

  for (let i = 0; i < rowCount; i++) {
    const month = (i % 12) + 1;
    const maxDay = DAYS_IN_MONTH[month - 1];
    const day = Math.floor(rng() * maxDay) + 1;
    const dd = String(day).padStart(2, '0');
    const mm = String(month).padStart(2, '0');
    const tpl = TEMPLATES[Math.floor(rng() * TEMPLATES.length)];
    const stepAmt = Math.round(
      (tpl.min + rng() * (tpl.max - tpl.min)) / 1000
    ) * 1000;

    // Fixed deterministic 2% error rate (every 50th row)
    if (i % 50 === 49) {
      errorCount++;
      if (i % 100 === 49) {
        lines.push(`31/02/2026,${tpl.desc} #${i + 1},-${formatThousandDot(stepAmt)}`);
      } else {
        lines.push(`${dd}/${mm}/2026,${tpl.desc} #${i + 1},-99abc`);
      }
      continue;
    }

    validCount++;
    const signedAmt = tpl.kind === 'income' ? stepAmt : -stepAmt;
    if (signedAmt > 0) totalIncome += signedAmt;
    else totalExpense += Math.abs(signedAmt);

    const amtStr =
      signedAmt > 0
        ? `+${formatThousandDot(signedAmt)}`
        : `-${formatThousandDot(Math.abs(signedAmt))}`;

    lines.push(`${dd}/${mm}/2026,${tpl.desc} #${i + 1},${amtStr}`);
  }

  return {
    csvText: `${lines.join('\n')}\n`,
    stats: {
      rowCount,
      seed: seed + rowCount,
      validCount,
      errorCount,
      totalIncome,
      totalExpense,
      netAmount: totalIncome - totalExpense,
    },
  };
}

const isCliEntry =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  const seedArg = process.argv.find((a) => a.startsWith('--seed='));
  const baseSeed = seedArg ? Number(seedArg.split('=')[1]) : 20261213;
  const outDir = path.resolve('benchmarks/data');
  fs.mkdirSync(outDir, { recursive: true });

  const sizes = [1000, 10000, 50000];
  const manifest = {};

  for (const size of sizes) {
    const { csvText, stats } = generateDataset(size, baseSeed);
    const filePath = path.join(outDir, `bench-${size}.csv`);
    fs.writeFileSync(filePath, csvText, 'utf8');
    manifest[String(size)] = { filePath, ...stats };
    console.log(
      `Generated ${size} rows -> valid=${stats.validCount}, error=${stats.errorCount}, net=${stats.netAmount}`
    );
  }

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  );
}
