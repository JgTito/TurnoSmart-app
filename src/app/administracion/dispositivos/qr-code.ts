const ECC_CODEWORDS_PER_BLOCK_LOW = [
  0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28
];

const NUM_ERROR_CORRECTION_BLOCKS_LOW = [
  0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8
];

class BitBuffer {
  readonly bits: number[] = [];

  get length(): number {
    return this.bits.length;
  }

  appendBits(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i--) {
      this.bits.push((value >>> i) & 1);
    }
  }

  toBytes(): number[] {
    const result: number[] = [];
    for (let i = 0; i < this.bits.length; i += 8) {
      let value = 0;
      for (let j = 0; j < 8; j++) {
        value = (value << 1) | (this.bits[i + j] ?? 0);
      }
      result.push(value);
    }

    return result;
  }
}

class QrMatrix {
  readonly size: number;
  readonly modules: boolean[][];
  private readonly isFunction: boolean[][];

  constructor(private readonly version: number) {
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, () => Array(this.size).fill(false));
    this.isFunction = Array.from({ length: this.size }, () => Array(this.size).fill(false));
    this.drawFunctionPatterns();
  }

  drawCodewords(codewords: number[], mask: number): void {
    let bitIndex = 0;
    let upwards = true;

    for (let right = this.size - 1; right >= 1; right -= 2) {
      if (right === 6) {
        right--;
      }

      for (let vertical = 0; vertical < this.size; vertical++) {
        const y = upwards ? this.size - 1 - vertical : vertical;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (this.isFunction[y][x]) {
            continue;
          }

          let dark = false;
          if (bitIndex < codewords.length * 8) {
            dark = (((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) !== 0);
          }
          if (maskApplies(mask, x, y)) {
            dark = !dark;
          }

          this.modules[y][x] = dark;
          bitIndex++;
        }
      }

      upwards = !upwards;
    }

    this.drawFormatBits(mask);
  }

  penaltyScore(): number {
    let result = 0;

    for (let y = 0; y < this.size; y++) {
      result += this.countRunPenalty(this.modules[y]);
    }

    for (let x = 0; x < this.size; x++) {
      const column = this.modules.map(row => row[x]);
      result += this.countRunPenalty(column);
    }

    for (let y = 0; y < this.size - 1; y++) {
      for (let x = 0; x < this.size - 1; x++) {
        const color = this.modules[y][x];
        if (
          color === this.modules[y][x + 1] &&
          color === this.modules[y + 1][x] &&
          color === this.modules[y + 1][x + 1]
        ) {
          result += 3;
        }
      }
    }

    const finderPattern = [true, false, true, true, true, false, true, false, false, false, false];
    for (let y = 0; y < this.size; y++) {
      result += this.countPatternPenalty(this.modules[y], finderPattern);
    }

    for (let x = 0; x < this.size; x++) {
      result += this.countPatternPenalty(this.modules.map(row => row[x]), finderPattern);
    }

    const dark = this.modules.flat().filter(Boolean).length;
    const total = this.size * this.size;
    const balancePenalty = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    return result + Math.max(0, balancePenalty) * 10;
  }

  private countRunPenalty(values: boolean[]): number {
    let result = 0;
    let runColor = values[0];
    let runLength = 1;

    for (let i = 1; i < values.length; i++) {
      if (values[i] === runColor) {
        runLength++;
        if (runLength === 5) {
          result += 3;
        } else if (runLength > 5) {
          result++;
        }
      } else {
        runColor = values[i];
        runLength = 1;
      }
    }

    return result;
  }

  private countPatternPenalty(values: boolean[], pattern: boolean[]): number {
    let result = 0;
    for (let i = 0; i <= values.length - pattern.length; i++) {
      const matches = pattern.every((value, index) => values[i + index] === value);
      const inverse = pattern.every((value, index) => values[i + index] === !value);
      if (matches || inverse) {
        result += 40;
      }
    }

    return result;
  }

  private drawFunctionPatterns(): void {
    this.drawFinderPattern(3, 3);
    this.drawFinderPattern(this.size - 4, 3);
    this.drawFinderPattern(3, this.size - 4);

    const alignments = getAlignmentPatternPositions(this.version);
    for (const x of alignments) {
      for (const y of alignments) {
        if (
          (x === 6 && y === 6) ||
          (x === 6 && y === this.size - 7) ||
          (x === this.size - 7 && y === 6)
        ) {
          continue;
        }
        this.drawAlignmentPattern(x, y);
      }
    }

    for (let i = 0; i < this.size; i++) {
      if (!this.isFunction[6][i]) {
        this.setFunctionModule(i, 6, i % 2 === 0);
      }
      if (!this.isFunction[i][6]) {
        this.setFunctionModule(6, i, i % 2 === 0);
      }
    }

    this.drawFormatBits(0);
    this.drawVersion();
  }

  private drawFinderPattern(centerX: number, centerY: number): void {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = centerX + dx;
        const y = centerY + dy;
        if (x < 0 || x >= this.size || y < 0 || y >= this.size) {
          continue;
        }

        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        this.setFunctionModule(x, y, distance !== 2 && distance !== 4);
      }
    }
  }

  private drawAlignmentPattern(centerX: number, centerY: number): void {
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        this.setFunctionModule(centerX + dx, centerY + dy, distance !== 1);
      }
    }
  }

  private drawFormatBits(mask: number): void {
    const data = (1 << 3) | mask;
    let remainder = data;
    for (let i = 0; i < 10; i++) {
      remainder = (remainder << 1) ^ (((remainder >>> 9) & 1) * 0x537);
    }
    const bits = ((data << 10) | remainder) ^ 0x5412;

    for (let i = 0; i <= 5; i++) {
      this.setFunctionModule(8, i, bit(bits, i));
    }
    this.setFunctionModule(8, 7, bit(bits, 6));
    this.setFunctionModule(8, 8, bit(bits, 7));
    this.setFunctionModule(7, 8, bit(bits, 8));
    for (let i = 9; i < 15; i++) {
      this.setFunctionModule(14 - i, 8, bit(bits, i));
    }

    for (let i = 0; i < 8; i++) {
      this.setFunctionModule(this.size - 1 - i, 8, bit(bits, i));
    }
    for (let i = 8; i < 15; i++) {
      this.setFunctionModule(8, this.size - 15 + i, bit(bits, i));
    }
    this.setFunctionModule(8, this.size - 8, true);
  }

  private drawVersion(): void {
    if (this.version < 7) {
      return;
    }

    let remainder = this.version;
    for (let i = 0; i < 12; i++) {
      remainder = (remainder << 1) ^ (((remainder >>> 11) & 1) * 0x1f25);
    }
    const bits = (this.version << 12) | remainder;

    for (let i = 0; i < 18; i++) {
      const color = bit(bits, i);
      const a = this.size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      this.setFunctionModule(a, b, color);
      this.setFunctionModule(b, a, color);
    }
  }

  private setFunctionModule(x: number, y: number, dark: boolean): void {
    this.modules[y][x] = dark;
    this.isFunction[y][x] = true;
  }
}

export function crearQrSvg(text: string, scale = 5, border = 4): string {
  const bytes = Array.from(new TextEncoder().encode(text));
  const version = chooseVersion(bytes.length);
  const dataCodewords = encodeDataCodewords(bytes, version);
  const codewords = addErrorCorrection(dataCodewords, version);
  let bestMatrix: QrMatrix | null = null;
  let bestPenalty = Number.POSITIVE_INFINITY;

  for (let mask = 0; mask < 8; mask++) {
    const matrix = new QrMatrix(version);
    matrix.drawCodewords(codewords, mask);
    const penalty = matrix.penaltyScore();
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMatrix = matrix;
    }
  }

  if (!bestMatrix) {
    throw new Error('No se pudo generar el QR.');
  }

  return toSvg(bestMatrix.modules, scale, border);
}

function chooseVersion(byteLength: number): number {
  for (let version = 1; version < ECC_CODEWORDS_PER_BLOCK_LOW.length; version++) {
    const charCountBits = version < 10 ? 8 : 16;
    const requiredBits = 4 + charCountBits + byteLength * 8;
    if (requiredBits <= getNumDataCodewords(version) * 8) {
      return version;
    }
  }

  throw new Error('El payload del QR es demasiado largo.');
}

function encodeDataCodewords(bytes: number[], version: number): number[] {
  const buffer = new BitBuffer();
  const capacityBits = getNumDataCodewords(version) * 8;
  buffer.appendBits(0b0100, 4);
  buffer.appendBits(bytes.length, version < 10 ? 8 : 16);

  for (const byte of bytes) {
    buffer.appendBits(byte, 8);
  }

  if (buffer.length > capacityBits) {
    throw new Error('El payload del QR excede la capacidad disponible.');
  }

  buffer.appendBits(0, Math.min(4, capacityBits - buffer.length));
  buffer.appendBits(0, (8 - (buffer.length % 8)) % 8);

  const result = buffer.toBytes();
  for (let padByte = 0xec; result.length < getNumDataCodewords(version); padByte ^= 0xec ^ 0x11) {
    result.push(padByte);
  }

  return result;
}

function addErrorCorrection(data: number[], version: number): number[] {
  const rawCodewords = Math.floor(getNumRawDataModules(version) / 8);
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS_LOW[version];
  const blockEccLen = ECC_CODEWORDS_PER_BLOCK_LOW[version];
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);
  const generator = reedSolomonGenerator(blockEccLen);
  const blocks: number[][] = [];
  let offset = 0;

  for (let i = 0; i < numBlocks; i++) {
    const dataLength = shortBlockLen - blockEccLen + (i < numShortBlocks ? 0 : 1);
    const dataBlock = data.slice(offset, offset + dataLength);
    offset += dataLength;
    const eccBlock = reedSolomonRemainder(dataBlock, generator);
    if (i < numShortBlocks) {
      dataBlock.push(0);
    }
    blocks.push(dataBlock.concat(eccBlock));
  }

  const result: number[] = [];
  for (let i = 0; i < blocks[0].length; i++) {
    for (let j = 0; j < blocks.length; j++) {
      if (i !== shortBlockLen - blockEccLen || j >= numShortBlocks) {
        result.push(blocks[j][i]);
      }
    }
  }

  return result;
}

function reedSolomonGenerator(degree: number): number[] {
  const result = [1];
  let root = 1;

  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
    }
    result.push(0);
    for (let j = 0; j < result.length - 1; j++) {
      result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }

  return result;
}

function reedSolomonRemainder(data: number[], generator: number[]): number[] {
  const result = Array(generator.length).fill(0);

  for (const byte of data) {
    const factor = byte ^ result.shift();
    result.push(0);
    for (let i = 0; i < generator.length; i++) {
      result[i] ^= gfMultiply(generator[i], factor);
    }
  }

  return result;
}

function gfMultiply(left: number, right: number): number {
  let result = 0;
  let x = left;
  let y = right;

  while (y > 0) {
    if ((y & 1) !== 0) {
      result ^= x;
    }
    x <<= 1;
    if ((x & 0x100) !== 0) {
      x ^= 0x11d;
    }
    y >>>= 1;
  }

  return result;
}

function getNumDataCodewords(version: number): number {
  const rawCodewords = Math.floor(getNumRawDataModules(version) / 8);
  return rawCodewords - ECC_CODEWORDS_PER_BLOCK_LOW[version] * NUM_ERROR_CORRECTION_BLOCKS_LOW[version];
}

function getNumRawDataModules(version: number): number {
  let result = (16 * version + 128) * version + 64;

  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (version >= 7) {
      result -= 36;
    }
  }

  return result;
}

function getAlignmentPatternPositions(version: number): number[] {
  if (version === 1) {
    return [];
  }

  const size = version * 4 + 17;
  const numAlign = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (numAlign * 2 - 2)) * 2;
  const result = [6];

  for (let pos = size - 7; result.length < numAlign; pos -= step) {
    result.splice(1, 0, pos);
  }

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
      return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
    default:
      return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
  }
}

function bit(value: number, index: number): boolean {
  return ((value >>> index) & 1) !== 0;
}

function toSvg(modules: boolean[][], scale: number, border: number): string {
  const moduleCount = modules.length;
  const size = (moduleCount + border * 2) * scale;
  const darkModules: string[] = [];

  for (let y = 0; y < moduleCount; y++) {
    for (let x = 0; x < moduleCount; x++) {
      if (modules[y][x]) {
        darkModules.push(`M${(x + border) * scale},${(y + border) * scale}h${scale}v${scale}h-${scale}z`);
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" shape-rendering="crispEdges">`,
    '<rect width="100%" height="100%" fill="#ffffff"/>',
    `<path d="${darkModules.join('')}" fill="#0f172a"/>`,
    '</svg>'
  ].join('');
}
