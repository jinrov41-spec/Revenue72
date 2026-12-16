/**
 * OrderDesk (발주데스크) — Browser-Local Free Trial Sandbox Core Engine
 * Zero external dependencies. Runs purely in browser memory or Node.js ESM.
 */

export const TRIAL_MAX_ROWS = 20;
export const MAX_INPUT_BYTES = 5 * 1024 * 1024;
export const MAX_PARSE_ROWS = 5000;
export const MAX_PARSE_COLS = 64;
export const MAX_CELL_CHARS = 4096;
export const MAX_SAFE_QTY = 100_000_000;
export const MAX_UNIT_PRICE = 1_000_000_000;

export const REFERENCE_CATALOG = {
  '한우 등심 1kg': 42000,
  '양파 10kg': 18000,
  '식용유 18L': 45000,
  '고춧가루 1kg': 26000,
  '대파 1단': 3200,
  '계란 30구': 7500,
  '무 1박스': 15000,
  '당근 10kg': 22000
};

export const SAMPLE_DATASETS = {
  messy: {
    id: 'messy',
    label: '샘플 A · 오류 포함 발주서 2곳 (7행)',
    csv: [
      '업체명,품목,발주수량,공급단가,부가세구분',
      '한빛식자재,한우 등심 1kg,4,"42,000",별도',
      '한빛식자재,양파 10kg,5,"24,300",별도',
      '한빛식자재,한우 등심 1kg,2,"42,000",포함',
      '한빛식자재,,3,"15,000",별도',
      '청솔유통,식용유 18L,0,"45,000",별도',
      '청솔유통,고춧가루 1kg,6,"26,000",별도',
      '청솔유통,계란 30구,10,"7,500",별도'
    ].join('\n')
  },
  clean: {
    id: 'clean',
    label: '샘플 B · 정상 일괄 발주서 2곳 (6행)',
    csv: [
      '거래처명,상품명,수량,단가,VAT',
      '한빛식자재,한우 등심 1kg,3,"42,000",별도',
      '한빛식자재,양파 10kg,8,"18,000",별도',
      '한빛식자재,대파 1단,15,"3,200",별도',
      '대한푸드,식용유 18L,4,"45,000",별도',
      '대한푸드,무 1박스,6,"15,000",별도',
      '대한푸드,당근 10kg,5,"22,000",별도'
    ].join('\n')
  }
};

export function decodeFileBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder('euc-kr').decode(bytes);
  }
  return text.replace(/^\uFEFF/, '');
}

function detectDelimiter(text) {
  const lines = text.split(/\r?\n/);
  for (const rawLine of lines) {
    if (!rawLine.trim()) continue;
    let tabs = 0;
    let commas = 0;
    let inQuotes = false;
    for (let i = 0; i < rawLine.length; i += 1) {
      const ch = rawLine[i];
      if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (!inQuotes) {
        if (ch === '\t') tabs += 1;
        else if (ch === ',') commas += 1;
      }
    }
    return tabs > commas && tabs > 0 ? '\t' : ',';
  }
  return ',';
}

export function parseDelimitedText(rawText) {
  const inputStr = String(rawText || '');
  if (new TextEncoder().encode(inputStr).byteLength > MAX_INPUT_BYTES) {
    throw new RangeError('입력 데이터가 체험판 최대 용량(5MiB)을 초과했습니다.');
  }
  const cleanText = inputStr.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (!cleanText.trim()) {
    return { delimiter: ',', headers: [], rows: [] };
  }

  const delimiter = detectDelimiter(cleanText);
  const records = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i += 1) {
    const ch = cleanText[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleanText[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      if (field.length > MAX_CELL_CHARS) {
        throw new RangeError(`셀 길이가 허용 상한(${MAX_CELL_CHARS}자)을 초과했습니다.`);
      }
      row.push(field.trim());
      if (row.length > MAX_PARSE_COLS) {
        throw new RangeError(`열 수가 체험판 허용 상한(${MAX_PARSE_COLS}열)을 초과했습니다.`);
      }
      field = '';
    } else if (ch === '\n') {
      if (field.length > MAX_CELL_CHARS) {
        throw new RangeError(`셀 길이가 허용 상한(${MAX_CELL_CHARS}자)을 초과했습니다.`);
      }
      row.push(field.trim());
      if (row.length > MAX_PARSE_COLS) {
        throw new RangeError(`열 수가 체험판 허용 상한(${MAX_PARSE_COLS}열)을 초과했습니다.`);
      }
      if (row.some((cell) => cell !== '')) {
        records.push(row);
        if (records.length > MAX_PARSE_ROWS + 1) {
          throw new RangeError(`행 수가 체험판 파서 상한(${MAX_PARSE_ROWS}행)을 초과했습니다.`);
        }
      }
      row = [];
      field = '';
    } else {
      field += ch;
      if (field.length > MAX_CELL_CHARS) {
        throw new RangeError(`셀 길이가 허용 상한(${MAX_CELL_CHARS}자)을 초과했습니다.`);
      }
    }
  }

  if (inQuotes) {
    throw new SyntaxError('닫히지 않은 따옴표(")가 있어 CSV를 해석할 수 없습니다.');
  }

  if (field.length > MAX_CELL_CHARS) {
    throw new RangeError(`셀 길이가 허용 상한(${MAX_CELL_CHARS}자)을 초과했습니다.`);
  }
  row.push(field.trim());
  if (row.length > MAX_PARSE_COLS) {
    throw new RangeError(`열 수가 체험판 허용 상한(${MAX_PARSE_COLS}열)을 초과했습니다.`);
  }
  if (row.some((cell) => cell !== '')) {
    records.push(row);
    if (records.length > MAX_PARSE_ROWS + 1) {
      throw new RangeError(`행 수가 체험판 파서 상한(${MAX_PARSE_ROWS}행)을 초과했습니다.`);
    }
  }

  if (records.length === 0) {
    return { delimiter, headers: [], rows: [] };
  }

  const headers = records[0].map((h, idx) => h || `열 ${idx + 1}`);
  const rows = records.slice(1).map((r, rIdx) => {
    if (r.length > headers.length) {
      throw new RangeError(`${rIdx + 2}행에 헤더(${headers.length}열)보다 많은 셀(${r.length}열)이 포함되어 해석을 중단했습니다.`);
    }
    const padded = r.slice(0, headers.length);
    while (padded.length < headers.length) padded.push('');
    return padded;
  });

  return { delimiter, headers, rows };
}

export function suggestColumnMapping(headers) {
  const findCol = (patterns, fallback = -1) => {
    for (let i = 0; i < headers.length; i += 1) {
      const norm = String(headers[i] || '').trim().toLowerCase().replace(/[\s_()]+/g, '');
      if (patterns.some((p) => norm.includes(p))) return i;
    }
    return fallback;
  };

  return {
    vendor: findCol(['거래처', '업체명', '매출처', '공급처', 'vendor', 'client', 'supplier', 'customer'], 0),
    item: findCol(['품목', '품명', '상품명', '제품명', 'item', 'product'], headers.length > 1 ? 1 : -1),
    qty: findCol(['수량', '발주수량', '주문수량', 'qty', 'quantity', 'ea'], headers.length > 2 ? 2 : -1),
    unitPrice: findCol(['단가', '공급단가', '매입가', '가격', 'price', 'cost', 'amount'], headers.length > 3 ? 3 : -1),
    vatMode: findCol(['부가세', 'vat', '세구분', '과세', '면세'], -1)
  };
}

function parseNumber(val) {
  if (val === null || val === undefined) return Number.NaN;
  if (typeof val === 'number') return Number.isFinite(val) ? val : Number.NaN;
  let cleaned = String(val).trim();
  if (!cleaned) return Number.NaN;
  cleaned = cleaned.replace(/^(?:₩|\$)\s*/, '').replace(/\s*(?:원|₩|\$)$/, '').trim();
  if (!cleaned || !/^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,4})?$/.test(cleaned)) {
    return Number.NaN;
  }
  const n = Number(cleaned.replace(/,/g, ''));
  return Number.isFinite(n) ? n : Number.NaN;
}

function normalizeVatMode(rawVal, defaultMode = '별도') {
  const s = String(rawVal || '').trim().toLowerCase();
  if (!s) return defaultMode;
  if (s.includes('영세') || s.includes('zero-rated') || s === '0%') {
    return '영세';
  }
  // 면세와 영세(영세율 0% 과세)는 세무상 구분하여 별도 유지한다.
  if (s.includes('면세') || s.includes('비과세') || s.includes('exempt') || s.includes('tax-free')) {
    return '면세';
  }
  if (s.includes('포함') || s.includes('incl') || s === 'vat포함') return '포함';
  if (s.includes('별도') || s.includes('제외') || s.includes('excl') || s === '과세') return '별도';
  return null;
}

export function calcKrwAmounts(unitPrice, qty, vatMode) {
  if (!Number.isFinite(unitPrice) || !Number.isFinite(qty) || qty <= 0 || unitPrice < 0) {
    return { supply: 0, vat: 0, total: 0 };
  }
  const roundedQty = Math.round(qty);
  if (roundedQty <= 0) {
    return { supply: 0, vat: 0, total: 0 };
  }
  const grossUnitSum = Math.round(unitPrice * roundedQty);
  if (vatMode === '면세' || vatMode === '영세') {
    return { supply: grossUnitSum, vat: 0, total: grossUnitSum };
  }
  if (vatMode === '포함') {
    const total = grossUnitSum;
    const supply = Math.round(total / 1.1);
    const vat = total - supply;
    return { supply, vat, total };
  }
  const supply = grossUnitSum;
  const vat = Math.round(supply * 0.1);
  return { supply, vat, total: supply + vat };
}

export function auditOrders(rows, mapping, options = {}) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const truncatedCount = Math.max(0, safeRows.length - TRIAL_MAX_ROWS);
  const sliced = safeRows.slice(0, TRIAL_MAX_ROWS);
  const allowedDefaults = new Set(['별도', '포함', '면세', '영세']);
  const defaultVatMode = allowedDefaults.has(options.defaultVatMode) ? options.defaultVatMode : '별도';
  const catalog = options.catalog || REFERENCE_CATALOG;
  const overrides = options.overrides || {};

  const cell = (row, idx) => (idx >= 0 && idx < row.length ? String(row[idx] ?? '').trim() : '');

  const parsed = sliced.map((row, idx) => {
    const vendor = cell(row, mapping.vendor);
    const item = cell(row, mapping.item);
    const rawQty = cell(row, mapping.qty);
    const rawPrice = cell(row, mapping.unitPrice);
    const rawVat = mapping.vatMode >= 0 ? cell(row, mapping.vatMode) : '';

    const orderQty = parseNumber(rawQty);
    const unitPrice = parseNumber(rawPrice);
    const vatMode = mapping.vatMode >= 0 ? normalizeVatMode(rawVat, defaultVatMode) : defaultVatMode;

    const errors = [];
    const warnings = [];

    if (!vendor) errors.push('거래처명 누락');
    if (!item) errors.push('품목명 누락');
    if (!Number.isInteger(orderQty) || orderQty < 1 || orderQty > MAX_SAFE_QTY) {
      errors.push('발주수량 오류 (1~100,000,000 정수만 허용)');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0 || unitPrice > MAX_UNIT_PRICE) {
      errors.push('단가 누락 또는 범위 오류 (0~10억 원)');
    }
    if (vatMode === null) errors.push(`부가세 구분 인식 불가("${rawVat}" · 별도/포함/면세/영세만 지원)`);

    const baseValid = errors.length === 0;
    const hasValidOrderQty = Number.isInteger(orderQty) && orderQty >= 1 && orderQty <= MAX_SAFE_QTY;
    const validOrderQty = hasValidOrderQty ? orderQty : 0;

    let shipQty = 0;
    let overrideError = false;
    let overrideRaw;
    if (baseValid) {
      if (rowOverrideProvided(overrides, idx)) {
        const rawVal = overrides[idx].shipQty;
        overrideRaw = String(rawVal);
        const parsedShip = typeof rawVal === 'number' ? rawVal : parseNumber(overrideRaw);
        if (!Number.isInteger(parsedShip) || parsedShip < 0 || parsedShip > MAX_SAFE_QTY) {
          errors.push('출고수량 오류 (0~발주수량 정수만 허용)');
          overrideError = true;
        } else if (parsedShip > validOrderQty) {
          errors.push(`출고수량(${parsedShip})이 발주수량(${validOrderQty})을 초과했습니다 (체험판 차단)`);
          overrideError = true;
        } else {
          shipQty = parsedShip;
        }
      } else {
        shipQty = validOrderQty;
      }
    }

    if (baseValid && !overrideError && Number.isFinite(unitPrice)) {
      const checkCalc = calcKrwAmounts(unitPrice, shipQty || validOrderQty, vatMode || defaultVatMode);
      if (
        !Number.isSafeInteger(unitPrice * (shipQty || validOrderQty)) ||
        !Number.isSafeInteger(checkCalc.total) ||
        !Number.isSafeInteger(checkCalc.supply) ||
        !Number.isSafeInteger(checkCalc.vat)
      ) {
        errors.push('행 합계 금액 안전 정수 범위 초과');
        overrideError = true;
      }
    }

    if (baseValid && item && Object.hasOwn(catalog, item)) {
      const refPrice = catalog[item];
      if (refPrice > 0) {
        const diffRatio = (unitPrice - refPrice) / refPrice;
        if (Math.abs(diffRatio) >= 0.1) {
          const pct = Math.round(diffRatio * 100);
          const sign = pct > 0 ? '+' : '';
          warnings.push(`기준단가 대비 ${sign}${pct}% 차이 (기준 ${refPrice.toLocaleString()}원)`);
        }
      }
    }

    const rowOverride = overrides[idx] || {};
    const included = !baseValid || overrideError ? false : rowOverride.included !== undefined ? Boolean(rowOverride.included) : true;

    return {
      rowIndex: idx,
      rowNumber: idx + 1,
      vendor,
      item,
      orderQty: validOrderQty,
      rawQty,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      rawPrice,
      vatMode: vatMode || defaultVatMode,
      shipQty,
      overrideRaw,
      baseValid,
      overrideError,
      included,
      errors,
      warnings
    };
  });

  // Pass 2: duplicate vendor+item detection & mixed VAT mode per vendor
  const seenKeys = new Map();
  const vendorVatModes = new Map();
  for (const r of parsed) {
    if (r.errors.length > 0) continue;
    if (!vendorVatModes.has(r.vendor)) vendorVatModes.set(r.vendor, new Set());
    vendorVatModes.get(r.vendor).add(r.vatMode);

    const dupKey = `${r.vendor.toLowerCase()}::${r.item.toLowerCase()}`;
    if (seenKeys.has(dupKey)) {
      const sheetRow = seenKeys.get(dupKey) + 1;
      r.warnings.push(`중복 의심 품목 (${sheetRow}행과 동일 거래처·품목)`);
    } else {
      seenKeys.set(dupKey, r.rowNumber);
    }
    if (r.shipQty > r.orderQty) {
      r.warnings.push(`발주수량(${r.orderQty}) 초과 출고(${r.shipQty}) 확인 필요`);
    }
  }

  for (const r of parsed) {
    if (r.errors.length > 0) continue;
    const modes = vendorVatModes.get(r.vendor);
    if (modes && modes.size > 1) {
      r.warnings.push('동일 거래처 내 부가세 기준 혼재 (별도/포함 확인 필요)');
    }
  }

  let okCount = 0;
  let warnCount = 0;
  let errorCount = 0;
  let overflowDetected = false;
  let totalSupply = 0;
  let totalVat = 0;
  let totalAmount = 0;

  const auditedRows = parsed.map((r) => {
    if (r.overrideError && r.errors.some((e) => e.includes('안전 정수 범위 초과'))) {
      overflowDetected = true;
    }
    let status = r.errors.length > 0 ? 'error' : r.warnings.length > 0 ? 'warn' : 'ok';
    let { supply, vat, total } =
      status === 'error' || !r.included ? { supply: 0, vat: 0, total: 0 } : calcKrwAmounts(r.unitPrice, r.shipQty, r.vatMode);

    if (
      status !== 'error' &&
      r.included &&
      (!Number.isSafeInteger(supply) ||
        !Number.isSafeInteger(vat) ||
        !Number.isSafeInteger(total) ||
        !Number.isSafeInteger(totalSupply + supply) ||
        !Number.isSafeInteger(totalVat + vat) ||
        !Number.isSafeInteger(totalAmount + total))
    ) {
      overflowDetected = true;
      r.errors.push('누적 합계 금액 안전 정수 범위 초과');
      r.included = false;
      status = 'error';
      supply = 0;
      vat = 0;
      total = 0;
    }

    if (status === 'error') errorCount += 1;
    else if (status === 'warn') warnCount += 1;
    else okCount += 1;

    totalSupply += supply;
    totalVat += vat;
    totalAmount += total;

    return {
      ...r,
      status,
      messages: [...r.errors, ...r.warnings],
      supply,
      vat,
      total
    };
  });

  if (overflowDetected) {
    totalSupply = 0;
    totalVat = 0;
    totalAmount = 0;
  }

  return {
    rows: auditedRows,
    summary: {
      totalRows: auditedRows.length,
      okCount,
      warnCount,
      errorCount,
      truncatedCount,
      overflow: overflowDetected,
      totalSupply,
      totalVat,
      totalAmount
    }
  };
}

function rowOverrideProvided(overrides, idx) {
  return Boolean(overrides && overrides[idx] && overrides[idx].shipQty !== undefined);
}

export function buildVendorStatements(auditedRows) {
  const byVendor = new Map();
  for (const r of auditedRows) {
    if (r.status === 'error' || !r.included || r.shipQty <= 0) continue;
    if (!byVendor.has(r.vendor)) {
      byVendor.set(r.vendor, {
        vendor: r.vendor,
        items: [],
        taxableSupplySum: 0,
        exemptSupplySum: 0,
        zeroRatedSupplySum: 0,
        supplySum: 0,
        vatSum: 0,
        totalSum: 0,
        vatModesSet: new Set()
      });
    }
    const group = byVendor.get(r.vendor);
    group.items.push(r);
    if (r.vatMode === '면세') {
      if (!Number.isSafeInteger(group.exemptSupplySum + r.supply)) {
        throw new RangeError('거래처 면세 공급가액 안전 정수 범위 초과');
      }
      group.exemptSupplySum += r.supply;
    } else if (r.vatMode === '영세') {
      if (!Number.isSafeInteger(group.zeroRatedSupplySum + r.supply)) {
        throw new RangeError('거래처 영세율 공급가액 안전 정수 범위 초과');
      }
      group.zeroRatedSupplySum += r.supply;
    } else {
      if (!Number.isSafeInteger(group.taxableSupplySum + r.supply)) {
        throw new RangeError('거래처 과세 공급가액 안전 정수 범위 초과');
      }
      group.taxableSupplySum += r.supply;
    }
    if (
      !Number.isSafeInteger(group.supplySum + r.supply) ||
      !Number.isSafeInteger(group.vatSum + r.vat) ||
      !Number.isSafeInteger(group.totalSum + r.total)
    ) {
      throw new RangeError('거래처 합계 금액 안전 정수 범위 초과');
    }
    group.supplySum += r.supply;
    group.vatSum += r.vat;
    group.totalSum += r.total;
    group.vatModesSet.add(r.vatMode);
  }

  return Array.from(byVendor.values()).map(({ vatModesSet, ...rest }) => ({
    ...rest,
    vatModes: Array.from(vatModesSet)
  }));
}

/**
 * Deterministic input snapshot signature so any row/mapping/qty/VAT change
 * automatically invalidates prior fulfillment confirmation.
 */
export function computeOrderSnapshotSignature(auditedRows, defaultVatMode, mapping) {
  const mapSig = mapping
    ? `${mapping.vendor},${mapping.item},${mapping.qty},${mapping.unitPrice},${mapping.vatMode}`
    : '';
  const rowSig = (Array.isArray(auditedRows) ? auditedRows : [])
    .filter((r) => r.status !== 'error')
    .map((r) => `${r.rowIndex}|${r.vendor}|${r.item}|${r.orderQty}|${r.shipQty}|${r.unitPrice}|${r.vatMode}|${r.included ? 1 : 0}`)
    .join(';');
  return `${defaultVatMode}::${mapSig}::${rowSig}`;
}

const UNICODE_WS_OR_INV_START_RE = /^[\u0000-\u0020\u00A0\uFEFF\u200B-\u200D\u2060\u3000]+/;
const STRICT_NEG_NUMBER_RE = /^[ ]*-\d+(?:\.\d+)?$/;
const EMBEDDED_NEWLINE_FORMULA_RE = /(\r?\n)([\u0000-\u0020\u00A0\uFEFF\u200B-\u200D\u2060\u3000]*[=+\-@])/g;

export function neutralizeCsvFormula(str) {
  const raw = String(str ?? '');
  if (!raw) return raw;

  let out = raw.replace(EMBEDDED_NEWLINE_FORMULA_RE, "$1'$2");
  if (STRICT_NEG_NUMBER_RE.test(out)) return out;

  const trimmedUnicode = out.replace(UNICODE_WS_OR_INV_START_RE, '');
  if (/^[=+\-@]/.test(trimmedUnicode) || /^[\u0009\u000A\u000B\u000C\u000D\u00A0\uFEFF\u200B-\u200D\u2060]/.test(out)) {
    out = `'${out}`;
  }
  return out;
}

function escapeCsvCell(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return String(value);
  }
  const raw = String(value ?? '');
  const safe = neutralizeCsvFormula(raw);
  // Quote all non-numeric strings (also protects semicolon/pipe delimiters across locales)
  if (typeof value !== 'number' || /[,;\t|"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toCsvWithBom(headers, matrix) {
  const lines = [headers, ...matrix].map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
