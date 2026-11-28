// ════════════════════════════════════════════════════════
//  صورة تذكير حضور المعلمين (تُرسَل عبر Telegram)
//  تستخدم ألوان الموقع وخط Cairo والشعارات المرفوعة في الإعدادات
//  المتطلبات في package.json:
//    @napi-rs/canvas  و  @expo-google-fonts/cairo
// ════════════════════════════════════════════════════════
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

const FONT = 'ReminderCairo';
for (const w of ['400Regular', '600SemiBold', '700Bold', '800ExtraBold']) {
  const file = require.resolve(`@expo-google-fonts/cairo/${w}/Cairo_${w}.ttf`);
  if (!GlobalFonts.registerFromPath(file, FONT)) throw new Error('تعذّر تحميل خط Cairo');
}

// نفس قيم styles.css: ‏[primary, primary-d, primary-l, primary-m]
const ACCENTS = {
  navy:    ['#1E3A5F', '#152B47', '#E4EDF8', '#2A4F7C'],
  teal:    ['#0F766E', '#0A5D57', '#CCFBF1', '#0D9488'],
  emerald: ['#166534', '#14532D', '#DCFCE7', '#16A34A'],
  rose:    ['#9F1239', '#881337', '#FFE4E6', '#BE123C'],
  amber:   ['#92400E', '#78350F', '#FEF3C7', '#B45309'],
  slate:   ['#334155', '#1E293B', '#F1F5F9', '#475569'],
  purple:  ['#7C3AED', '#6D28D9', '#EDE9FE', '#8B5CF6'],
  cyan:    ['#0891B2', '#0E7490', '#CFFAFE', '#06B6D4'],
  orange:  ['#EA580C', '#C2410C', '#FFF7ED', '#F97316'],
  indigo:  ['#4338CA', '#3730A3', '#EEF2FF', '#6366F1'],
};

function palette(accent, dark) {
  const [primary, primaryD, primaryL, primaryM] = ACCENTS[accent] || ACCENTS.navy;
  const gold = '#B45309';
  return dark
    ? { primary, primaryD, primaryM, gold, bg: '#060A10', surface: '#0F1825', border: '#1C2A3E',
        text: '#D8E6F5', text2: '#6A85A5', heading: '#D8E6F5', row: primaryM + '33',
        error: '#FCA5A5', errorL: 'rgba(153,27,27,0.25)', success: '#86EFAC', successL: 'rgba(22,101,52,0.28)' }
    : { primary, primaryD, primaryM, gold, bg: '#ECF0F7', surface: '#FFFFFF', border: '#CBD5E6',
        text: '#111827', text2: '#4B5563', heading: primary, row: primaryL,
        error: '#991B1B', errorL: '#FEF2F2', success: '#166534', successL: '#DCFCE7' };
}

const W = 1080;
const M = 48;               // الهامش الجانبي
const INNER = W - M * 2;
const ROW_H = 76, ROW_GAP = 14;

function box(ctx, x, y, w, h, r, fill, shadow) {
  ctx.save();
  if (shadow) {
    ctx.shadowColor = 'rgba(10,20,50,0.14)';
    ctx.shadowBlur = 36;
    ctx.shadowOffsetY = 10;
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.restore();
}

const font = (ctx, size, weight) => { ctx.font = `${weight} ${size}px ${FONT}`; };

// يكتب نصاً من سطر واحد: يصغّره حتى minSize ثم يقصّه بـ … إن لم يتسع
function text(ctx, str, x, y, { size, weight = 600, color, align = 'center', max = INNER, minSize = size }) {
  let s = size;
  font(ctx, s, weight);
  while (s > minSize && ctx.measureText(str).width > max) font(ctx, --s, weight);
  if (ctx.measureText(str).width > max) {
    const chars = [...str];
    while (chars.length && ctx.measureText(chars.join('') + '…').width > max) chars.pop();
    str = chars.join('').trim() + '…';
  }
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.direction = 'rtl';
  ctx.fillText(str, x, y + s * 0.33);   // y = منتصف السطر البصري في خط Cairo
}

// كل شعار على لوحة بيضاء ليظهر بوضوح فوق أي لون — الترتيب من اليمين إلى اليسار
function drawLogos(ctx, images, y, height) {
  const pad = 14, gap = 26;
  let plates = images.map(img => ({
    img, w: Math.min(Math.max((height - pad * 2) * (img.width / img.height) + pad * 2, height), height * 2.2),
  }));
  const wanted = plates.reduce((s, p) => s + p.w, 0) + gap * (plates.length - 1);
  const k = Math.min(1, INNER / wanted);
  const h = height * k;
  let right = (W + wanted * k) / 2;
  for (const p of plates) {
    const w = p.w * k, x = right - w;
    box(ctx, x, y, w, h, 30 * k, '#FFFFFF', true);
    const s = Math.min((w - pad * 2 * k) / p.img.width, (h - pad * 2 * k) / p.img.height);
    const iw = p.img.width * s, ih = p.img.height * s;
    ctx.drawImage(p.img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    right = x - gap * k;
  }
}

/**
 * @param {object} d  { title, subtitle, date, closing, names[], missing, total, accent, dark, logos: Buffer[] }
 * @returns {Promise<{ png: Buffer, badLogos: number }>}
 */
async function renderReminderCard(d) {
  const c = palette(d.accent, d.dark);

  const images = [];
  let badLogos = 0;
  for (const buf of (d.logos || []).slice(0, 4)) {
    try {
      const img = await loadImage(buf);
      if (img.width && img.height) images.push(img); else badLogos++;
    } catch (e) { badLogos++; }
  }

  // ── حساب الارتفاعات ──
  const logoH   = 168;
  const headerH = 56 + (images.length ? logoH + 30 : 10) + 250 + 80;
  const statsY  = headerH - 64;
  const statsH  = 262;
  const bodyY   = statsY + statsH + 32;

  const columns = d.names.length > 6 ? 2 : 1;
  const rows    = Math.ceil(d.names.length / columns);
  const more    = d.missing - d.names.length;
  const bodyH   = d.missing
    ? 128 + rows * (ROW_H + ROW_GAP) + (more > 0 ? 56 : 0) + 22
    : 300;
  const footerH = d.missing ? 150 : 60;
  const H = Math.round(bodyY + bodyH + footerH);

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, W, H);

  // ── الترويسة ──
  const grad = ctx.createLinearGradient(W, 0, 0, headerH);
  grad.addColorStop(0, c.primaryM);
  grad.addColorStop(0.55, c.primary);
  grad.addColorStop(1, c.primaryD);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, W, headerH, [0, 0, 56, 56]);
  ctx.clip();
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, headerH);
  ctx.fillStyle = 'rgba(255,255,255,0.06)';
  for (const [x, y, r] of [[W - 40, 40, 220], [70, headerH - 30, 260], [W - 230, headerH, 110]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();

  let y = 56;
  if (images.length) { drawLogos(ctx, images, y, logoH); y += logoH + 30; } else y += 10;

  text(ctx, d.title, W / 2, y + 48, { size: 68, weight: 800, color: '#FFFFFF', minSize: 44 });
  text(ctx, d.subtitle, W / 2, y + 128, { size: 36, weight: 600, color: 'rgba(255,255,255,0.88)', minSize: 26 });

  font(ctx, 32, 700);
  ctx.direction = 'rtl';
  const pillW = Math.min(ctx.measureText(d.date).width + 72, INNER);
  box(ctx, (W - pillW) / 2, y + 176, pillW, 66, 33, c.gold);
  text(ctx, d.date, W / 2, y + 209, { size: 32, weight: 700, color: '#FFFFFF', max: pillW - 40, minSize: 24 });

  // ── الأرقام ──
  box(ctx, M, statsY, INNER, statsH, 36, c.surface, true);
  const present = d.total - d.missing;
  const stats = [   // من اليمين إلى اليسار
    { n: d.missing, label: 'لم يُسجَّل حضورهم', color: d.missing ? c.error : c.text2, bg: d.missing ? c.errorL : c.row },
    { n: present,   label: 'سُجِّل حضورهم',     color: c.success, bg: c.successL },
    { n: d.total,   label: 'إجمالي المعلمين',   color: c.heading, bg: c.row },
  ];
  const tileW = (INNER - 28 * 2 - 20 * 2) / 3;
  stats.forEach((s, i) => {
    const x = W - M - 28 - tileW - i * (tileW + 20);
    box(ctx, x, statsY + 26, tileW, 164, 26, s.bg);
    text(ctx, String(s.n), x + tileW / 2, statsY + 86, { size: 80, weight: 800, color: s.color });
    text(ctx, s.label, x + tileW / 2, statsY + 154, { size: 28, weight: 700, color: s.color, max: tileW - 20, minSize: 20 });
  });
  // شريط التقدم (يمتلئ من اليمين)
  const barX = M + 28, barW = INNER - 56, barY = statsY + 218;
  box(ctx, barX, barY, barW, 18, 9, c.border);
  if (d.total && present) {
    const fw = Math.max(18, barW * present / d.total);
    box(ctx, barX + barW - fw, barY, fw, 18, 9, '#16A34A');
  }

  // ── القائمة أو حالة الاكتمال ──
  box(ctx, M, bodyY, INNER, bodyH, 36, c.surface, true);
  if (d.missing) {
    box(ctx, W - M - 40, bodyY + 38, 10, 52, 5, c.gold);
    text(ctx, 'لم يُسجَّل حضورهم', W - M - 70, bodyY + 64, { size: 40, weight: 800, color: c.heading, align: 'right' });

    const colW = (INNER - 28 * 2 - (columns - 1) * 18) / columns;
    d.names.forEach((name, i) => {
      const col = i % columns, row = Math.floor(i / columns);
      const x = W - M - 28 - colW - col * (colW + 18);
      const ry = bodyY + 128 + row * (ROW_H + ROW_GAP);
      box(ctx, x, ry, colW, ROW_H, 20, c.row);
      const cx = x + colW - 42, cy = ry + ROW_H / 2;
      ctx.fillStyle = c.primary;
      ctx.beginPath(); ctx.arc(cx, cy, 24, 0, Math.PI * 2); ctx.fill();
      text(ctx, String(i + 1), cx, cy, { size: 24, weight: 700, color: '#FFFFFF' });
      text(ctx, name, x + colW - 84, cy, { size: 31, weight: 700, color: c.text, align: 'right', max: colW - 106, minSize: 25 });
    });
    if (more > 0) {
      text(ctx, `… و${more} آخرين`, W / 2, bodyY + 128 + rows * (ROW_H + ROW_GAP) + 20, { size: 30, weight: 700, color: c.text2 });
    }

    const fy = bodyY + bodyH + 72;
    text(ctx, d.closing, W / 2, fy, { size: 40, weight: 800, color: c.heading, minSize: 28 });
    box(ctx, W / 2 - 60, fy + 42, 120, 8, 4, c.gold);
  } else {
    const cy = bodyY + 108;
    ctx.fillStyle = d.total ? '#16A34A' : c.primary;
    ctx.beginPath(); ctx.arc(W / 2, cy, 66, 0, Math.PI * 2); ctx.fill();
    if (d.total) {
      ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(W / 2 - 30, cy + 2); ctx.lineTo(W / 2 - 8, cy + 24); ctx.lineTo(W / 2 + 32, cy - 20); ctx.stroke();
    } else {
      text(ctx, '!', W / 2, cy, { size: 76, weight: 800, color: '#FFFFFF' });
    }
    text(ctx, d.total ? 'تم تسجيل حضور جميع المعلمين' : 'لا يوجد معلمون مسجَّلون في النظام بعد',
      W / 2, bodyY + 230, { size: 40, weight: 800, color: c.heading, max: INNER - 60, minSize: 28 });
  }

  return { png: await canvas.encode('png'), badLogos };
}

module.exports = { renderReminderCard, ACCENTS };
