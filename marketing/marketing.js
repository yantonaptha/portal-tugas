/**
 * marketing/marketing.js — Portal Marketing, Manajemen & Super Admin L5 (Terisolasi)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import {
  escapeHtml, priorityBadgeHtml, typeBadgeHtml,
  setButtonLoading, generateRequestId
} from '../shared/ui.js';

let currentUser = null;
let masterBundle = { jenisTugas: [], katalog: { customers: [], products: [] }, marketingList: [] };
let orderList = [];
let modifiedPriorities = {};
let activeFormRequestId = generateRequestId();

// ============================================================================
// BOOTSTRAP & MASTER DATA
// ============================================================================
async function init() {
  try {
    currentUser = await requireDivisionAuth(['marketing']);
    if (!currentUser) return;

    document.getElementById('myNamaMkt').textContent = currentUser.nama;
    document.getElementById('myLevelMkt').textContent = currentUser.level;
    document.getElementById('myNikMkt').textContent = currentUser.nik;

    const lblDiv = document.getElementById('lblDivisiMkt');
    if (currentUser.level >= 5 || currentUser.divisi === 'ADMIN') {
      lblDiv.textContent = 'Divisi IT / Super Admin (L5)';
    } else if (currentUser.divisi === 'MANAGEMENT' || currentUser.level >= 3) {
      lblDiv.textContent = 'Manajemen & Direksi';
    }

    await Promise.all([loadMasterBundle(), loadOrders(false)]);
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      clearDeviceSession();
      window.location.replace('../');
    } else if (err.code !== 'APP_OFF') {
      Swal.fire('Gagal Memuat', err.message, 'error');
    }
  }
}

async function loadMasterBundle() {
  const res = await callApi('master_get_bundle', {});
  masterBundle = res.data || masterBundle;
  populateJenisDropdown();
  populateMarketingDropdown();
}

function populateJenisDropdown() {
  const sel = document.getElementById('mktKodeJenis');
  const list = masterBundle.jenisTugas || [];
  sel.innerHTML = list.map(j =>
    `<option value="${escapeHtml(j.kodeJenis)}">${escapeHtml(j.icon)} ${escapeHtml(j.namaTugas)}</option>`
  ).join('');
}

function populateMarketingDropdown(selectedName = '') {
  const sel = document.getElementById('mktNamaMarketing');
  const names = (masterBundle.marketingList || []).map(m => m.nama);
  if (names.length === 0) names.push(currentUser.nama);

  const cleanSel = String(selectedName || (currentUser.divisi === 'MARKETING' ? currentUser.nama : names[0])).trim();
  if (cleanSel && !names.some(n => n.toLowerCase() === cleanSel.toLowerCase())) {
    names.push(cleanSel);
  }

  sel.innerHTML = names.map(n =>
    `<option value="${escapeHtml(n)}" ${n.toLowerCase() === cleanSel.toLowerCase() ? 'selected' : ''}>${escapeHtml(n)}</option>`
  ).join('');
}

function getJenisConfig(kodeJenis) {
  return (masterBundle.jenisTugas || []).find(j => j.kodeJenis === kodeJenis) || null;
}

// ============================================================================
// MUAT & RENDER ANTREAN
// ============================================================================
async function loadOrders(isManual = false) {
  const btn = document.getElementById('btnRefreshMkt');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: false });
    orderList = res.data || [];
    modifiedPriorities = {};
    updateSavePriorityBar();
    document.getElementById('labelTotalTugasMkt').textContent = `${orderList.length} Pesanan`;
    renderOrders();
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      clearDeviceSession();
      window.location.replace('../');
    } else if (err.code !== 'APP_OFF') {
      Swal.fire('Gagal Memuat', err.message, 'error');
    }
  } finally {
    if (isManual) setButtonLoading(btn, false, '🔄 Refresh');
  }
}

function findAction(item, type) {
  return (item.availableActions || []).find(a => a.actionType === type) || null;
}

function renderOrders() {
  const host = document.getElementById('taskListMkt');
  if (!orderList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada pesanan aktif.</div>';
    return;
  }

  host.innerHTML = orderList.map(item => {
    const idAttr = escapeHtml(item.idPipeline);
    const prio = item.prioritas;
    const actEdit = findAction(item, 'EDIT_ORDER');
    const actPending = findAction(item, 'PENDING');
    const actResume = findAction(item, 'RESUME');
    const actRollback = findAction(item, 'ROLLBACK');
    const actArchive = findAction(item, 'ARCHIVE_MANUAL');
    const actBypass = findAction(item, 'BYPASS_L5');

    const pillsHtml = (item.pipelineSteps || []).map(st =>
      `<span class="step-pill ${st.done ? 'done' : (st.isCurrent ? 'current' : '')}">${escapeHtml(st.kodeStep)}</span>`
    ).join('');

    const pendingBanner = item.isPending
      ? `<div class="pending-banner">⏸️ <b>PENDING${item.pendingLevel >= 3 ? ' [DIREKSI L3]' : ''}:</b> <i>${escapeHtml(item.pendingReason)}</i> <span style="font-size:10px;">(oleh ${escapeHtml(item.pendingBy)})</span></div>`
      : '';

    const editBtn = actEdit
      ? `<button type="button" class="btn-mini" data-act="edit" data-id="${idAttr}" style="background:#f0fdf4;color:#16a34a;border:1.5px solid #86efac;">✏️ Edit Data</button>`
      : '<span style="font-size:10px;color:#64748b;">🔒 Tuntas / Terkunci</span>';

    const disUp = (item.isDone || prio <= 1) ? 'disabled style="opacity:0.35;"' : '';
    const disDown = (item.isDone || prio >= 3) ? 'disabled style="opacity:0.35;"' : '';

    const secondaryBtns = [];
    if (actBypass) secondaryBtns.push(`<button type="button" class="btn-mini" data-act="bypass" data-id="${idAttr}" style="background:linear-gradient(135deg,#4f46e5,#7c3aed);color:#fff;">⚡ Bypass L5</button>`);
    if (actRollback) secondaryBtns.push(`<button type="button" class="btn-mini" data-act="rollback" data-id="${idAttr}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;">⏪ Rollback</button>`);
    if (actPending) secondaryBtns.push(`<button type="button" class="btn-mini" data-act="pending" data-id="${idAttr}" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;">⏸️ Pending</button>`);
    if (actResume) secondaryBtns.push(`<button type="button" class="btn-mini" data-act="resume" data-id="${idAttr}" style="background:#dcfce7;color:#16a34a;border:1px solid #86efac;">▶️ Lanjutkan</button>`);
    if (!actResume && item.isPending && item.pendingLevel >= 3) secondaryBtns.push('<span style="font-size:10.5px;color:#ef4444;font-weight:700;">🔒 Pending Direksi (L3)</span>');
    if (actArchive) secondaryBtns.push(`<button type="button" class="btn-mini" data-act="archive" data-id="${idAttr}" style="background:#fee2e2;color:#ef4444;border:1px solid #fca5a5;">⛔ Arsipkan</button>`);

    return `
      <div class="card-task">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <div>
            <span style="font-weight:900;color:#0284c7;font-family:monospace;font-size:13px;">${escapeHtml(item.noPermintaan)}</span>
            <span style="font-size:10px;color:#64748b;font-family:monospace;margin-left:4px;">[${idAttr}]</span>
          </div>
          ${priorityBadgeHtml(prio)}
        </div>

        <div style="font-weight:900;font-size:14.5px;color:#1e293b;">${escapeHtml(item.customer)}</div>
        <div style="font-size:11.5px;color:#64748b;margin:2px 0;">
          📄 <b>PO:</b> ${escapeHtml(item.noPo)} | 👤 <b>Mkt:</b> <span style="color:#0284c7;font-weight:700;">${escapeHtml(item.namaMarketing)}</span>
        </div>

        <div style="font-size:12px;color:#334155;background:#f8fafc;padding:6px 8px;border-radius:6px;border:1px solid #e2e8f0;margin:5px 0;">
          📦 <b>${escapeHtml(item.produk)}</b> (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)}) ${typeBadgeHtml(item.namaJenis, item.warnaBadge, item.iconJenis)}<br>
          📅 <b>Target:</b> <span style="color:#b45309;font-weight:700;">${escapeHtml(item.deadline)}</span>
          ${item.revisiCount > 0 ? ` | 🔄 <span style="color:#dc2626;font-weight:700;">Revisi ${item.revisiCount}x</span>` : ''}
        </div>

        <div class="step-pills">${pillsHtml}</div>
        <div style="font-size:11px;color:#475569;">Status: <b>${escapeHtml(item.statusGlobal)}</b> <span style="color:#94a3b8;">(${escapeHtml(item.deptPegang)})</span></div>
        ${pendingBanner}

        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:6px;border-top:1px dashed #cbd5e1;">
          <div>${editBtn}</div>
          <div style="display:flex;align-items:center;gap:5px;">
            <span style="font-size:11px;font-weight:bold;color:#0284c7;">P-${prio}</span>
            <button type="button" data-act="prio-up" data-id="${idAttr}" ${disUp} style="background:#e2e8f0;border:1px solid #cbd5e1;padding:4px 10px;border-radius:5px;font-size:11px;cursor:pointer;">⬆️</button>
            <button type="button" data-act="prio-down" data-id="${idAttr}" ${disDown} style="background:#e2e8f0;border:1px solid #cbd5e1;padding:4px 10px;border-radius:5px;font-size:11px;cursor:pointer;">⬇️</button>
          </div>
        </div>

        ${secondaryBtns.length ? `<div class="secondary-actions">${secondaryBtns.join('')}</div>` : ''}
      </div>`;
  }).join('');
}

// ============================================================================
// FORM MODAL CREATE / EDIT DINAMIS
// ============================================================================
function setFieldError(inputId, errId, isErr) {
  const el = document.getElementById(inputId);
  const err = document.getElementById(errId);
  if (el) el.classList.toggle('input-error', isErr);
  if (err) err.style.display = isErr ? 'block' : 'none';
}

function resetFormErrors() {
  [
    ['mktKodeJenis', 'errMktKodeJenis'], ['mktNoPo', 'errMktNoPo'],
    ['mktNoPermintaan', 'errMktNoPermintaan'], ['mktCustomer', 'errMktCustomer'],
    ['mktProduk', 'errMktProduk'], ['mktQty', 'errMktQty'], ['mktDeadline', 'errMktDeadline']
  ].forEach(([i, e]) => setFieldError(i, e, false));
}

function applyDynamicFormRules(kodeJenis) {
  const cfg = getJenisConfig(kodeJenis);
  const wajibPo = cfg ? cfg.wajibNoPo : true;
  const wajibProduk = cfg ? cfg.wajibProdukQty : true;

  document.getElementById('boxMktNoPo').style.display = wajibPo ? 'block' : 'none';
  document.getElementById('gridPoPermintaan').style.gridTemplateColumns = wajibPo ? '1fr 1fr' : '1fr';
  document.getElementById('boxTeknisPabrik').style.display = wajibProduk ? 'block' : 'none';

  if (!wajibPo) setFieldError('mktNoPo', 'errMktNoPo', false);
  if (!wajibProduk) {
    setFieldError('mktProduk', 'errMktProduk', false);
    setFieldError('mktQty', 'errMktQty', false);
  }
}

function openCreateModal() {
  resetFormErrors();
  activeFormRequestId = generateRequestId();
  document.getElementById('mktModalMode').value = 'ADD';
  document.getElementById('mktIdPipeline').value = '';
  document.getElementById('mktModalHeader').textContent = '➕ INPUT PESANAN BARU';
  document.getElementById('mktIdPipelineBadge').style.display = 'none';
  document.getElementById('btnSimpanMkt').textContent = 'Simpan & Terbitkan';
  document.getElementById('btnSimpanMkt').style.background = '#0284c7';

  ['mktNoPo', 'mktNoPermintaan', 'mktCustomer', 'mktProduk', 'mktQty', 'mktCatatan'].forEach(id => {
    document.getElementById(id).value = '';
  });
  document.getElementById('mktPrioritas').value = '3';
  document.getElementById('mktSatuan').value = 'Liter';
  document.getElementById('mktDeadline').value = new Date().toISOString().split('T')[0];

  const selJenis = document.getElementById('mktKodeJenis');
  selJenis.disabled = false;
  if (selJenis.options.length > 0) selJenis.selectedIndex = 0;
  applyDynamicFormRules(selJenis.value);
  populateMarketingDropdown();

  document.getElementById('modalMarketing').classList.add('open');
}

function openEditModal(idPipeline) {
  const item = orderList.find(x => x.idPipeline === idPipeline);
  if (!item) return;

  resetFormErrors();
  activeFormRequestId = generateRequestId();
  document.getElementById('mktModalMode').value = 'EDIT';
  document.getElementById('mktIdPipeline').value = item.idPipeline;
  document.getElementById('mktModalHeader').textContent = '✏️ EDIT DATA PESANAN';
  document.getElementById('mktIdPipelineBadge').style.display = 'block';
  document.getElementById('lblIdPipeline').textContent = item.idPipeline;
  document.getElementById('btnSimpanMkt').textContent = '💾 Simpan Perubahan';
  document.getElementById('btnSimpanMkt').style.background = '#16a34a';

  const selJenis = document.getElementById('mktKodeJenis');
  selJenis.value = item.kodeJenis;
  // Kunci perubahan jenis tugas bila order sudah melewati langkah awal atau sedang pending
  selJenis.disabled = item.currentStepIndex > 0 || item.isPending;
  applyDynamicFormRules(item.kodeJenis);

  const cfg = getJenisConfig(item.kodeJenis);
  const wajibProduk = cfg ? cfg.wajibProdukQty : true;

  document.getElementById('mktPrioritas').value = String(item.prioritas);
  document.getElementById('mktNoPermintaan').value = item.noPermintaan;
  document.getElementById('mktNoPo').value = item.noPo !== '-' ? item.noPo : '';
  populateMarketingDropdown(item.namaMarketing);
  document.getElementById('mktCustomer').value = item.customer;
  document.getElementById('mktProduk').value = (wajibProduk && item.produk !== '-') ? item.produk : '';
  document.getElementById('mktQty').value = (wajibProduk && item.qty !== '0') ? item.qty : '';
  document.getElementById('mktSatuan').value = item.satuan || 'Liter';
  document.getElementById('mktDeadline').value = item.deadlineYmd || '';
  document.getElementById('mktCatatan').value = item.catatanMarketing !== '-' ? item.catatanMarketing : '';

  document.getElementById('modalMarketing').classList.add('open');
}

function closeOrderModal() {
  document.getElementById('modalMarketing').classList.remove('open');
  document.getElementById('suggestBoxCustomer').classList.add('d-none');
  document.getElementById('suggestBoxProduk').classList.add('d-none');
}

async function submitOrderForm() {
  const mode = document.getElementById('mktModalMode').value;
  const kodeJenis = document.getElementById('mktKodeJenis').value;
  const cfg = getJenisConfig(kodeJenis);
  const wajibPo = cfg ? cfg.wajibNoPo : true;
  const wajibProduk = cfg ? cfg.wajibProdukQty : true;

  const payload = {
    requestId: activeFormRequestId,
    idPipeline: document.getElementById('mktIdPipeline').value,
    kodeJenis,
    prioritas: document.getElementById('mktPrioritas').value,
    noPermintaan: document.getElementById('mktNoPermintaan').value.trim().toUpperCase(),
    noPo: wajibPo ? document.getElementById('mktNoPo').value.trim().toUpperCase() : '-',
    namaMarketing: document.getElementById('mktNamaMarketing').value,
    customer: document.getElementById('mktCustomer').value.trim().toUpperCase(),
    produk: wajibProduk ? document.getElementById('mktProduk').value.trim().toUpperCase() : '',
    qty: wajibProduk ? document.getElementById('mktQty').value.trim() : '1',
    satuan: wajibProduk ? document.getElementById('mktSatuan').value : 'Kegiatan',
    deadline: document.getElementById('mktDeadline').value,
    catatan: document.getElementById('mktCatatan').value.trim()
  };

  let hasErr = false;
  if (!payload.kodeJenis) { setFieldError('mktKodeJenis', 'errMktKodeJenis', true); hasErr = true; }
  if (!payload.noPermintaan) { setFieldError('mktNoPermintaan', 'errMktNoPermintaan', true); hasErr = true; }
  if (!payload.customer) { setFieldError('mktCustomer', 'errMktCustomer', true); hasErr = true; }
  if (!payload.deadline) { setFieldError('mktDeadline', 'errMktDeadline', true); hasErr = true; }
  if (wajibPo && (!payload.noPo || payload.noPo === '-')) { setFieldError('mktNoPo', 'errMktNoPo', true); hasErr = true; }
  if (wajibProduk) {
    if (!payload.produk) { setFieldError('mktProduk', 'errMktProduk', true); hasErr = true; }
    if (!payload.qty || parseFloat(payload.qty) <= 0) { setFieldError('mktQty', 'errMktQty', true); hasErr = true; }
  }
  if (hasErr) return;

  const btn = document.getElementById('btnSimpanMkt');
  const origText = btn.textContent;
  setButtonLoading(btn, true, origText);

  try {
    const action = (mode === 'EDIT') ? 'order_edit' : 'order_create';
    const res = await callApi(action, payload);
    closeOrderModal();
    await Swal.fire({
      icon: 'success',
      title: mode === 'EDIT' ? 'Diperbarui!' : 'Diterbitkan!',
      text: `ID: ${res.idPipeline}`,
      timer: 1400,
      showConfirmButton: false
    });
    await Promise.all([loadOrders(false), loadMasterBundle()]);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Menyimpan', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, origText);
  }
}

// ============================================================================
// AUTO-SUGGEST KATALOG (CUSTOMER & PRODUK)
// ============================================================================
function renderSuggest(inputEl, boxEl, list, emptyMsg) {
  const q = inputEl.value.trim().toLowerCase();
  if (!q) { boxEl.classList.add('d-none'); return; }

  const hits = list.filter(x => x.toLowerCase().includes(q)).slice(0, 6);
  if (hits.length === 0) {
    boxEl.innerHTML = `<div style="padding:10px;font-size:11px;color:#64748b;font-style:italic;">${escapeHtml(emptyMsg)}</div>`;
  } else {
    boxEl.innerHTML = hits.map(val =>
      `<button type="button" class="suggest-item" data-pick="${escapeHtml(val)}">${escapeHtml(val)}</button>`
    ).join('');
  }
  boxEl.classList.remove('d-none');
}

// ============================================================================
// PRIORITAS, PENDING, ROLLBACK, ARSIP & BYPASS L5
// ============================================================================
function changePriority(idPipeline, delta) {
  const item = orderList.find(x => x.idPipeline === idPipeline);
  if (!item || item.isDone) return;
  const next = Math.min(3, Math.max(1, item.prioritas + delta));
  if (next === item.prioritas) return;

  item.prioritas = next;
  modifiedPriorities[idPipeline] = next;
  orderList.sort((a, b) => {
    if (a.isDone !== b.isDone) return a.isDone ? 1 : -1;
    if (!a.isDone && a.prioritas !== b.prioritas) return a.prioritas - b.prioritas;
    return 0;
  });
  updateSavePriorityBar();
  renderOrders();
}

function updateSavePriorityBar() {
  document.getElementById('btnSimpanUrutanWrapper').style.display =
    Object.keys(modifiedPriorities).length > 0 ? 'block' : 'none';
}

async function savePriorities() {
  const btn = document.getElementById('btnSimpanUrutanSubmit');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);
  try {
    const items = Object.entries(modifiedPriorities).map(([idPipeline, prioritas]) => ({ idPipeline, prioritas }));
    await callApi('order_reorder_priority', { items });
    modifiedPriorities = {};
    updateSavePriorityBar();
    await Swal.fire({ icon: 'success', title: 'Prioritas Disimpan!', timer: 1300, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

async function handlePending(idPipeline) {
  const res = await Swal.fire({
    title: 'Pending Pesanan?',
    input: 'textarea',
    inputPlaceholder: 'Tuliskan alasan penahanan / kendala...',
    showCancelButton: true,
    confirmButtonColor: '#eab308',
    confirmButtonText: '⏸️ Bekukan',
    cancelButtonText: 'Batal',
    preConfirm: (val) => {
      if (!val || !val.trim()) Swal.showValidationMessage('Alasan pending wajib diisi!');
      return val.trim();
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_set_pending', { idPipeline, alasan: res.value });
    Swal.fire({ icon: 'success', title: 'Di-Pending!', timer: 1200, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleResume(idPipeline) {
  const res = await Swal.fire({
    title: 'Lanjutkan Order?',
    text: 'Status akan dipulihkan ke tahap sebelum pending.',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#16a34a',
    confirmButtonText: '▶️ Ya, Lanjutkan'
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memulihkan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_resume_pending', { idPipeline });
    Swal.fire({ icon: 'success', title: 'Dilanjutkan!', timer: 1200, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleRollback(item) {
  const act = findAction(item, 'ROLLBACK');
  if (!act || !act.targets || act.targets.length === 0) return;

  const optsHtml = act.targets.map(t => `<option value="${t.index}">${escapeHtml(t.label)}</option>`).join('');
  const res = await Swal.fire({
    title: '⏪ Rollback / Retur Tahap',
    html: `
      <div style="text-align:left;font-size:12px;">
        <div style="background:#fff7ed;border:1px solid #fdba74;padding:8px 10px;border-radius:6px;margin-bottom:10px;">
          <b>${escapeHtml(item.noPermintaan)}</b> — ${escapeHtml(item.customer)}<br>
          Status kini: <b style="color:#c2410c;">${escapeHtml(item.statusGlobal)}</b>
        </div>
        <label class="form-label">Mundurkan ke Tahap Tujuan:*</label>
        <select id="swalRbTarget" class="form-select">${optsHtml}</select>
        <label class="form-label">Alasan Rollback / Retur (Wajib Audit):*</label>
        <textarea id="swalRbReason" class="form-textarea" rows="3" placeholder="Misal: Obat kurang / kendala di jalan, perlu tambah produksi di Mixing..."></textarea>
        <div style="font-size:10.5px;color:#64748b;">*Riwayat tahap sebelumnya (jam berangkat, foto, GPS) tetap tersimpan permanen di Log_Operasional.</div>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#b45309',
    confirmButtonText: '⏪ Eksekusi Rollback',
    cancelButtonText: 'Batal',
    preConfirm: () => {
      const targetStepIndex = document.getElementById('swalRbTarget').value;
      const alasan = document.getElementById('swalRbReason').value.trim();
      if (!alasan) { Swal.showValidationMessage('Alasan rollback wajib diisi!'); return false; }
      return { targetStepIndex: parseInt(targetStepIndex, 10), alasan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses Rollback...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const resp = await callApi('order_rollback', {
      idPipeline: item.idPipeline,
      targetStepIndex: res.value.targetStepIndex,
      alasan: res.value.alasan
    }, { includeRequestId: true });
    await Swal.fire({ icon: 'success', title: 'Rollback Berhasil!', text: resp.pesan, timer: 2200, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Rollback', err.message, 'error');
  }
}

async function handleArchive(idPipeline) {
  const res = await Swal.fire({
    title: 'Arsipkan Pesanan?',
    text: 'Pesanan akan dipindahkan ke sheet Orders_Archive dan hilang dari layar TV.',
    icon: 'warning',
    showCancelButton: true,
    confirmButtonColor: '#ef4444',
    confirmButtonText: 'Ya, Arsipkan'
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Mengarsipkan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_archive_manual', { idPipeline });
    Swal.fire({ icon: 'success', title: 'Diarsipkan!', timer: 1300, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleBypassL5(item) {
  const act = findAction(item, 'BYPASS_L5');
  if (!act || !act.targets) return;

  const optsHtml = '<option value="">-- PILIH STATUS TUJUAN --</option>' +
    act.targets.map(t => `<option value="${escapeHtml(t.value)}">${escapeHtml(t.label)}</option>`).join('');

  const res = await Swal.fire({
    title: '⚡ SUPER ADMIN BYPASS (L5)',
    html: `
      <div style="text-align:left;font-size:12px;">
        <div style="background:#f1f5f9;padding:8px 10px;border-radius:6px;border:1px solid #cbd5e1;margin-bottom:10px;">
          📋 <b>${escapeHtml(item.noPermintaan)}</b> [${escapeHtml(item.idPipeline)}]<br>
          📍 Status Saat Ini: <b style="color:#dc2626;">${escapeHtml(item.statusGlobal)}</b>
        </div>
        <label class="form-label">Tujuan Bypass (Sesuai Pipeline Order):*</label>
        <select id="swalBypassTarget" class="form-select">${optsHtml}</select>
        <label class="form-label">Alasan / Instruksi Bypass (Wajib Audit):*</label>
        <textarea id="swalBypassAlasan" class="form-textarea" rows="2" placeholder="Alasan eksekusi bypass Level 5..."></textarea>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#4f46e5',
    confirmButtonText: '⚡ Eksekusi Bypass',
    cancelButtonText: 'Batal',
    preConfirm: () => {
      const targetValue = document.getElementById('swalBypassTarget').value;
      const alasan = document.getElementById('swalBypassAlasan').value.trim();
      if (!targetValue) { Swal.showValidationMessage('Pilih status tujuan bypass!'); return false; }
      if (!alasan) { Swal.showValidationMessage('Alasan bypass wajib diisi!'); return false; }
      return { targetValue, alasan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Mengeksekusi Bypass...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const resp = await callApi('order_bypass_l5', {
      idPipeline: item.idPipeline,
      targetValue: res.value.targetValue,
      alasan: res.value.alasan
    });
    await Swal.fire({ icon: 'success', title: 'Bypass Berhasil!', html: `Status baru:<br><b style="color:#4f46e5;">${escapeHtml(resp.statusBaru)}</b>`, timer: 1700, showConfirmButton: false });
    await loadOrders(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Bypass', err.message, 'error');
  }
}

// ============================================================================
// EVENT BINDINGS
// ============================================================================
document.getElementById('btnRefreshMkt').addEventListener('click', () => loadOrders(true));
document.getElementById('btnOpenCreateOrder').addEventListener('click', openCreateModal);
document.getElementById('btnCloseMktTop').addEventListener('click', closeOrderModal);
document.getElementById('btnCloseMktBottom').addEventListener('click', closeOrderModal);
document.getElementById('btnSimpanMkt').addEventListener('click', submitOrderForm);
document.getElementById('btnSimpanUrutanSubmit').addEventListener('click', savePriorities);

document.getElementById('mktKodeJenis').addEventListener('change', (e) => applyDynamicFormRules(e.target.value));

const inputCust = document.getElementById('mktCustomer');
const boxCust = document.getElementById('suggestBoxCustomer');
inputCust.addEventListener('input', () => {
  setFieldError('mktCustomer', 'errMktCustomer', false);
  renderSuggest(inputCust, boxCust, masterBundle.katalog.customers || [], 'Customer baru akan disimpan otomatis.');
});
inputCust.addEventListener('focus', () => renderSuggest(inputCust, boxCust, masterBundle.katalog.customers || [], 'Customer baru akan disimpan otomatis.'));
boxCust.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-pick]');
  if (!btn) return;
  inputCust.value = btn.dataset.pick.toUpperCase();
  boxCust.classList.add('d-none');
  setFieldError('mktCustomer', 'errMktCustomer', false);
});

const inputProd = document.getElementById('mktProduk');
const boxProd = document.getElementById('suggestBoxProduk');
inputProd.addEventListener('input', () => {
  setFieldError('mktProduk', 'errMktProduk', false);
  renderSuggest(inputProd, boxProd, masterBundle.katalog.products || [], 'Produk baru akan disimpan otomatis.');
});
inputProd.addEventListener('focus', () => renderSuggest(inputProd, boxProd, masterBundle.katalog.products || [], 'Produk baru akan disimpan otomatis.'));
boxProd.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-pick]');
  if (!btn) return;
  inputProd.value = btn.dataset.pick.toUpperCase();
  boxProd.classList.add('d-none');
  setFieldError('mktProduk', 'errMktProduk', false);
});

document.addEventListener('click', (e) => {
  if (!boxCust.contains(e.target) && e.target !== inputCust) boxCust.classList.add('d-none');
  if (!boxProd.contains(e.target) && e.target !== inputProd) boxProd.classList.add('d-none');
});

[
  ['mktNoPermintaan', 'errMktNoPermintaan'], ['mktNoPo', 'errMktNoPo'],
  ['mktQty', 'errMktQty'], ['mktDeadline', 'errMktDeadline']
].forEach(([inId, errId]) => {
  document.getElementById(inId).addEventListener('input', () => setFieldError(inId, errId, false));
});

document.getElementById('taskListMkt').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const act = btn.dataset.act;
  const id = btn.dataset.id;
  const item = orderList.find(x => x.idPipeline === id);
  if (!item) return;

  if (act === 'edit') openEditModal(id);
  else if (act === 'prio-up') changePriority(id, -1);
  else if (act === 'prio-down') changePriority(id, 1);
  else if (act === 'pending') handlePending(id);
  else if (act === 'resume') handleResume(id);
  else if (act === 'rollback') handleRollback(item);
  else if (act === 'archive') handleArchive(id);
  else if (act === 'bypass') handleBypassL5(item);
});

window.addEventListener('DOMContentLoaded', init);
