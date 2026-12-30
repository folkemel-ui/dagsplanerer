'use strict';
/* Leser vakter fra et skjermbilde av månedskalenderen i vaktappen.
   Alt skjer på enheten: finner rutenettet, leser sifrene i hver rute og
   bruker dagtallene til å finne ut hvilken måned bildet viser. */
const Scan = (() => {
  const TW = 14, TH = 16;
  // Sifrene 0–9 som TW×TH gråtonebilder, ett heksadesimalt tegn per punkt
  const TEMPLATES = [
    '00015bdda510000006ddbbdd6000004cd6447db300018d744448d80002bc433435db1002cb433334cc2003da444444bc2003d9444444ad2003d9444444ad2003d9434444bd2002cb444444cc2001bc544335db10018d744449d700004bc7447ec2000016ddbbed500000015acda41000',
    '0000003aee3000000014befe300000029ec6ce30000003db42ce300000026201ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ce300000000001ab3000',
    '000159cca510000018eeccee8100006eb3114ce60001be400006ea1001a9100003eb100011000005e9000000000019e600000000006ea20000000005dc30000000004dd40000000003cd50000000003cd50000000003bd60000000002ae711111100019febaaaaaa1001beeeeeeeed10',
    '00137acca73100014bedbceeb310129ea3224be82223cd422226eb322365222225db222211122228d722211112458c921211223bdec732012222279abda4112211112228eb202221111113be402374211102ae4113ea211212bd3122ad722238da22225cedbcdeb42222248cddc84222',
    '00000019eea1000000003deea100000001bd7da100000017e74da10000005db24da1000002be504da1000006ea104da100002bc3004da100019d51004da10005d910004da1000be833337db4300dedccccdeedc007888888aed870000011114da100000000004da100000000004c9100',
    '005dddddddd600006ecaaaaaa400007d4000000000018d300000000001ac201100000001bc258983100001cc9eeeed710001cec6337de60001ba200006db100011000001ae3000000000009e300185000001ae3002db200004dc2001ae92103be710003beeccee910000037bcca61000',
    '00015addc830000007eea9cec400004ec40018eb1001ae5000018a2002ec100000010005e9025663000006f76ceeed710006e9da547de80007fe810005dd3006fd2000008e6005fb0000006f7004ec1000007f7001be500002be40005ec4102aeb100018eebbdec300000159bcb72000',
    '03dddddddddd3002abbbbbbbef400000000002bc200000000016d710000000003bb300000000018e810000000002cd400000000018e910000000002dc300000000008e710000000002cc300000000017e700000000004cd200000000018e810000000005dc300000000007c810000000',
    '00026abca72000002aeecbeea200018ea3112aea1002cd400003dd3002cd200001cd3001ae500004db10003cd7336cc4000003beeeeb4000003aecaaceb40002be721116dc2005e90000018e5006f70000005e7005e91000008e6003dd710016dd40006decaabed71000149cddca4100',
    '00028cdb941000003cec9add710001be91014cd50004eb100005ea1005f7000001cd2005e6000002de4004e9000003ee5002dd60002aee50006ed966bc9e500015beeda48e400000245311ae200021000002dc1003ca200007e80001ae92116dc300002aedcdec500000016aba730000',
  ];

  function luminance({ data, width, height }) {
    const g = new Uint8Array(width * height);
    for (let i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (data[j] * 299 + data[j + 1] * 587 + data[j + 2] * 114) / 1000;
    return g;
  }

  /** Finner vannrette linjer med lik avstand. Returnerer y-verdiene, øverst til nederst. */
  function findRows(g, W, H) {
    const lines = [];
    let from = -1;
    for (let y = 0; y <= H; y++) {
      let n = 0;
      if (y < H) for (let x = 0; x < W; x++) { const v = g[y * W + x]; if (v > 150 && v < 234) n++; }
      const isLine = n > W * 0.85;
      if (isLine && from < 0) from = y;
      if (!isLine && from >= 0) { if (y - from <= Math.max(4, W * 0.012)) lines.push((from + y - 1) / 2); from = -1; }
    }
    const cell = W / 7;
    let best = [];
    for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) {
      const step = lines[j] - lines[i];
      if (step < cell * 0.8 || step > cell * 2.6) continue;
      const run = [lines[i], lines[j]];
      for (;;) {
        const next = lines.find(y => Math.abs(y - run.at(-1) - step) < step * 0.03);
        if (next === undefined) break;
        run.push(next);
      }
      if (run.length > best.length) best = run;
    }
    return best.length >= 5 ? best.slice(0, 7) : null;
  }

  /** Sammenhengende tegn i et utsnitt, som normaliserte bilder. */
  function glyphs(g, W, x0, y0, x1, y1) {
    const w = x1 - x0, hgt = y1 - y0, hist = new Uint32Array(256);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hist[g[y * W + x]]++;
    const bg = hist.indexOf(Math.max(...hist));
    const diff = new Uint8Array(w * hgt);
    let max = 0;
    for (let y = 0; y < hgt; y++) for (let x = 0; x < w; x++) {
      const d = Math.abs(g[(y + y0) * W + x + x0] - bg);
      diff[y * w + x] = d; if (d > max) max = d;
    }
    if (max < 60) return [];
    const seen = new Uint8Array(w * hgt), out = [];
    for (let i = 0; i < diff.length; i++) {
      if (seen[i] || diff[i] < max / 2) continue;
      const stack = [i]; seen[i] = 1;
      let l = w, r = 0, t = hgt, b = 0;
      while (stack.length) {
        const p = stack.pop(), px = p % w, py = (p - px) / w;
        l = Math.min(l, px); r = Math.max(r, px); t = Math.min(t, py); b = Math.max(b, py);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const nx = px + dx, ny = py + dy, q = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= hgt || seen[q] || diff[q] < max / 2) continue;
          seen[q] = 1; stack.push(q);
        }
      }
      const gw = r - l + 1, gh = b - t + 1;
      out.push({ x: l, y: t, w: gw, h: gh, bitmap: () => normalise(diff, w, l, t, gw, gh, max) });
    }
    return out;
  }

  function normalise(diff, w, l, t, gw, gh, max) {
    const out = new Float32Array(TW * TH), scale = gh / TH, left = l + gw / 2 - TW * scale / 2, N = 4;
    for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) {
      let sum = 0;
      for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) {
        const sx = Math.floor(left + (x + (b + 0.5) / N) * scale), sy = Math.floor(t + (y + (a + 0.5) / N) * scale);
        if (sx >= l && sx < l + gw && sy < t + gh) sum += diff[sy * w + sx];
      }
      out[y * TW + x] = Math.min(1, sum / (N * N * max));
    }
    return out;
  }

  const unpacked = TEMPLATES.map(s => Float32Array.from(s, c => parseInt(c, 16) / 15));
  /** Gjenkjenner ett siffer. Returnerer null når tegnet ikke ligner nok, eller er tvetydig. */
  function digit(glyph) {
    if (glyph.w > glyph.h * 0.95) return null;
    const v = glyph.bitmap(), scores = unpacked.map((t, d) => {
      let dot = 0, a = 0, b = 0;
      for (let i = 0; i < v.length; i++) { dot += v[i] * t[i]; a += v[i] * v[i]; b += t[i] * t[i]; }
      return { d, s: dot / Math.sqrt(a * b) };
    }).sort((p, q) => q.s - p.s);
    return scores[0].s > 0.86 && scores[0].s - scores[1].s > 0.015 ? scores[0].d : null;
  }

  function readNumber(gs) {
    const ds = gs.sort((a, b) => a.x - b.x).map(digit);
    return ds.length && ds.length <= 2 && !ds.includes(null) ? Number(ds.join('')) : null;
  }

  /** Klokkeslettene i en rute: [] når tom, null når teksten ikke lar seg lese. */
  function readTimes(gs) {
    if (!gs.length) return [];
    const tall = Math.max(...gs.map(c => c.h));
    // Kolon og bindestrek er lave og hoppes over
    const chars = gs.filter(c => c.h > tall * 0.6).sort((a, b) => a.y - b.y);
    const lines = [];
    for (const c of chars) {
      const line = lines.at(-1);
      if (line && Math.abs(c.y - line[0].y) < tall * 0.5) line.push(c); else lines.push([c]);
    }
    const ds = lines.flatMap(line => line.sort((a, b) => a.x - b.x).map(digit));
    if (ds.includes(null) || ds.length % 8) return null;
    const shifts = [];
    for (let i = 0; i < ds.length; i += 8) {
      const [a, b] = [ds.slice(i, i + 4), ds.slice(i + 4, i + 8)].map(q => `${q[0]}${q[1]}:${q[2]}${q[3]}`);
      const ok = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
      if (!ok(a) || !ok(b)) return null;
      shifts.push({ start: a, end: b });
    }
    return shifts;
  }

  /** Måneden som passer best med dagtallene; nærmeste måned vinner ved likhet. */
  function findMonth(numbers, today) {
    let best = null;
    for (const k of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, 8, 9, 10, 11, 12]) {
      const first = new Date(today.getFullYear(), today.getMonth() + k, 1);
      const offset = (first.getDay() + 6) % 7;
      const days = numbers.map((_, i) => new Date(first.getFullYear(), first.getMonth(), 1 - offset + i));
      const hits = numbers.filter((n, i) => n === days[i].getDate()).length;
      if (!best || hits > best.hits) best = { hits, first, days };
    }
    const read = numbers.filter(n => n !== null).length;
    return read >= 20 && best.hits >= read * 0.9 ? best : null;
  }

  /** @returns {{error: string} | {year, month, shifts: {day, start, end}[], unread: number[]}} month er 1–12 */
  function read(image, today = new Date()) {
    const { width: W, height: H } = image, g = luminance(image), rows = findRows(g, W, H);
    if (!rows) return { error: 'Fant ikke rutenettet. Bruk et skjermbilde av hele månedsvisningen, uten beskjæring.' };
    const cells = [];
    for (let r = 0; r + 1 < rows.length; r++) for (let c = 0; c < 7; c++) {
      const top = Math.ceil(rows[r]) + 2, bottom = Math.floor(rows[r + 1]) - 2, split = Math.round(top + (bottom - top) * 0.24);
      const x0 = Math.round(c * W / 7) + (c ? 3 : 0), x1 = Math.min(W, Math.round((c + 1) * W / 7) + 1);
      cells.push({ number: readNumber(glyphs(g, W, x0, top, x1, split)), times: readTimes(glyphs(g, W, x0, split, x1 - 5, bottom)) });
    }
    const found = findMonth(cells.map(c => c.number), today);
    if (!found) return { error: 'Klarte ikke å lese datoene i bildet. Prøv et nytt skjermbilde av månedsvisningen.' };
    const shifts = [], unread = [];
    cells.forEach(({ times }, i) => {
      const d = found.days[i];
      if (d.getMonth() !== found.first.getMonth()) return;
      if (times) times.forEach(t => shifts.push({ day: d.getDate(), ...t })); else unread.push(d.getDate());
    });
    return { year: found.first.getFullYear(), month: found.first.getMonth() + 1, shifts, unread };
  }

  return { read, _test: { luminance, findRows, glyphs, TW, TH } };
})();
if (typeof module !== 'undefined') module.exports = Scan;
