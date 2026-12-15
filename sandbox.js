import {
  SAMPLE_DATASETS,
  TRIAL_MAX_ROWS,
  auditOrders,
  buildVendorStatements,
  decodeFileBytes,
  parseDelimitedText,
  suggestColumnMapping,
  toCsvWithBom
} from './sandbox-core.mjs';

const state = {
  sourceLabel: SAMPLE_DATASETS.messy.label,
  headers: [],
  rawRows: [],
  mapping: { vendor: 0, item: 1, qty: 2, unitPrice: 3, vatMode: -1 },
  defaultVatMode: '별도',
  overrides: {},
  activeVendor: ''
};

const els = {
  sampleMessy: document.getElementById('sb-sample-messy'),
  sampleClean: document.getElementById('sb-sample-clean'),
  uploadBtn: document.getElementById('sb-upload-btn'),
  fileInput: document.getElementById('sb-file-input'),
  pasteDetails: document.getElementById('sb-paste-details'),
  pasteText: document.getElementById('sb-paste-text'),
  applyPasteBtn: document.getElementById('sb-apply-paste'),
  sourceBadge: document.getElementById('sb-source-badge'),
  truncBanner: document.getElementById('sb-trunc-banner'),
  mapVendor: document.getElementById('map-vendor'),
  mapItem: document.getElementById('map-item'),
  mapQty: document.getElementById('map-qty'),
  mapPrice: document.getElementById('map-price'),
  mapVat: document.getElementById('map-vat'),
  mapDefaultVat: document.getElementById('map-default-vat'),
  kpiTotal: document.getElementById('sb-kpi-total'),
  kpiOk: document.getElementById('sb-kpi-ok'),
  kpiWarn: document.getElementById('sb-kpi-warn'),
  kpiError: document.getElementById('sb-kpi-error'),
  kpiAmount: document.getElementById('sb-kpi-amount'),
  reviewBody: document.getElementById('sb-review-body'),
  vendorTabs: document.getElementById('sb-vendor-tabs'),
  statementCard: document.getElementById('sb-statement-card'),
  dlClean: document.getElementById('sb-dl-clean'),
  dlErrors: document.getElementById('sb-dl-errors')
};

function fmtKrw(num) {
  return `${Number(num || 0).toLocaleString('ko-KR')}원`;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function populateSelect(selectEl, headers, selectedIdx, allowNone = false) {
  if (!selectEl) return;
  selectEl.replaceChildren();
  if (allowNone) {
    const noneOpt = el('option', '', '(열 없음 · 기본 기준 사용)');
    noneOpt.value = '-1';
    selectEl.appendChild(noneOpt);
  }
  headers.forEach((h, idx) => {
    const opt = el('option', '', `${idx + 1}열: ${h}`);
    opt.value = String(idx);
    selectEl.appendChild(opt);
  });
  selectEl.value = String(selectedIdx);
}

function syncMappingSelects() {
  populateSelect(els.mapVendor, state.headers, state.mapping.vendor, false);
  populateSelect(els.mapItem, state.headers, state.mapping.item, false);
  populateSelect(els.mapQty, state.headers, state.mapping.qty, false);
  populateSelect(els.mapPrice, state.headers, state.mapping.unitPrice, false);
  populateSelect(els.mapVat, state.headers, state.mapping.vatMode, true);
  if (els.mapDefaultVat) els.mapDefaultVat.value = state.defaultVatMode;
}

function loadDelimited(text, label, activeBtn = null) {
  const parsed = parseDelimitedText(text);
  state.sourceLabel = label;
  state.headers = parsed.headers;
  state.rawRows = parsed.rows;
  state.mapping = suggestColumnMapping(parsed.headers);
  state.overrides = {};
  state.activeVendor = '';

  if (els.sampleMessy && els.sampleClean) {
    els.sampleMessy.classList.toggle('is-active', activeBtn === 'messy');
    els.sampleClean.classList.toggle('is-active', activeBtn === 'clean');
  }

  syncMappingSelects();
  renderAll();
}

function triggerCsvDownload(filename, csvContent) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function renderAll() {
  const audit = auditOrders(state.rawRows, state.mapping, {
    defaultVatMode: state.defaultVatMode,
    overrides: state.overrides
  });
  const statements = buildVendorStatements(audit.rows);

  if (els.sourceBadge) {
    els.sourceBadge.textContent = `${state.sourceLabel} · ${audit.summary.totalRows}행 분석됨`;
  }
  if (els.truncBanner) {
    if (audit.summary.truncatedCount > 0) {
      els.truncBanner.hidden = false;
      els.truncBanner.textContent =
        `무료 브라우저 체험은 최대 ${TRIAL_MAX_ROWS}행까지 지원합니다. 나머지 ${audit.summary.truncatedCount}행은 생략되었으며, PC 정식판(99,000원)에서는 행 수 제한 없이 일괄 처리됩니다.`;
    } else {
      els.truncBanner.hidden = true;
    }
  }

  if (els.kpiTotal) els.kpiTotal.textContent = `${audit.summary.totalRows}건`;
  if (els.kpiOk) els.kpiOk.textContent = `${audit.summary.okCount}건`;
  if (els.kpiWarn) els.kpiWarn.textContent = `${audit.summary.warnCount}건`;
  if (els.kpiError) els.kpiError.textContent = `${audit.summary.errorCount}건`;
  if (els.kpiAmount) els.kpiAmount.textContent = fmtKrw(audit.summary.totalAmount);

  // Review table
  if (els.reviewBody) {
    els.reviewBody.replaceChildren();
    if (audit.rows.length === 0) {
      const tr = el('tr');
      const td = el('td', 'sb-empty-cell', '표시할 발주 행이 없습니다. 상단 샘플 버튼을 누르거나 CSV/TSV를 붙여넣어 주세요.');
      td.colSpan = 9;
      tr.appendChild(td);
      els.reviewBody.appendChild(tr);
    } else {
      for (const row of audit.rows) {
        const tr = el('tr', `sb-row sb-row-${row.status}`);
        tr.appendChild(el('td', 'num', String(row.rowNumber)));

        const statusTd = el('td');
        const badgeLabel = row.status === 'ok' ? '정상' : row.status === 'warn' ? '경고' : '오류';
        statusTd.appendChild(el('span', `sb-badge sb-badge-${row.status}`, badgeLabel));
        tr.appendChild(statusTd);

        tr.appendChild(el('td', '', row.vendor || '(비어 있음)'));
        tr.appendChild(el('td', '', row.item || '(품목 누락)'));
        tr.appendChild(el('td', 'num', row.orderQty > 0 ? String(row.orderQty) : row.rawQty || '0'));

        const shipTd = el('td', 'num');
        const shipInput = document.createElement('input');
        shipInput.type = 'number';
        shipInput.min = '0';
        shipInput.max = '999999';
        shipInput.inputMode = 'numeric';
        shipInput.className = 'sb-qty-input';
        shipInput.value = String(row.shipQty);
        shipInput.disabled = row.status === 'error';
        shipInput.setAttribute('aria-label', `${row.rowNumber}행 ${row.item || '품목'} 실제 출고수량`);
        shipInput.addEventListener('change', () => {
          const nextQty = Math.max(0, Math.round(Number(shipInput.value) || 0));
          const prev = state.overrides[row.rowIndex] || {};
          state.overrides[row.rowIndex] = { ...prev, shipQty: nextQty };
          renderAll();
        });
        shipTd.appendChild(shipInput);
        tr.appendChild(shipTd);

        tr.appendChild(el('td', 'num', `${fmtKrw(row.unitPrice)} (${row.vatMode})`));
        tr.appendChild(el('td', 'num', fmtKrw(row.total)));

        const includeTd = el('td', 'sb-include-cell');
        const incWrap = el('div', 'sb-diag-wrap');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = row.included;
        chk.disabled = row.status === 'error';
        chk.setAttribute('aria-label', `${row.rowNumber}행 출고 포함`);
        chk.addEventListener('change', () => {
          const prev = state.overrides[row.rowIndex] || {};
          state.overrides[row.rowIndex] = { ...prev, included: chk.checked };
          renderAll();
        });
        incWrap.appendChild(chk);

        const diagText =
          row.messages.length > 0
            ? row.messages.join(' · ')
            : row.shipQty !== row.orderQty
              ? `부분 출고 (${row.orderQty} → ${row.shipQty})`
              : '이상 없음';
        incWrap.appendChild(el('span', `sb-diag-msg ${row.status !== 'ok' ? 'is-alert' : ''}`, diagText));
        includeTd.appendChild(incWrap);
        tr.appendChild(includeTd);

        els.reviewBody.appendChild(tr);
      }
    }
  }

  // Vendor statement tabs & A4 preview
  if (els.vendorTabs && els.statementCard) {
    els.vendorTabs.replaceChildren();
    els.statementCard.replaceChildren();

    if (statements.length === 0) {
      els.statementCard.appendChild(
        el('p', 'sb-empty-statement', '출고 확정 대상 품목이 없습니다. 오류 행을 제외하고 출고수량이 1 이상인 행을 선택해 주세요.')
      );
    } else {
      if (!statements.some((s) => s.vendor === state.activeVendor)) {
        state.activeVendor = statements[0].vendor;
      }

      for (const st of statements) {
        const btn = el(
          'button',
          `sb-vendor-tab ${st.vendor === state.activeVendor ? 'is-active' : ''}`,
          `${st.vendor} (${st.items.length}건 · ${fmtKrw(st.totalSum)})`
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          state.activeVendor = st.vendor;
          renderAll();
        });
        els.vendorTabs.appendChild(btn);
      }

      const active = statements.find((s) => s.vendor === state.activeVendor) || statements[0];
      const head = el('div', 'sb-stmt-head');
      const titleBox = el('div');
      titleBox.appendChild(el('span', 'sb-stmt-watermark', '무료 브라우저 체험 미리보기'));
      titleBox.appendChild(el('h3', '', `거래명세서 · ${active.vendor} 귀하`));
      head.appendChild(titleBox);

      const metaBox = el('div', 'sb-stmt-meta');
      metaBox.appendChild(el('p', '', `출고 품목: ${active.items.length}건`));
      metaBox.appendChild(el('p', '', `부가세 기준: ${active.vatModes.join(', ')}`));
      head.appendChild(metaBox);
      els.statementCard.appendChild(head);

      const tblWrap = el('div', 'sb-stmt-table-wrap');
      const tbl = el('table', 'sb-stmt-table');
      const thead = el('thead');
      const htr = el('tr');
      for (const colName of ['품목명', '발주', '출고', '단가', '공급가액', '부가세', '합계']) {
        htr.appendChild(el('th', '', colName));
      }
      thead.appendChild(htr);
      tbl.appendChild(thead);

      const tbody = el('tbody');
      for (const item of active.items) {
        const itr = el('tr');
        itr.appendChild(el('td', '', item.item));
        itr.appendChild(el('td', 'num', String(item.orderQty)));
        itr.appendChild(el('td', 'num', String(item.shipQty)));
        itr.appendChild(el('td', 'num', fmtKrw(item.unitPrice)));
        itr.appendChild(el('td', 'num', fmtKrw(item.supply)));
        itr.appendChild(el('td', 'num', fmtKrw(item.vat)));
        itr.appendChild(el('td', 'num', fmtKrw(item.total)));
        tbody.appendChild(itr);
      }
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      els.statementCard.appendChild(tblWrap);

      const foot = el('div', 'sb-stmt-totals');
      foot.appendChild(el('div', '', `공급가액: ${fmtKrw(active.supplySum)}`));
      foot.appendChild(el('div', '', `부가세: ${fmtKrw(active.vatSum)}`));
      foot.appendChild(el('div', 'is-grand', `총 청구 합계: ${fmtKrw(active.totalSum)}`));
      els.statementCard.appendChild(foot);
    }
  }

  // Export button wiring via current audit snapshot
  if (els.dlClean) {
    const cleanRows = audit.rows.filter((r) => r.status !== 'error' && r.included && r.shipQty > 0);
    els.dlClean.disabled = cleanRows.length === 0;
    els.dlClean.onclick = () => {
      const headers = ['거래처', '품목명', '발주수량', '실제출고수량', '단가', '부가세기준', '공급가액', '부가세', '합계금액', '검수메모'];
      const matrix = cleanRows.map((r) => [
        r.vendor,
        r.item,
        r.orderQty,
        r.shipQty,
        r.unitPrice,
        r.vatMode,
        r.supply,
        r.vat,
        r.total,
        r.messages.join(' | ') || '정상'
      ]);
      triggerCsvDownload('orderdesk-trial-cleaned.csv', toCsvWithBom(headers, matrix));
    };
  }

  if (els.dlErrors) {
    const flaggedRows = audit.rows.filter((r) => r.status === 'error' || r.status === 'warn');
    els.dlErrors.disabled = flaggedRows.length === 0;
    els.dlErrors.onclick = () => {
      const headers = ['행번호', '등급', '거래처', '품목명', '발주수량', '단가', '진단사유'];
      const matrix = flaggedRows.map((r) => [
        r.rowNumber,
        r.status === 'error' ? '오류(차단)' : '경고',
        r.vendor,
        r.item,
        r.rawQty,
        r.rawPrice,
        r.messages.join(' | ')
      ]);
      triggerCsvDownload('orderdesk-trial-issues.csv', toCsvWithBom(headers, matrix));
    };
  }
}

function wireEvents() {
  if (els.sampleMessy) {
    els.sampleMessy.addEventListener('click', () =>
      loadDelimited(SAMPLE_DATASETS.messy.csv, SAMPLE_DATASETS.messy.label, 'messy')
    );
  }
  if (els.sampleClean) {
    els.sampleClean.addEventListener('click', () =>
      loadDelimited(SAMPLE_DATASETS.clean.csv, SAMPLE_DATASETS.clean.label, 'clean')
    );
  }
  if (els.uploadBtn && els.fileInput) {
    els.uploadBtn.addEventListener('click', () => els.fileInput.click());
    els.fileInput.addEventListener('change', async () => {
      const file = els.fileInput.files?.[0];
      if (!file) return;
      const buffer = await file.arrayBuffer();
      const text = decodeFileBytes(new Uint8Array(buffer));
      loadDelimited(text, `내 파일: ${file.name}`);
      els.fileInput.value = '';
    });
  }
  if (els.applyPasteBtn && els.pasteText) {
    els.applyPasteBtn.addEventListener('click', () => {
      const text = els.pasteText.value;
      if (!text.trim()) return;
      loadDelimited(text, '직접 붙여넣은 데이터');
      if (els.pasteDetails) els.pasteDetails.open = false;
    });
  }

  const bindMap = (selectEl, key) => {
    if (!selectEl) return;
    selectEl.addEventListener('change', () => {
      state.mapping[key] = Number(selectEl.value);
      renderAll();
    });
  };
  bindMap(els.mapVendor, 'vendor');
  bindMap(els.mapItem, 'item');
  bindMap(els.mapQty, 'qty');
  bindMap(els.mapPrice, 'unitPrice');
  bindMap(els.mapVat, 'vatMode');

  if (els.mapDefaultVat) {
    els.mapDefaultVat.addEventListener('change', () => {
      state.defaultVatMode = els.mapDefaultVat.value === '포함' ? '포함' : '별도';
      renderAll();
    });
  }
}

wireEvents();
loadDelimited(SAMPLE_DATASETS.messy.csv, SAMPLE_DATASETS.messy.label, 'messy');
