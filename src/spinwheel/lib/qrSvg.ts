/**
 * Zero-dependency QR Code generator (ISO/IEC 18004), byte mode, EC level L,
 * versions 1-5 (up to 106 UTF-8 bytes). Enough for invite links.
 * Algorithm follows the well-known reference structure (finder/alignment/timing
 * patterns, GF(256) Reed-Solomon, zigzag placement, 8 masks with penalty scoring).
 */

interface VersionSpec {
  dataCodewords: number;
  ecCodewords: number;
}

const VERSIONS: Record<number, VersionSpec> = {
  1: { dataCodewords: 19, ecCodewords: 7 },
  2: { dataCodewords: 34, ecCodewords: 10 },
  3: { dataCodewords: 55, ecCodewords: 15 },
  4: { dataCodewords: 80, ecCodewords: 20 },
  5: { dataCodewords: 108, ecCodewords: 26 },
};

export const QR_MAX_BYTES = 106;

function gfMultiply(x: number, y: number): number {
  let z = 0;
  for (let i = 7; i >= 0; i -= 1) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xff;
}

function rsDivisor(degree: number): number[] {
  const result: number[] = new Array(degree).fill(0);
  result[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i += 1) {
    for (let j = 0; j < degree; j += 1) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < degree) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}

function rsRemainder(data: number[], divisor: number[]): number[] {
  const result: number[] = new Array(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ (result.shift() as number);
    result.push(0);
    divisor.forEach((coef, i) => {
      result[i] ^= gfMultiply(coef, factor);
    });
  }
  return result;
}

function getBit(value: number, index: number): boolean {
  return ((value >>> index) & 1) !== 0;
}

export interface QrDebugResult {
  version: number;
  size: number;
  mask: number;
  modules: boolean[][];
  isFunction: boolean[][];
}

function buildCodewords(bytes: number[], version: number): number[] {
  const spec = VERSIONS[version];
  const bits: number[] = [];
  const push = (value: number, length: number) => {
    for (let i = length - 1; i >= 0; i -= 1) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, 8);
  bytes.forEach((b) => push(b, 8));
  const capacityBits = spec.dataCodewords * 8;
  push(0, Math.min(4, capacityBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  }
  for (let pad = 0xec; data.length < spec.dataCodewords; pad ^= 0xec ^ 0x11) {
    data.push(pad);
  }
  return [...data, ...rsRemainder(data, rsDivisor(spec.ecCodewords))];
}

function penaltyScore(modules: boolean[][], size: number): number {
  let result = 0;

  const scoreLine = (get: (i: number) => boolean): number => {
    let score = 0;
    let runColor = get(0);
    let runLen = 1;
    for (let i = 1; i < size; i += 1) {
      const c = get(i);
      if (c === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = c;
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);

    // Finder-like patterns 1011101 with 4 light modules on either side.
    const str = Array.from({ length: size }, (_, i) => (get(i) ? '1' : '0')).join('');
    for (const pat of ['10111010000', '00001011101']) {
      let idx = str.indexOf(pat);
      while (idx !== -1) {
        score += 40;
        idx = str.indexOf(pat, idx + 1);
      }
    }
    return score;
  };

  for (let y = 0; y < size; y += 1) result += scoreLine((x) => modules[y][x]);
  for (let x = 0; x < size; x += 1) result += scoreLine((y) => modules[y][x]);

  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) {
        result += 3;
      }
    }
  }

  let dark = 0;
  for (const row of modules) for (const m of row) if (m) dark += 1;
  const total = size * size;
  const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
  result += Math.max(0, k) * 10;
  return result;
}

function maskApplies(mask: number, x: number, y: number): boolean {
  switch (mask) {
    case 0:
      return (x + y) % 2 === 0;
    case 1:
      return y % 2 === 0;
    case 2:
      return x % 3 === 0;
    case 3:
      return (x + y) % 3 === 0;
    case 4:
      return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
    case 5:
      return ((x * y) % 2) + ((x * y) % 3) === 0;
    case 6:
      return ((((x * y) % 2) + ((x * y) % 3)) % 2) === 0;
    default:
      return ((((x + y) % 2) + ((x * y) % 3)) % 2) === 0;
  }
}

export function generateQrDebug(text: string): QrDebugResult | null {
  const bytes = Array.from(new TextEncoder().encode(text));
  if (bytes.length > QR_MAX_BYTES) return null;

  let version = 1;
  for (; version <= 5; version += 1) {
    // byte mode header = 4 + 8 bits
    const needed = Math.ceil((4 + 8 + bytes.length * 8) / 8);
    if (needed <= VERSIONS[version].dataCodewords) break;
  }
  if (version > 5) return null;

  const size = 17 + 4 * version;
  const modules: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFn = (x: number, y: number, dark: boolean) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark;
    isFunction[y][x] = true;
  };

  // Timing patterns
  for (let i = 0; i < size; i += 1) {
    setFn(6, i, i % 2 === 0);
    setFn(i, 6, i % 2 === 0);
  }
  // Finder patterns with separators
  const drawFinder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const dist = Math.max(Math.abs(dx), Math.abs(dy));
        setFn(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(3, 3);
  drawFinder(size - 4, 3);
  drawFinder(3, size - 4);
  // Alignment pattern (versions 2-5 have exactly one, at bottom-right)
  if (version >= 2) {
    const c = size - 7;
    for (let dy = -2; dy <= 2; dy += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        setFn(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
  }

  const drawFormat = (mask: number) => {
    const data = (0b01 << 3) | mask; // EC level L = 01
    let rem = data;
    for (let i = 0; i < 10; i += 1) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i += 1) setFn(8, i, getBit(bits, i));
    setFn(8, 7, getBit(bits, 6));
    setFn(8, 8, getBit(bits, 7));
    setFn(7, 8, getBit(bits, 8));
    for (let i = 9; i < 15; i += 1) setFn(14 - i, 8, getBit(bits, i));
    for (let i = 0; i < 8; i += 1) setFn(size - 1 - i, 8, getBit(bits, i));
    for (let i = 8; i < 15; i += 1) setFn(8, size - 15 + i, getBit(bits, i));
    setFn(8, size - 8, true); // dark module
  };
  drawFormat(0); // reserve format areas

  // Place codewords in zigzag order
  const codewords = buildCodewords(bytes, version);
  let bitIndex = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFunction[y][x] && bitIndex < codewords.length * 8) {
          modules[y][x] = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
          bitIndex += 1;
        }
      }
    }
  }

  const applyMask = (mask: number) => {
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        if (!isFunction[y][x] && maskApplies(mask, x, y)) {
          modules[y][x] = !modules[y][x];
        }
      }
    }
  };

  let bestMask = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 8; mask += 1) {
    applyMask(mask);
    drawFormat(mask);
    const score = penaltyScore(modules, size);
    if (score < bestScore) {
      bestScore = score;
      bestMask = mask;
    }
    applyMask(mask); // undo (XOR)
  }
  applyMask(bestMask);
  drawFormat(bestMask);

  return { version, size, mask: bestMask, modules, isFunction };
}

export function generateQrMatrix(text: string): boolean[][] | null {
  return generateQrDebug(text)?.modules ?? null;
}

export function generateQrSvg(text: string, scale = 8): string | null {
  const matrix = generateQrMatrix(text);
  if (!matrix) return null;
  const quiet = 4;
  const dim = matrix.length + quiet * 2;
  let path = '';
  matrix.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    });
  });
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" ` +
    `width="${dim * scale}" height="${dim * scale}" shape-rendering="crispEdges">` +
    `<rect width="${dim}" height="${dim}" fill="#ffffff"/>` +
    `<path d="${path}" fill="#0f172a"/></svg>`
  );
}

export function generateQrSvgDataUrl(text: string, scale = 8): string | null {
  const svg = generateQrSvg(text, scale);
  return svg ? `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` : null;
}
