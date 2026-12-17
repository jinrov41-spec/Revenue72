import {
  MAX_INPUT_BYTES,
  REFERENCE_CATALOG,
  SAMPLE_DATASETS,
  TRIAL_MAX_ROWS,
  auditOrders,
  buildVendorStatements,
  calcKrwAmounts,
  computeOrderSnapshotSignature,
  decodeFileBytes,
  parseDelimitedText,
  suggestColumnMapping,
  toCsvWithBom
} from './sandbox-core.mjs';

const state = {
  view: 'workspace', // 'dashboard' | 'workspace' | 'catalog' | 'history'
  step: 3, // 1: import, 2: mapping, 3: review, 4: fulfillment, 5: publish
  sourceLabel: '샘플 A · 오류연습.csv',
  headers: [],
  rawRows: [],
  mapping: { vendor: 0, item: 1, qty: 2, unitPrice: 3, vatMode: -1 },
  defaultVatMode: '별도',
  filterStatus: 'all',
  searchQuery: '',
  confirmedFulfillment: false,
  confirmedSignature: '',
  overrides: {},
  activeVendor: '',
  parseError: ''
};

const els = {
  navBtns: Array.from(document.querySelectorAll('[data-sb-view]')),
  stepperBtns: Array.from(document.querySelectorAll('[data-sb-step]')),
  viewPanels: Array.from(document.querySelectorAll('[data-sb-view-panel]')),
  stepPanels: Array.from(document.querySelectorAll('[data-sb-step-panel]')),
  stepperBar: document.getElementById('sb-stepper-bar'),
  sampleMessy: document.getElementById('sb-sample-messy'),
  sampleClean: document.getElementById('sb-sample-clean'),
  step1Messy: document.getElementById('sb-step1-messy'),
  step1Clean: document.getElementById('sb-step1-clean'),
  uploadBtn: document.getElementById('sb-upload-btn'),
  step1UploadBtn: document.getElementById('sb-step1-upload-btn'),
  fileInput: document.getElementById('sb-file-input'),
  pasteText: document.getElementById('sb-paste-text'),
  applyPasteBtn: document.getElementById('sb-apply-paste'),
  gotoStep2Btn: document.getElementById('sb-goto-step2'),
  applyAndReviewBtn: document.getElementById('sb-apply-review-btn'),
  openMappingFromReviewBtn: document.getElementById('sb-open-mapping-btn'),
  gotoFulfillBtn: document.getElementById('sb-goto-fulfill-btn'),
  backToReviewBtn: document.getElementById('sb-back-review-btn'),
  confirmPublishBtn: document.getElementById('sb-confirm-publish-btn'),
  fulfillCheck: document.getElementById('sb-fulfill-check'),
  fulfillStatusPill: document.getElementById('sb-fulfill-status-pill'),
  backToFulfillBtn: document.getElementById('sb-back-fulfill-btn'),
  newWorkBtn: document.getElementById('sb-new-work-btn'),
  headerSavePill: document.getElementById('sb-header-save-pill'),
  truncBanner: document.getElementById('sb-trunc-banner'),
  // Step 2: Raw preview + Mapping
  rawPreviewHead: document.getElementById('sb-raw-head'),
  rawPreviewBody: document.getElementById('sb-raw-body'),
  rawPreviewSummary: document.getElementById('sb-raw-summary'),
  mapVendor: document.getElementById('map-vendor'),
  mapItem: document.getElementById('map-item'),
  mapQty: document.getElementById('map-qty'),
  mapPrice: document.getElementById('map-price'),
  mapVat: document.getElementById('map-vat'),
  mapDefaultVat: document.getElementById('map-default-vat'),
  // Step 3: Review
  pillBlocked: document.getElementById('sb-pill-error'),
  pillWarn: document.getElementById('sb-pill-warn'),
  pillOk: document.getElementById('sb-pill-ok'),
  pillExcluded: document.getElementById('sb-pill-excluded'),
  filterSelect: document.getElementById('sb-filter-status'),
  searchInput: document.getElementById('sb-search-input'),
  reviewFileMeta: document.getElementById('sb-review-file-meta'),
  reviewBody: document.getElementById('sb-review-body'),
  reviewDlErrorsBtn: document.getElementById('sb-review-dl-errors'),
  // Step 4: Fulfillment
  ffSupply: document.getElementById('sb-ff-supply'),
  ffVat: document.getElementById('sb-ff-vat'),
  ffTotal: document.getElementById('sb-ff-total'),
  ffVatSelect: document.getElementById('sb-ff-vat-select'),
  ffBody: document.getElementById('sb-ff-body'),
  // Step 5: Publish
  vendorTabs: document.getElementById('sb-vendor-tabs'),
  statementCard: document.getElementById('sb-statement-card'),
  dlClean: document.getElementById('sb-dl-clean'),
  dlErrors: document.getElementById('sb-dl-errors'),
  // Other sidebar views
  dashTotal: document.getElementById('sb-dash-total'),
  dashOk: document.getElementById('sb-dash-ok'),
  dashWarn: document.getElementById('sb-dash-warn'),
  dashError: document.getElementById('sb-dash-error'),
  catalogBody: document.getElementById('sb-catalog-body')
};

function invalidateConfirmation() {
  state.confirmedFulfillment = false;
  state.confirmedSignature = '';
  if (els.fulfillCheck) els.fulfillCheck.checked = false;
}

function labelCompactRow(row, labels) {
  row.setAttribute('role', 'row');
  Array.from(row.children).forEach((cell, index) => {
    cell.setAttribute('role', 'cell');
    if (labels) cell.dataset.label = labels[index];
  });
}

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
    const noneOpt = el('option', '', '선택 안 함 (기본 기준)');
    noneOpt.value = '-1';
    selectEl.appendChild(noneOpt);
  }
  headers.forEach((h, idx) => {
    const colLetter = String.fromCharCode(65 + (idx % 26));
    const opt = el('option', '', `${colLetter}열 · ${h}`);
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
  if (els.ffVatSelect) els.ffVatSelect.value = state.defaultVatMode;
}

function focusActiveHeading() {
  const active = els.viewPanels.find(panel => !panel.hidden);
  const heading = active?.querySelector(state.view === 'workspace' ? '[data-sb-step-panel]:not([hidden]) h3' : 'h3');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function setViewAndStep(view, step = state.step) {
  const moved = state.view !== view || (view === 'workspace' && step !== state.step);
  state.view = view;
  if (view === 'workspace') {
    state.step = step;
  }
  renderAll();
  if (moved) focusActiveHeading();
}

function loadDelimited(text, label, activeBtn = null, targetStep = 3) {
  invalidateConfirmation();
  let parsed;
  try {
    parsed = parseDelimitedText(text);
  } catch (err) {
    state.parseError = err?.message || '데이터를 해석하지 못했습니다. CSV/TSV 형식을 확인해 주세요.';
    renderAll();
    return false;
  }
  state.parseError = '';
  state.sourceLabel = label;
  state.headers = parsed.headers;
  state.rawRows = parsed.rows;
  state.mapping = suggestColumnMapping(parsed.headers);
  state.overrides = {};
  state.activeVendor = '';
  state.confirmedFulfillment = false;
  state.confirmedSignature = '';
  state.filterStatus = 'all';
  state.searchQuery = '';
  if (els.filterSelect) els.filterSelect.value = 'all';
  if (els.searchInput) els.searchInput.value = '';
  if (els.fulfillCheck) els.fulfillCheck.checked = false;

  if (els.sampleMessy && els.sampleClean) {
    els.sampleMessy.classList.toggle('is-active', activeBtn === 'messy');
    els.sampleClean.classList.toggle('is-active', activeBtn === 'clean');
  }
  if (els.step1Messy && els.step1Clean) {
    els.step1Messy.classList.toggle('is-active', activeBtn === 'messy');
    els.step1Clean.classList.toggle('is-active', activeBtn === 'clean');
  }
  [els.sampleMessy, els.sampleClean, els.step1Messy, els.step1Clean].forEach(btn => {
    if (btn) btn.setAttribute('aria-pressed', String(btn.classList.contains('is-active')));
  });

  state.view = 'workspace';
  state.step = targetStep;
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

function renderRawPreview() {
  if (!els.rawPreviewHead || !els.rawPreviewBody) return;
  els.rawPreviewHead.replaceChildren();
  els.rawPreviewBody.replaceChildren();

  const htr = el('tr');
  htr.appendChild(el('th', '', '원본 행'));
  state.headers.forEach((_, idx) => {
    const colLetter = String.fromCharCode(65 + (idx % 26));
    htr.appendChild(el('th', '', `${colLetter}열`));
  });
  els.rawPreviewHead.appendChild(htr);

  // Header row (highlighted blue like RC7 02-mapping.png)
  const hdrRow = el('tr', 'od-raw-header-row');
  hdrRow.appendChild(el('td', 'od-raw-num', '1 헤더'));
  state.headers.forEach((h) => {
    hdrRow.appendChild(el('td', '', h));
  });
  els.rawPreviewBody.appendChild(hdrRow);

  const previewRows = state.rawRows.slice(0, 8);
  previewRows.forEach((r, idx) => {
    const tr = el('tr');
    tr.appendChild(el('td', 'od-raw-num', String(idx + 2)));
    for (let c = 0; c < state.headers.length; c += 1) {
      tr.appendChild(el('td', '', r[c] || '—'));
    }
    els.rawPreviewBody.appendChild(tr);
  });

  if (els.rawPreviewSummary) {
    els.rawPreviewSummary.textContent = `전체 ${state.rawRows.length + 1}행 · ${state.headers.length}열 · 무료 체험 상한 ${TRIAL_MAX_ROWS}행`;
  }
}

function renderCatalog() {
  if (!els.catalogBody) return;
  els.catalogBody.replaceChildren();
  Object.entries(REFERENCE_CATALOG).forEach(([name, price], idx) => {
    const tr = el('tr');
    tr.appendChild(el('td', '', `SKU-${String(idx + 1).padStart(3, '0')}`));
    tr.appendChild(el('td', 'od-strong-cell', name));
    tr.appendChild(el('td', 'num', fmtKrw(price)));
    tr.appendChild(el('td', '', '부가세 별도 (±10% 이탈 시 경고)'));
    els.catalogBody.appendChild(tr);
  });
}

function renderAll() {
  // Navigation & stepper visibility
  els.navBtns.forEach((btn) => {
    const isActive = btn.getAttribute('data-sb-view') === state.view;
    btn.classList.toggle('is-active', isActive);
    if (isActive) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });
  els.viewPanels.forEach((panel) => {
    panel.hidden = panel.getAttribute('data-sb-view-panel') !== state.view;
  });
  if (els.stepperBar) {
    els.stepperBar.hidden = state.view !== 'workspace';
  }
  els.stepperBtns.forEach((btn) => {
    const stepNum = Number(btn.getAttribute('data-sb-step'));
    const active = state.view === 'workspace' && stepNum === state.step;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'step');
    else btn.removeAttribute('aria-current');
    btn.classList.toggle('is-complete', state.view === 'workspace' && stepNum < state.step);
  });
  els.stepPanels.forEach((panel) => {
    panel.hidden = Number(panel.getAttribute('data-sb-step-panel')) !== state.step;
  });

  const audit = auditOrders(state.rawRows, state.mapping, {
    defaultVatMode: state.defaultVatMode,
    overrides: state.overrides
  });
  const currentSignature = computeOrderSnapshotSignature(audit.rows, state.defaultVatMode, state.mapping);
  if (state.confirmedSignature !== '' && state.confirmedSignature !== currentSignature) {
    invalidateConfirmation();
  } else {
    state.confirmedFulfillment =
      state.confirmedSignature !== '' && state.confirmedSignature === currentSignature;
    if (els.fulfillCheck) els.fulfillCheck.checked = state.confirmedFulfillment;
  }
  const statements = buildVendorStatements(audit.rows);

  if (els.headerSavePill) {
    els.headerSavePill.textContent = state.confirmedFulfillment ? '출고 확인 완료 · 체험' : '확정 전 · 체험';
    els.headerSavePill.classList.toggle('is-saved', state.confirmedFulfillment);
  }

  const hasOverrideErrors = audit.rows.some((r) => r.overrideError);
  const hasOverflow = Boolean(audit.summary.overflow);
  const validCount = audit.rows.filter((r) => r.baseValid && !r.overrideError && r.included && r.shipQty > 0).length;
  const isConfirmed =
    !state.parseError &&
    !hasOverrideErrors &&
    !hasOverflow &&
    validCount > 0 &&
    state.confirmedFulfillment &&
    state.confirmedSignature !== '' &&
    state.confirmedSignature === currentSignature;

  if (!isConfirmed && state.confirmedFulfillment) {
    invalidateConfirmation();
  }

  if (els.truncBanner) {
    els.truncBanner.replaceChildren();
    if (state.parseError) {
      els.truncBanner.hidden = false;
      els.truncBanner.appendChild(
        el('span', '', `${state.parseError} (새 입력이 실패하여 기존 주문 확정·내보내기가 잠겼습니다.) `)
      );
      if (state.rawRows.length > 0) {
        const restoreBtn = el('button', 'btn btn-sm btn-ghost', '기존 주문으로 돌아가기 (재확정 필요)');
        restoreBtn.type = 'button';
        restoreBtn.addEventListener('click', () => {
          state.parseError = '';
          invalidateConfirmation();
          renderAll();
        });
        els.truncBanner.appendChild(restoreBtn);
      }
    } else if (audit.summary.truncatedCount > 0) {
      els.truncBanner.hidden = false;
      els.truncBanner.textContent =
        `무료 브라우저 체험은 최대 ${TRIAL_MAX_ROWS}행까지 분석합니다 (나머지 ${audit.summary.truncatedCount}행은 분석하지 않습니다).`;
    } else {
      els.truncBanner.hidden = true;
    }
  }

  // Dashboard metrics
  if (els.dashTotal) els.dashTotal.textContent = fmtKrw(audit.summary.totalAmount);
  if (els.dashOk) els.dashOk.textContent = `${audit.summary.okCount}건`;
  if (els.dashWarn) els.dashWarn.textContent = `${audit.summary.warnCount}건`;
  if (els.dashError) els.dashError.textContent = `${audit.summary.errorCount}건`;

  // Step 2: Raw preview
  renderRawPreview();

  // Step 3: Review (03-review.png style)
  const excludedCount = audit.rows.filter((r) => r.status !== 'error' && !r.included).length;
  if (els.pillBlocked) els.pillBlocked.textContent = `차단 ${audit.summary.errorCount}건`;
  if (els.pillWarn) els.pillWarn.textContent = `경고 ${audit.summary.warnCount}건`;
  if (els.pillOk) els.pillOk.textContent = `정상 ${audit.summary.okCount}행`;
  if (els.pillExcluded) els.pillExcluded.textContent = `제외 ${excludedCount}행`;
  if (els.reviewFileMeta) {
    els.reviewFileMeta.textContent = `${state.sourceLabel} · 체험 열 매핑 v1 · ${audit.summary.totalRows}행`;
  }

  if (els.reviewBody) {
    els.reviewBody.replaceChildren();
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = audit.rows.filter((r) => {
      if (state.filterStatus !== 'all' && r.status !== state.filterStatus) return false;
      if (!q) return true;
      return `${r.vendor} ${r.item} ${r.messages.join(' ')}`.toLowerCase().includes(q);
    });

    if (filtered.length === 0) {
      const tr = el('tr');
      const td = el('td', 'sb-empty-cell', '조건에 맞는 검수 행이 없습니다.');
      td.colSpan = 7;
      tr.appendChild(td);
      labelCompactRow(tr);
      els.reviewBody.appendChild(tr);
    } else {
      for (const row of filtered) {
        const tr = el('tr', `sb-row sb-row-${row.status}`);
        const statusTd = el('td', 'od-status-cell');
        const label = row.status === 'error' ? '차단' : row.status === 'warn' ? '경고' : '정상';
        statusTd.appendChild(el('span', `od-pill od-pill-${row.status}`, label));
        statusTd.appendChild(el('span', 'od-row-chip', `확인 ${row.rowNumber + 1}행`));
        tr.appendChild(statusTd);

        tr.appendChild(el('td', '', row.vendor || '(거래처 없음)'));
        tr.appendChild(el('td', '', row.item || '(품목 없음)'));
        tr.appendChild(el('td', 'num', row.orderQty > 0 ? String(row.orderQty) : row.rawQty || '0'));
        tr.appendChild(el('td', 'num', row.unitPrice > 0 ? row.unitPrice.toLocaleString('ko-KR') : '—'));

        const orderCalc =
          row.status === 'error' ? null : calcKrwAmounts(row.unitPrice, row.orderQty, row.vatMode);
        tr.appendChild(el('td', 'num', orderCalc ? orderCalc.total.toLocaleString('ko-KR') : '—'));

        const msgTd = el('td', 'od-reason-cell');
        msgTd.appendChild(
          el(
            'span',
            `sb-diag-msg ${row.status !== 'ok' ? 'is-alert' : ''}`,
            row.messages.length > 0 ? row.messages.join(' · ') : '기준단가 및 필수 항목 정상 확인'
          )
        );
        tr.appendChild(msgTd);
        labelCompactRow(tr, ['확인 상태', '거래처', '품목', '발주수량', '단가', '주문 금액', '검수 사유']);
        els.reviewBody.appendChild(tr);
      }
    }
  }

  // Step 4: Fulfillment (04-fulfillment.png style)
  if (els.ffSupply) els.ffSupply.textContent = fmtKrw(audit.summary.totalSupply);
  if (els.ffVat) els.ffVat.textContent = fmtKrw(audit.summary.totalVat);
  if (els.ffTotal) els.ffTotal.textContent = fmtKrw(audit.summary.totalAmount);
  if (els.fulfillStatusPill) {
    els.fulfillStatusPill.textContent = hasOverflow
      ? '합계 안전 범위 초과 (확정 잠김)'
      : hasOverrideErrors
        ? '출고 오류 수정 필요'
        : isConfirmed
          ? '출고 확정 완료'
          : '출고 확정 대기';
    els.fulfillStatusPill.classList.toggle('is-done', isConfirmed);
  }
  if (els.fulfillCheck) {
    els.fulfillCheck.disabled = Boolean(state.parseError || hasOverrideErrors || hasOverflow || validCount === 0);
  }
  if (els.confirmPublishBtn) {
    els.confirmPublishBtn.disabled = !isConfirmed || statements.length === 0;
  }

  if (els.ffBody) {
    els.ffBody.replaceChildren();
    const editableRows = audit.rows.filter((r) => r.baseValid);
    if (editableRows.length === 0) {
      const tr = el('tr');
      const td = el('td', 'sb-empty-cell', '출고 가능한 정상/경고 행이 없습니다.');
      td.colSpan = 9;
      tr.appendChild(td);
      labelCompactRow(tr);
      els.ffBody.appendChild(tr);
    } else {
      for (const row of editableRows) {
        const tr = el('tr');
        const itemTd = el('td');
        itemTd.appendChild(el('div', 'od-strong-cell', row.item));
        itemTd.appendChild(el('div', 'od-sub-cell', `${row.vendor} · 부가세 ${row.vatMode}`));
        tr.appendChild(itemTd);

        tr.appendChild(el('td', 'num', `${row.orderQty}개`));

        const shipTd = el('td', 'num');
        const shipInput = document.createElement('input');
        shipInput.type = 'text';
        shipInput.inputMode = 'numeric';
        shipInput.className = 'sb-qty-input';
        shipInput.value = row.overrideRaw !== undefined ? row.overrideRaw : String(row.shipQty);
        shipInput.setAttribute('aria-label', `${row.rowNumber}행 ${row.item} 실제 출고수량`);
        shipInput.addEventListener('change', () => {
          const prev = state.overrides[row.rowIndex] || {};
          state.overrides[row.rowIndex] = { ...prev, shipQty: shipInput.value.trim() };
          invalidateConfirmation();
          renderAll();
        });
        shipTd.appendChild(shipInput);
        tr.appendChild(shipTd);

        tr.appendChild(el('td', 'num', row.unitPrice.toLocaleString('ko-KR')));
        tr.appendChild(el('td', 'num', row.overrideError ? '—' : row.supply.toLocaleString('ko-KR')));
        tr.appendChild(el('td', 'num', row.overrideError ? '—' : row.vat.toLocaleString('ko-KR')));
        tr.appendChild(el('td', 'num od-strong-cell', row.overrideError ? '—' : row.total.toLocaleString('ko-KR')));

        const stateTd = el('td');
        if (row.overrideError) {
          stateTd.appendChild(el('span', 'od-pill od-pill-error', row.errors[0] || '출고 입력 오류'));
        } else if (!row.included || row.shipQty === 0) {
          stateTd.appendChild(el('span', 'od-pill od-pill-muted', '출고 제외'));
        } else if (row.shipQty !== row.orderQty) {
          stateTd.appendChild(el('span', 'od-pill od-pill-warn', `부분 (${row.orderQty}→${row.shipQty})`));
        } else {
          stateTd.appendChild(el('span', 'od-pill od-pill-ok', '전량 출고'));
        }
        tr.appendChild(stateTd);

        const incTd = el('td', 'center');
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = row.included;
        chk.setAttribute('aria-label', `${row.rowNumber}행 명세서 포함`);
        chk.addEventListener('change', () => {
          const prev = state.overrides[row.rowIndex] || {};
          state.overrides[row.rowIndex] = { ...prev, included: chk.checked };
          invalidateConfirmation();
          renderAll();
        });
        incTd.appendChild(chk);
        tr.appendChild(incTd);
        labelCompactRow(tr, ['품목 · 거래처', '발주수량', '출고수량', '단가', '공급가액', '부가세', '합계', '출고 상태', '명세서에 포함']);
        els.ffBody.appendChild(tr);
      }
    }
  }

  // Step 5: Publish & Statement Cards (05-publish.png style)
  if (els.vendorTabs && els.statementCard) {
    els.vendorTabs.replaceChildren();
    els.statementCard.replaceChildren();

    if (state.parseError) {
      els.statementCard.appendChild(
        el(
          'div',
          'sb-trunc-banner',
          `[출력 잠김] 최근 입력 실패("${state.parseError}")로 인해 명세서 미리보기·내보내기가 잠겼습니다. 상단 배너에서 정상 입력 또는 복구를 진행하세요.`
        )
      );
    } else if (hasOverflow) {
      els.statementCard.appendChild(
        el(
          'div',
          'sb-trunc-banner',
          '[합계 안전 범위 초과로 전체 주문 확정 잠김] 안전 정수 상한을 초과한 품목이 포함되어 부분 명세서 미리보기·내보내기를 차단했습니다. 수량·단가를 수정해 주세요.'
        )
      );
    } else if (statements.length === 0) {
      els.statementCard.appendChild(
        el('p', 'sb-empty-statement', '발행 가능한 출고 확정 품목이 없습니다. 4단계 [출고 확인]에서 출고수량을 1 이상으로 지정해 주세요.')
      );
    } else {
      if (!statements.some((s) => s.vendor === state.activeVendor)) {
        state.activeVendor = statements[0].vendor;
      }

      statements.forEach((st, index) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `sb-vendor-tab ${st.vendor === state.activeVendor ? 'is-active' : ''}`;
        btn.appendChild(el('span', '', st.vendor));
        btn.setAttribute('aria-pressed', String(st.vendor === state.activeVendor));
        btn.appendChild(el('span', 'od-pill od-pill-ok', `${st.items.length}건 · ${isConfirmed ? 'CSV 가능' : '미리보기'}`));
        btn.addEventListener('click', () => {
          state.activeVendor = st.vendor;
          renderAll();
          els.vendorTabs.children[index]?.focus({ preventScroll: true });
        });
        els.vendorTabs.appendChild(btn);
      });

      const active = statements.find((s) => s.vendor === state.activeVendor) || statements[0];
      if (!isConfirmed) {
        els.statementCard.appendChild(
          el(
            'div',
            'sb-trunc-banner',
            '[미확정 초안 — 4단계 출고 확정 전] 아래 명세서는 미리보기 전용입니다. 정리본 CSV 다운로드는 4단계 [출고 확인]에서 확정 체크 후 활성화됩니다.'
          )
        );
      }
      const head = el('div', 'sb-stmt-head');
      const titleBox = el('div');
      titleBox.appendChild(
        el('span', 'sb-stmt-watermark', isConfirmed ? 'TD-TRIAL-0001 · 출고 확정 미리보기' : 'TD-TRIAL-0001 · 미확정 초안 (확정 전)')
      );
      titleBox.appendChild(el('h4', '', `거래명세서 · ${active.vendor} 귀하`));
      head.appendChild(titleBox);

      const metaBox = el('div', 'sb-stmt-meta');
      metaBox.appendChild(el('p', '', `${isConfirmed ? '확정된' : '예상'} 출고 품목 ${active.items.length}개`));
      metaBox.appendChild(el('p', '', `부가세 기준: ${active.vatModes.join(', ')}`));
      const scopeParts = [];
      if (audit.summary.errorCount > 0) scopeParts.push(`오류 제외 ${audit.summary.errorCount}건`);
      const excludedManual = audit.rows.filter((r) => r.baseValid && !r.overrideError && (!r.included || r.shipQty === 0)).length;
      if (excludedManual > 0) scopeParts.push(`출고 제외 ${excludedManual}건`);
      if (audit.summary.truncatedCount > 0) scopeParts.push(`20행 상한 생략 ${audit.summary.truncatedCount}건`);
      if (scopeParts.length > 0) {
        metaBox.appendChild(el('p', '', `제외·생략 범위: ${scopeParts.join(' · ')}`));
      }
      head.appendChild(metaBox);
      els.statementCard.appendChild(head);

      const tblWrap = el('div', 'sb-stmt-table-wrap trial-adaptive-wrap');
      const tbl = el('table', 'sb-stmt-table trial-adaptive-table trial-statement-table');
      tbl.setAttribute('role', 'table');
      tbl.setAttribute('aria-label', '연습용 거래명세서 품목');
      const thead = el('thead');
      thead.setAttribute('role', 'rowgroup');
      const htr = el('tr');
      htr.setAttribute('role', 'row');
      const resultLabels = ['품목명', '발주', '출고', '단가', '공급가액', '부가세', '합계'];
      for (const colName of resultLabels) {
        const th = el('th', '', colName);
        th.setAttribute('role', 'columnheader');
        th.scope = 'col';
        htr.appendChild(th);
      }
      thead.appendChild(htr);
      tbl.appendChild(thead);

      const tbody = el('tbody');
      tbody.setAttribute('role', 'rowgroup');
      for (const item of active.items) {
        const itr = el('tr');
        itr.appendChild(el('td', '', item.item));
        itr.appendChild(el('td', 'num', String(item.orderQty)));
        itr.appendChild(el('td', 'num', String(item.shipQty)));
        itr.appendChild(el('td', 'num', fmtKrw(item.unitPrice)));
        itr.appendChild(el('td', 'num', fmtKrw(item.supply)));
        itr.appendChild(el('td', 'num', fmtKrw(item.vat)));
        itr.appendChild(el('td', 'num', fmtKrw(item.total)));
        labelCompactRow(itr, resultLabels);
        tbody.appendChild(itr);
      }
      tbl.appendChild(tbody);
      tblWrap.appendChild(tbl);
      els.statementCard.appendChild(tblWrap);

      const foot = el('div', 'sb-stmt-totals');
      if (active.exemptSupplySum > 0 || active.zeroRatedSupplySum > 0) {
        if (active.taxableSupplySum > 0) {
          foot.appendChild(el('div', '', `과세 공급가액 ${fmtKrw(active.taxableSupplySum)}`));
        }
        if (active.zeroRatedSupplySum > 0) {
          foot.appendChild(el('div', '', `영세율 공급가액 ${fmtKrw(active.zeroRatedSupplySum)}`));
        }
        if (active.exemptSupplySum > 0) {
          foot.appendChild(el('div', '', `면세 공급가액 ${fmtKrw(active.exemptSupplySum)}`));
        }
      } else {
        foot.appendChild(el('div', '', `공급가액 ${fmtKrw(active.supplySum)}`));
      }
      foot.appendChild(el('div', '', `부가세 ${fmtKrw(active.vatSum)}`));
      foot.appendChild(el('div', 'is-grand', `합계 ${fmtKrw(active.totalSum)}`));
      els.statementCard.appendChild(foot);
    }
  }

  // Export CSV buttons (Step 3 + Step 5)
  const cleanRows = audit.rows.filter((r) => r.status !== 'error' && r.included && r.shipQty > 0);
  const flaggedRows = audit.rows.filter((r) => r.status === 'error' || r.status === 'warn');

  const downloadCleanHandler = () => {
    const headers = ['거래처', '품목명', '발주수량', '실제출고수량', '단가', '부가세기준', '공급가액', '부가세', '합계금액', '검수메모'];
    const totalInput = audit.summary.totalRows + audit.summary.truncatedCount;
    const excludedManual = audit.rows.filter((r) => r.baseValid && !r.overrideError && (!r.included || r.shipQty === 0)).length;
    const scopeNote = `[안내] 무료 체험판 출력 — 전체 ${totalInput}행 중 20행 상한 반영 ${audit.summary.totalRows}건 · 포함 ${cleanRows.length}건 · 오류 제외 ${audit.summary.errorCount}건 · 출고 제외 ${excludedManual}건 · 상한 생략 ${audit.summary.truncatedCount}건 (실거래 전체 확정본 용도 아님)`;
    const matrix = [
      ...cleanRows.map((r) => [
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
      ]),
      ['안내(체험판 범위)', scopeNote, '', '', '', '', '', '', '', '실거래 전체 확정본 용도 아님']
    ];
    triggerCsvDownload('orderdesk-trial-cleaned.csv', toCsvWithBom(headers, matrix));
  };

  const downloadErrorsHandler = () => {
    const headers = ['행번호', '등급', '거래처', '품목명', '발주수량', '단가', '진단사유'];
    const matrix = flaggedRows.map((r) => [
      r.rowNumber + 1,
      r.status === 'error' ? '차단' : '경고',
      r.vendor,
      r.item,
      r.rawQty,
      r.rawPrice,
      r.messages.join(' | ')
    ]);
    triggerCsvDownload('orderdesk-trial-issues.csv', toCsvWithBom(headers, matrix));
  };

  if (els.dlClean) {
    els.dlClean.disabled = !isConfirmed || cleanRows.length === 0;
    els.dlClean.onclick = downloadCleanHandler;
  }
  if (els.dlErrors) {
    els.dlErrors.disabled = flaggedRows.length === 0;
    els.dlErrors.onclick = downloadErrorsHandler;
  }
  if (els.reviewDlErrorsBtn) {
    els.reviewDlErrorsBtn.disabled = flaggedRows.length === 0;
    els.reviewDlErrorsBtn.onclick = downloadErrorsHandler;
  }
}

function wireEvents() {
  els.navBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setViewAndStep(btn.getAttribute('data-sb-view'));
    });
  });

  els.stepperBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setViewAndStep('workspace', Number(btn.getAttribute('data-sb-step')));
    });
  });

  [els.sampleMessy, els.step1Messy].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (loadDelimited(SAMPLE_DATASETS.messy.csv, '샘플 A · 오류연습.csv', 'messy', btn === els.step1Messy ? 2 : 3) !== false) focusActiveHeading();
    });
  });

  [els.sampleClean, els.step1Clean].forEach((btn) => {
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (loadDelimited(SAMPLE_DATASETS.clean.csv, '샘플 B · 기본발주.csv', 'clean', btn === els.step1Clean ? 2 : 3) !== false) focusActiveHeading();
    });
  });

  [els.uploadBtn, els.step1UploadBtn].forEach((btn) => {
    if (btn && els.fileInput) {
      btn.addEventListener('click', () => els.fileInput.click());
    }
  });

  if (els.fileInput) {
    els.fileInput.addEventListener('change', async () => {
      const file = els.fileInput.files?.[0];
      if (!file) return;
      if (file.size > MAX_INPUT_BYTES) {
        invalidateConfirmation();
        state.parseError = `체험판 파일 용량 상한(5MiB)을 초과했습니다 (${(file.size / (1024 * 1024)).toFixed(1)}MiB). 민감정보를 덜어 낸 일부 행을 복사해 붙여넣어 주세요.`;
        els.fileInput.value = '';
        renderAll();
        return;
      }
      const buffer = await file.arrayBuffer();
      const text = decodeFileBytes(new Uint8Array(buffer));
      loadDelimited(text, file.name, null, 2);
      els.fileInput.value = '';
    });
  }

  if (els.applyPasteBtn && els.pasteText) {
    els.applyPasteBtn.addEventListener('click', () => {
      const text = els.pasteText.value;
      if (!text.trim()) return;
      if (new TextEncoder().encode(text).byteLength > MAX_INPUT_BYTES) {
        invalidateConfirmation();
        state.parseError = '붙여넣기 텍스트가 체험판 허용 용량(5MiB)을 초과했습니다. 20행 이하로 나눠서 붙여넣어 주세요.';
        renderAll();
        return;
      }
      if (loadDelimited(text, '직접 붙여넣기 데이터.tsv', null, 2) !== false) focusActiveHeading();
    });
  }

  if (els.gotoStep2Btn) els.gotoStep2Btn.addEventListener('click', () => setViewAndStep('workspace', 2));
  if (els.applyAndReviewBtn) els.applyAndReviewBtn.addEventListener('click', () => setViewAndStep('workspace', 3));
  if (els.openMappingFromReviewBtn) els.openMappingFromReviewBtn.addEventListener('click', () => setViewAndStep('workspace', 2));
  if (els.gotoFulfillBtn) els.gotoFulfillBtn.addEventListener('click', () => setViewAndStep('workspace', 4));
  if (els.backToReviewBtn) els.backToReviewBtn.addEventListener('click', () => setViewAndStep('workspace', 3));
  if (els.backToFulfillBtn) els.backToFulfillBtn.addEventListener('click', () => setViewAndStep('workspace', 4));
  if (els.newWorkBtn) els.newWorkBtn.addEventListener('click', () => setViewAndStep('workspace', 1));

  if (els.fulfillCheck) {
    els.fulfillCheck.addEventListener('change', () => {
      if (els.fulfillCheck.checked) {
        if (state.parseError) {
          invalidateConfirmation();
          renderAll();
          return;
        }
        const audit = auditOrders(state.rawRows, state.mapping, {
          defaultVatMode: state.defaultVatMode,
          overrides: state.overrides
        });
        if (audit.rows.some((r) => r.overrideError)) {
          invalidateConfirmation();
          renderAll();
          return;
        }
        state.confirmedSignature = computeOrderSnapshotSignature(audit.rows, state.defaultVatMode, state.mapping);
        state.confirmedFulfillment = true;
      } else {
        invalidateConfirmation();
      }
      renderAll();
    });
  }
  if (els.confirmPublishBtn) {
    els.confirmPublishBtn.addEventListener('click', () => {
      if (!state.confirmedFulfillment) return;
      setViewAndStep('workspace', 5);
    });
  }

  const bindMap = (selectEl, key) => {
    if (!selectEl) return;
    selectEl.addEventListener('change', () => {
      state.mapping[key] = Number(selectEl.value);
      invalidateConfirmation();
      renderAll();
    });
  };
  bindMap(els.mapVendor, 'vendor');
  bindMap(els.mapItem, 'item');
  bindMap(els.mapQty, 'qty');
  bindMap(els.mapPrice, 'unitPrice');
  bindMap(els.mapVat, 'vatMode');

  [els.mapDefaultVat, els.ffVatSelect].forEach((sel) => {
    if (!sel) return;
    sel.addEventListener('change', () => {
      state.defaultVatMode = ['포함', '면세', '영세'].includes(sel.value) ? sel.value : '별도';
      if (els.mapDefaultVat) els.mapDefaultVat.value = state.defaultVatMode;
      if (els.ffVatSelect) els.ffVatSelect.value = state.defaultVatMode;
      invalidateConfirmation();
      renderAll();
    });
  });

  if (els.filterSelect) {
    els.filterSelect.addEventListener('change', () => {
      state.filterStatus = els.filterSelect.value;
      renderAll();
    });
  }
  if (els.searchInput) {
    els.searchInput.addEventListener('input', () => {
      state.searchQuery = els.searchInput.value;
      renderAll();
    });
  }
}

renderCatalog();
wireEvents();
loadDelimited(SAMPLE_DATASETS.messy.csv, '샘플 A · 오류연습.csv', 'messy', 3);
