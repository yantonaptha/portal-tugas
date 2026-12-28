/**
 * gudang/gudang.js — Portal Stok & Delivery (Backend-Driven + Dispatch + e-POD + Rollback)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import { acquireGps } from '../shared/gps.js';
import { createPhotoPicker } from '../shared/photo.js';
import {
  escapeHtml, priorityBadgeHtml, typeBadgeHtml,
  setButtonLoading, copyTextToClipboard, generateRequestId
} from '../shared/ui.js';

let currentUser = null;
let masterArmada = [];
let masterSopir = [];
let taskList = [];
let activeDispatchReqId = generateRequestId();
let activePodReqId = generateRequestId();

const dispatchPhotoPicker = createPhotoPicker({
  inputEl: document.getElementById('inputFotoGudang'),
  btnPilihEl: document.getElementById('btnPilihFotoGudang'),
  gridEl: document.getElementById('gridPreviewFotoGudang'),
  countEl: document.getElementById('labelFotoCountGudang'),
  areaEl: document.getElementById('dspPhotoArea'),
  errEl: document.getElementById('errDspFoto'),
  maxPhotos: 8
});

const podPhotoPicker = createPhotoPicker({
  inputEl: document.getElementById('inputFotoGdgPod'),
  btnPilihEl: document.getElementById('btnPilihFotoGdgPod'),
  gridEl: document.getElementById('gridPreviewFotoGdgPod'),
  countEl: document.getElementById('labelFotoCountGdgPod'),
  areaEl: document.getElementById('gdgPodPhotoArea'),
  errEl: document.getElementById('errGdgPodFoto'),
  maxPhotos: 8
});

async function init() {
  try {
    currentUser = await requireDivisionAuth(['gudang']);
    if (!currentUser) return;

    document.getElementById('myNamaGudang').textContent = currentUser.nama;
    document.getElementById('myLevelGudang').textContent = currentUser.level;
    document.getElementById('myNikGudang').textContent = currentUser.nik;

    await Promise.all([loadMaster(), loadTasks(false)]);
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      clearDeviceSession();
      window.location.replace('../');
    } else if (err.code !== 'APP_OFF') {
      Swal.fire('Gagal Memuat', err.message, 'error');
    }
  }
}

async function loadMaster() {
  const res = await callApi('master_get_bundle', {});
  const d = res.data || {};
  masterArmada = d.armada || [];
  masterSopir = d.sopir || [];

  const sel = document.getElementById('dspSelectSopir');
  sel.innerHTML = '<option value="">-- PILIH SOPIR --</option>' +
    masterSopir.map(s => `<option value="${escapeHtml(s.namaSopir.toUpperCase())}">${escapeHtml(s.displayText.toUpperCase())}</option>`).join('');
}

async function loadTasks(isManual = false) {
  const btn = document.getElementById('btnRefreshGudang');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: true });
    taskList = res.data || [];
    document.getElementById('labelTotalTugasGudang').textContent = `${taskList.length} Pesanan`;
    renderTasks();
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

function renderTasks() {
  const host = document.getElementById('taskListGudang');
  if (!taskList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada tugas gudang aktif.</div>';
    return;
  }

  host.innerHTML = taskList.map(item => {
    const idAttr = escapeHtml(item.idPipeline);
    const actExec = findAction(item, 'EXECUTE_STEP');
    const actRegen = findAction(item, 'REGEN_POD');
    const actGps = findAction(item, 'KOREKSI_GPS');
    const actRollback = findAction(item, 'ROLLBACK');
    const actPending = findAction(item, 'PENDING');
    const actResume = findAction(item, 'RESUME');

    const pillsHtml = (item.pipelineSteps || []).map(st =>
      `<span class="step-pill ${st.done ? 'done' : (st.isCurrent ? 'current' : '')}">${escapeHtml(st.kodeStep)}</span>`
    ).join('');

    let mainHtml = '';
    if (item.isPending) {
      mainHtml = `<div class="pending-banner">⏸️ <b>PESANAN DI-PENDING${item.pendingLevel >= 3 ? ' [DIREKSI L3]' : ''}:</b><br><i>${escapeHtml(item.pendingReason)}</i></div>`;
    } else if (item.isDone) {
      mainHtml = '<div style="font-size:11.5px;color:#16a34a;font-weight:700;margin-top:6px;background:#dcfce7;padding:8px;border-radius:6px;text-align:center;">✅ Pengiriman Selesai / Tuntas</div>';
    } else if (actExec) {
      const bg = /^#[0-9a-fA-F]{3,8}$/.test(actExec.warna || '') ? actExec.warna : '#0284c7';
      mainHtml = `
        <button type="button" class="btn-action" style="background:${bg};"
          data-act="exec" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}"
          data-ui="${escapeHtml(actExec.tipeUi)}" data-label="${escapeHtml(actExec.label)}">
          ${escapeHtml(actExec.label)}
        </button>`;
    } else if (item.waitingHint) {
      mainHtml = `<div class="waiting-hint">⏳ ${escapeHtml(item.waitingHint)}</div>`;
    }

    const extraBtns = [];
    if (actRegen) {
      extraBtns.push(`<button type="button" class="btn-action" style="background:#0284c7;" data-act="regen-pod" data-id="${idAttr}">📲 Buat Ulang Link e-POD (WhatsApp)</button>`);
    }

    const secBtns = [];
    if (actGps) secBtns.push(`<button type="button" class="btn-mini" data-act="gps" data-id="${idAttr}" style="background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;">📍 Koreksi GPS</button>`);
    if (actRollback) secBtns.push(`<button type="button" class="btn-mini" data-act="rollback" data-id="${idAttr}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;">⏪ Rollback / Batalkan</button>`);
    if (actPending) secBtns.push(`<button type="button" class="btn-mini" data-act="pending" data-id="${idAttr}" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;">⏸️ Pending</button>`);
    if (actResume) secBtns.push(`<button type="button" class="btn-mini" data-act="resume" data-id="${idAttr}" style="background:#dcfce7;color:#16a34a;border:1px solid #86efac;">▶️ Lanjutkan</button>`);

    return `
      <div class="card-task">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:4px;">
          <div>
            <div style="font-size:11px;color:#64748b;margin-bottom:2px;">📄 <b>No. PO:</b> <span style="color:#d97706;font-family:monospace;font-weight:bold;">${escapeHtml(item.noPo)}</span></div>
            <span style="font-weight:900;color:#0284c7;font-family:monospace;font-size:13px;">${escapeHtml(item.noPermintaan)}</span>
            <span style="font-size:10px;color:#64748b;font-family:monospace;margin-left:4px;">[${idAttr}]</span>
          </div>
          ${priorityBadgeHtml(item.prioritas)}
        </div>

        <div style="font-weight:900;font-size:14px;color:#1e293b;">${escapeHtml(item.customer)}</div>
        <div style="font-size:12px;color:#334155;background:#f8fafc;padding:6px 8px;border-radius:6px;border:1px solid #e2e8f0;margin:4px 0 6px;">
          📦 <b>${escapeHtml(item.produk)}</b> (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)}) ${typeBadgeHtml(item.namaJenis, item.warnaBadge, item.iconJenis)}<br>
          📅 <b>Target:</b> <span style="color:#b45309;font-weight:bold;">${escapeHtml(item.deadline)}</span>
          ${item.namaArmada !== '-' ? `<br>🚛 <b>Armada:</b> ${escapeHtml(item.namaArmada)} (${escapeHtml(item.noPolisiTruk)}) • ${escapeHtml(item.picKirim)}` : ''}
        </div>

        <div class="step-pills">${pillsHtml}</div>
        <div style="font-size:11px;color:#475569;margin-bottom:4px;">Status Terkini: <b>${escapeHtml(item.statusGlobal)}</b></div>
        ${mainHtml}
        ${extraBtns.join('')}
        ${secBtns.length ? `<div class="secondary-actions">${secBtns.join('')}</div>` : ''}
      </div>`;
  }).join('');
}

// ============================================================================
// POPUP WHATSAPP LINK e-POD (SALIN + BUKA LANGSUNG)
// ============================================================================
async function showWhatsappModal(title, waMessage) {
  const res = await Swal.fire({
    icon: 'success',
    title,
    html: `
      <div style="font-size:11.5px;text-align:left;background:#f8fafc;padding:10px;border-radius:8px;border:1px solid #cbd5e1;margin-top:6px;white-space:pre-wrap;color:#1e293b;max-height:170px;overflow-y:auto;font-family:monospace;line-height:1.4;">${escapeHtml(waMessage)}</div>
      <button type="button" id="btnCopyWaMsg" style="width:100%;background:#0284c7;color:#fff;border:none;padding:10px;border-radius:6px;font-size:12px;font-weight:bold;cursor:pointer;margin-top:10px;">📋 Salin Pesan untuk WhatsApp</button>
      <div id="copyWaFeedback" style="display:none;font-size:11px;color:#16a34a;font-weight:bold;margin-top:6px;">✅ Berhasil disalin! Tekan Ctrl+V di WhatsApp Web.</div>`,
    showCancelButton: true,
    confirmButtonColor: '#25d366',
    confirmButtonText: '📲 Buka WhatsApp Langsung',
    cancelButtonText: 'Selesai / Tutup',
    didOpen: () => {
      const btn = document.getElementById('btnCopyWaMsg');
      btn.addEventListener('click', async () => {
        await copyTextToClipboard(waMessage);
        btn.style.background = '#16a34a';
        btn.textContent = '✅ Berhasil Disalin!';
        document.getElementById('copyWaFeedback').style.display = 'block';
      });
    }
  });
  if (res.isConfirmed) {
    window.open('https://api.whatsapp.com/send?text=' + encodeURIComponent(waMessage), '_blank');
  }
}

// ============================================================================
// DISPATCH MODAL LOGIC
// ============================================================================
function setErr(inId, errId, isErr) {
  const el = document.getElementById(inId);
  const err = document.getElementById(errId);
  if (el) el.classList.toggle('input-error', isErr);
  if (err) err.style.display = isErr ? 'block' : 'none';
}

function toggleArmadaFields(val) {
  const isInternal = val === 'Internal';
  const isPihak3 = val === 'Pihak ke-3';
  const isAmbil = val === 'Ambil Sendiri';

  document.getElementById('boxArmadaInternal').style.display = isInternal ? 'block' : 'none';
  document.getElementById('boxSopirInternal').style.display = isInternal ? 'block' : 'none';
  document.getElementById('boxEkspedisiVendor').style.display = isPihak3 ? 'block' : 'none';
  document.getElementById('boxSopirManual').style.display = (isPihak3 || isAmbil) ? 'block' : 'none';
  document.getElementById('boxKmBerangkat').style.display = isInternal ? 'block' : 'none';

  const plat = document.getElementById('dspPlatTruk');
  const wa = document.getElementById('dspSopirWa');
  plat.readOnly = isInternal;
  wa.readOnly = isInternal;
  plat.style.background = isInternal ? '#f1f5f9' : '#fff';
  wa.style.background = isInternal ? '#f1f5f9' : '#fff';
}

function openDispatchModal(item, kodeStep) {
  activeDispatchReqId = generateRequestId();
  document.getElementById('dspIdPipeline').value = item.idPipeline;
  document.getElementById('dspKodeStep').value = kodeStep;
  document.getElementById('dispModalTitle').textContent = `🚚 PELEPASAN: ${item.noPermintaan}`;
  document.getElementById('dspGlobalError').style.display = 'none';

  ['dspIdMobil', 'dspCariMobil', 'dspEkspedisi', 'dspSelectSopir', 'dspSopirNamaManual', 'dspPlatTruk', 'dspSopirWa', 'dspKmBerangkat']
    .forEach(id => { document.getElementById(id).value = ''; document.getElementById(id).classList.remove('input-error'); });
  ['errDspMobil', 'errDspEkspedisi', 'errDspSelectSopir', 'errDspSopirManual', 'errDspPlatTruk', 'errDspSopirWa', 'errDspKmBerangkat', 'errDspFoto']
    .forEach(id => { document.getElementById(id).style.display = 'none'; });

  dispatchPhotoPicker.clear();
  document.getElementById('dspJenisArmada').value = 'Internal';
  toggleArmadaFields('Internal');
  document.getElementById('modalDispatch').classList.add('open');
}

function closeDispatchModal() {
  document.getElementById('modalDispatch').classList.remove('open');
  document.getElementById('suggestBoxMobil').classList.add('d-none');
}

function renderSuggestMobil() {
  const input = document.getElementById('dspCariMobil');
  const host = document.getElementById('suggestBoxMobil');
  const q = input.value.trim().toLowerCase();
  if (!q) { host.classList.add('d-none'); return; }

  const hits = masterArmada.filter(m =>
    m.idMobil.toLowerCase().includes(q) || m.namaArmada.toLowerCase().includes(q) || m.noPlat.toLowerCase().includes(q)
  ).slice(0, 6);

  if (!hits.length) {
    host.innerHTML = '<div style="padding:10px;font-size:11.5px;color:#64748b;font-style:italic;">Mobil tidak ditemukan di Master_Armada</div>';
  } else {
    host.innerHTML = hits.map(m => `
      <button type="button" class="suggest-item" data-mobil-id="${escapeHtml(m.idMobil)}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-family:monospace;font-weight:800;color:#0284c7;font-size:11.5px;">${escapeHtml(m.idMobil)}</span>
          <span style="background:#e0f2fe;color:#0369a1;font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;">${escapeHtml(m.noPlat)}</span>
        </div>
        <div style="font-weight:700;font-size:12px;color:#1e293b;margin-top:2px;">${escapeHtml(m.namaArmada)}</div>
      </button>`).join('');
  }
  host.classList.remove('d-none');
}

async function submitDispatch() {
  const idPipeline = document.getElementById('dspIdPipeline').value;
  const kodeStep = document.getElementById('dspKodeStep').value;
  const jenisArmada = document.getElementById('dspJenisArmada').value;
  const platTruk = document.getElementById('dspPlatTruk').value.trim().toUpperCase();
  const noWa = document.getElementById('dspSopirWa').value.trim();
  const km = document.getElementById('dspKmBerangkat').value.trim();
  const photos = dispatchPhotoPicker.getPhotos();

  let idMobil = '';
  let namaArmada = '';
  let sopirNama = '';
  let hasErr = false;

  if (jenisArmada === 'Internal') {
    idMobil = document.getElementById('dspIdMobil').value.trim().toUpperCase();
    const rawMobil = document.getElementById('dspCariMobil').value.trim();
    if (!idMobil || !rawMobil) { setErr('dspCariMobil', 'errDspMobil', true); hasErr = true; }
    namaArmada = (rawMobil.includes(' - ') ? rawMobil.split(' - ').slice(1).join(' - ') : rawMobil).toUpperCase();
    sopirNama = document.getElementById('dspSelectSopir').value.trim().toUpperCase();
    if (!sopirNama) { setErr('dspSelectSopir', 'errDspSelectSopir', true); hasErr = true; }
    if (!km || parseFloat(km) <= 0) { setErr('dspKmBerangkat', 'errDspKmBerangkat', true); hasErr = true; }
  } else if (jenisArmada === 'Ambil Sendiri') {
    namaArmada = 'AMBIL SENDIRI';
    sopirNama = document.getElementById('dspSopirNamaManual').value.trim().toUpperCase();
    if (!sopirNama) { setErr('dspSopirNamaManual', 'errDspSopirManual', true); hasErr = true; }
  } else {
    namaArmada = document.getElementById('dspEkspedisi').value.trim().toUpperCase();
    sopirNama = document.getElementById('dspSopirNamaManual').value.trim().toUpperCase();
    if (!namaArmada) { setErr('dspEkspedisi', 'errDspEkspedisi', true); hasErr = true; }
    if (!sopirNama) { setErr('dspSopirNamaManual', 'errDspSopirManual', true); hasErr = true; }
  }

  if (!platTruk) { setErr('dspPlatTruk', 'errDspPlatTruk', true); hasErr = true; }
  if (!noWa || !noWa.startsWith('08') || noWa.length < 10) { setErr('dspSopirWa', 'errDspSopirWa', true); hasErr = true; }
  if (photos.length === 0) { dispatchPhotoPicker.markError(true); hasErr = true; }

  document.getElementById('dspGlobalError').style.display = hasErr ? 'block' : 'none';
  if (hasErr) return;

  const btn = document.getElementById('btnSubmitDispatch');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);

  try {
    const res = await callApi('order_execute_step', {
      requestId: activeDispatchReqId,
      idPipeline,
      kodeStep,
      jenisArmada,
      idMobil,
      namaArmada,
      sopirNama,
      nomorWaSopir: noWa,
      platTruk,
      kmBerangkat: jenisArmada === 'Internal' ? km : '',
      fotoBerangkatArray: photos
    }, { timeoutMs: 60000 });

    closeDispatchModal();
    dispatchPhotoPicker.clear();
    if (res.waMessage) {
      await showWhatsappModal('Truk Resmi Berangkat!', res.waMessage);
    } else {
      await Swal.fire({ icon: 'success', title: 'Truk Resmi Berangkat!', timer: 1400, showConfirmButton: false });
    }
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Dispatch', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

// ============================================================================
// POD MODAL (UNTUK EKSPEDISI PIHAK KE-3 / AMBIL SENDIRI)
// ============================================================================
async function lockGdgPodGps() {
  const el = document.getElementById('gdgPodGpsStatus');
  el.textContent = 'Mengunci titik GPS...';
  try {
    const pos = await acquireGps();
    document.getElementById('gdgPodLat').value = pos.lat;
    document.getElementById('gdgPodLong').value = pos.long;
    el.innerHTML = `GPS Terkunci (<code>${escapeHtml(pos.coord)}</code>)`;
    document.getElementById('errGdgPodGps').style.display = 'none';
  } catch (err) {
    el.innerHTML = `<span style="color:#ef4444;font-weight:bold;">⚠️ ${escapeHtml(err.message)}</span>`;
  }
}

function openGdgPodModal(item, kodeStep) {
  activePodReqId = generateRequestId();
  document.getElementById('gdgPodId').value = item.idPipeline;
  document.getElementById('gdgPodStep').value = kodeStep;
  document.getElementById('gdgPodLat').value = '';
  document.getElementById('gdgPodLong').value = '';
  document.getElementById('errGdgPodGps').style.display = 'none';
  podPhotoPicker.clear();
  document.getElementById('modalGudangPod').classList.add('open');
  lockGdgPodGps();
}

async function submitGdgPod() {
  const lat = document.getElementById('gdgPodLat').value.trim();
  const long = document.getElementById('gdgPodLong').value.trim();
  const photos = podPhotoPicker.getPhotos();

  let hasErr = false;
  if (!lat || !long) { document.getElementById('errGdgPodGps').style.display = 'block'; hasErr = true; }
  if (!photos.length) { podPhotoPicker.markError(true); hasErr = true; }
  if (hasErr) return;

  const btn = document.getElementById('btnSubmitGdgPod');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);
  try {
    await callApi('order_execute_step', {
      requestId: activePodReqId,
      idPipeline: document.getElementById('gdgPodId').value,
      kodeStep: document.getElementById('gdgPodStep').value,
      gpsLat: lat,
      gpsLong: long,
      fotoTibaArray: photos
    }, { timeoutMs: 60000 });
    document.getElementById('modalGudangPod').classList.remove('open');
    await Swal.fire({ icon: 'success', title: 'Pengiriman Tuntas!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

// ============================================================================
// AKSI GENERIK, REGEN POD, KOREKSI GPS & ROLLBACK
// ============================================================================
async function handleQcAction(item, kodeStep, label) {
  const res = await Swal.fire({
    title: label || '🔬 Uji Lab QC',
    html: `
      <div style="text-align:left;font-size:12px;">
        <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:6px;margin-bottom:10px;">
          <b>${escapeHtml(item.noPermintaan)}</b> • ${escapeHtml(item.customer)}<br>
          <span style="color:#475569;">${escapeHtml(item.produk)} (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)})</span>
        </div>
        <label class="form-label" for="swalGdgQcKeputusan">Keputusan QC:*</label>
        <select id="swalGdgQcKeputusan" class="form-select" style="font-weight:700;">
          <option value="OK" selected>✅ QC OK (Lolos Uji)</option>
          <option value="BELUM_OK">⚠️ QC Belum OK (Perlu Penyesuaian)</option>
        </select>
        <label class="form-label" for="swalGdgQcCatatan">Catatan QC (Opsional jika OK, Wajib jika Belum OK):</label>
        <textarea id="swalGdgQcCatatan" class="form-textarea" rows="2" placeholder="Contoh: Lolos uji spesifikasi laboratorium..."></textarea>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#059669',
    confirmButtonText: '✅ Konfirmasi QC OK',
    cancelButtonText: 'Batal',
    didOpen: () => {
      const sel = document.getElementById('swalGdgQcKeputusan');
      const btnConfirm = Swal.getConfirmButton();
      sel.addEventListener('change', () => {
        if (sel.value === 'BELUM_OK') {
          btnConfirm.textContent = '⚠️ Simpan QC Belum OK';
          btnConfirm.style.backgroundColor = '#d97706';
        } else {
          btnConfirm.textContent = '✅ Konfirmasi QC OK';
          btnConfirm.style.backgroundColor = '#059669';
        }
      });
    },
    preConfirm: () => {
      const keputusan = document.getElementById('swalGdgQcKeputusan').value;
      const catatan = document.getElementById('swalGdgQcCatatan').value.trim();
      if (keputusan === 'BELUM_OK' && !catatan) {
        Swal.showValidationMessage('Catatan penyesuaian wajib diisi jika QC Belum OK!');
        return false;
      }
      return { keputusan, catatan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses QC...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', {
      idPipeline: item.idPipeline,
      kodeStep,
      keputusan: res.value.keputusan,
      catatan: res.value.catatan
    }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Status QC Diperbarui!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Update', err.message, 'error');
  }
}

async function handleKmPulangAction(item, kodeStep, label) {
  const kmBerangkatNum = parseFloat(item.kmBerangkat) || 0;
  const res = await Swal.fire({
    title: label || '🏢 Catat KM Pulang Kantor',
    html: `
      <div style="text-align:left;font-size:12px;">
        <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:8px 10px;border-radius:6px;margin-bottom:10px;">
          <b>${escapeHtml(item.noPermintaan)}</b> • ${escapeHtml(item.customer)}<br>
          🚛 ${escapeHtml(item.namaArmada)} (${escapeHtml(item.noPolisiTruk)})<br>
          📏 <b>KM Berangkat:</b> <code>${escapeHtml(item.kmBerangkat)}</code>
        </div>
        <label class="form-label" for="swalGdgKmPulang">KM Spedometer Pulang (Tiba di Kantor):*</label>
        <input type="number" id="swalGdgKmPulang" class="form-input" inputmode="numeric" placeholder="Masukkan angka KM pulang...">
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#4f46e5',
    confirmButtonText: '💾 Simpan KM Pulang',
    cancelButtonText: 'Batal',
    didOpen: () => {
      document.getElementById('swalGdgKmPulang').focus();
    },
    preConfirm: () => {
      const raw = document.getElementById('swalGdgKmPulang').value.trim();
      const kmNum = parseFloat(raw);
      if (isNaN(kmNum) || kmNum <= 0) {
        Swal.showValidationMessage('Angka KM Spedometer Pulang wajib diisi (> 0)!');
        return false;
      }
      if (kmBerangkatNum > 0 && kmNum <= kmBerangkatNum) {
        Swal.showValidationMessage(`KM Pulang (${kmNum}) harus lebih besar dari KM Berangkat (${kmBerangkatNum})!`);
        return false;
      }
      return String(kmNum);
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Menyimpan KM Pulang...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', {
      idPipeline: item.idPipeline,
      kodeStep,
      kmPulang: res.value
    }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'KM Pulang Tersimpan!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Update', err.message, 'error');
  }
}

async function handleExecuteAction(item, kodeStep, tipeUi, label) {
  if (tipeUi === 'FORM_DISPATCH') return openDispatchModal(item, kodeStep);
  if (tipeUi === 'FORM_POD') return openGdgPodModal(item, kodeStep);
  if (tipeUi === 'FORM_QC') return handleQcAction(item, kodeStep, label);
  if (tipeUi === 'FORM_KM_PULANG') return handleKmPulangAction(item, kodeStep, label);

  let catatan = '';
  if (tipeUi === 'KLIK_CATATAN') {
    const pr = await Swal.fire({
      title: label,
      input: 'textarea',
      inputPlaceholder: 'Tuliskan catatan pelaksanaan...',
      showCancelButton: true,
      confirmButtonColor: '#0284c7',
      confirmButtonText: 'Ya, Simpan',
      preConfirm: (v) => { if (!v || !v.trim()) Swal.showValidationMessage('Catatan wajib diisi!'); return v.trim(); }
    });
    if (!pr.isConfirmed) return;
    catatan = pr.value;
  } else {
    const cf = await Swal.fire({
      title: `${label}?`,
      text: `Lanjutkan proses untuk ${item.noPermintaan}?`,
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#0284c7',
      confirmButtonText: 'Ya, Lanjutkan'
    });
    if (!cf.isConfirmed) return;
  }

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', { idPipeline: item.idPipeline, kodeStep, catatan }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Berhasil Di-update!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Update', err.message, 'error');
  }
}

async function handleRegenPod(item) {
  const cf = await Swal.fire({
    title: 'Buat Ulang Link e-POD?',
    text: `Link baru (aktif 48 jam) akan dibuatkan untuk ${item.noPermintaan}.`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#0284c7',
    confirmButtonText: 'Ya, Buat Link Baru'
  });
  if (!cf.isConfirmed) return;

  Swal.fire({ title: 'Menerbitkan Link...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const res = await callApi('order_regen_pod', { idPipeline: item.idPipeline });
    await showWhatsappModal('Link e-POD Baru Siap!', res.waMessage);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleKoreksiGps(item) {
  const res = await Swal.fire({
    title: '📍 Koreksi Titik GPS Manual',
    html: `
      <div style="text-align:left;font-size:12px;">
        <label class="form-label">Koordinat GPS (Lat, Long):*</label>
        <input id="swalGdgGpsCoord" class="form-input" value="${escapeHtml(item.koordinatGpsTiba !== '-' ? item.koordinatGpsTiba : '')}" placeholder="-6.5877249, 107.4452041" style="font-family:monospace;font-weight:bold;">
        <label class="form-label">Alasan Koreksi:*</label>
        <textarea id="swalGdgGpsReason" class="form-textarea" rows="2" placeholder="Alasan koreksi titik GPS..."></textarea>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#0f172a',
    confirmButtonText: '💾 Simpan GPS',
    preConfirm: () => {
      const koordinatGps = document.getElementById('swalGdgGpsCoord').value.trim();
      const alasan = document.getElementById('swalGdgGpsReason').value.trim();
      if (!koordinatGps || koordinatGps.split(',').length !== 2) { Swal.showValidationMessage('Format GPS harus: Latitude, Longitude'); return false; }
      if (!alasan) { Swal.showValidationMessage('Alasan koreksi wajib diisi!'); return false; }
      return { koordinatGps, alasan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Menyimpan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const resp = await callApi('order_correct_gps', { idPipeline: item.idPipeline, ...res.value });
    await Swal.fire({ icon: 'success', title: 'Berhasil!', text: resp.pesan, timer: 1600, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleRollback(item) {
  const act = findAction(item, 'ROLLBACK');
  if (!act || !act.targets || !act.targets.length) return;
  const opts = act.targets.map(t => `<option value="${t.index}">${escapeHtml(t.label)}</option>`).join('');

  const res = await Swal.fire({
    title: '⏪ Rollback / Batalkan Tahap',
    html: `
      <div style="text-align:left;font-size:12px;">
        <label class="form-label">Mundurkan ke Tahap:*</label>
        <select id="swalGdgRbT" class="form-select">${opts}</select>
        <label class="form-label">Alasan (Wajib Audit):*</label>
        <textarea id="swalGdgRbR" class="form-textarea" rows="3" placeholder="Misal: Salah input armada / retur barang..."></textarea>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#b45309',
    confirmButtonText: '⏪ Eksekusi Rollback',
    preConfirm: () => {
      const targetStepIndex = parseInt(document.getElementById('swalGdgRbT').value, 10);
      const alasan = document.getElementById('swalGdgRbR').value.trim();
      if (!alasan) { Swal.showValidationMessage('Alasan wajib diisi!'); return false; }
      return { targetStepIndex, alasan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const resp = await callApi('order_rollback', { idPipeline: item.idPipeline, ...res.value }, { includeRequestId: true });
    await Swal.fire({ icon: 'success', title: 'Berhasil!', text: resp.pesan, timer: 2000, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handlePending(idPipeline) {
  const res = await Swal.fire({ title: 'Pending Order?', input: 'textarea', showCancelButton: true, confirmButtonColor: '#eab308', confirmButtonText: '⏸️ Bekukan', preConfirm: v => (!v || !v.trim()) ? Swal.showValidationMessage('Wajib diisi!') : v.trim() });
  if (!res.isConfirmed) return;
  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_set_pending', { idPipeline, alasan: res.value });
    Swal.fire({ icon: 'success', title: 'Di-Pending!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) { if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error'); }
}

async function handleResume(idPipeline) {
  const res = await Swal.fire({ title: 'Lanjutkan Order?', icon: 'question', showCancelButton: true, confirmButtonColor: '#16a34a', confirmButtonText: '▶️ Lanjutkan' });
  if (!res.isConfirmed) return;
  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_resume_pending', { idPipeline });
    Swal.fire({ icon: 'success', title: 'Dilanjutkan!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) { if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error'); }
}

// ============================================================================
// EVENT BINDINGS
// ============================================================================
document.getElementById('btnRefreshGudang').addEventListener('click', () => loadTasks(true));
document.getElementById('btnCloseDispatchTop').addEventListener('click', closeDispatchModal);
document.getElementById('btnCloseDispatchBottom').addEventListener('click', closeDispatchModal);
document.getElementById('btnSubmitDispatch').addEventListener('click', submitDispatch);
document.getElementById('dspJenisArmada').addEventListener('change', (e) => toggleArmadaFields(e.target.value));

const inputMobil = document.getElementById('dspCariMobil');
const boxMobil = document.getElementById('suggestBoxMobil');
inputMobil.addEventListener('input', () => { setErr('dspCariMobil', 'errDspMobil', false); renderSuggestMobil(); });
inputMobil.addEventListener('focus', renderSuggestMobil);
boxMobil.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mobil-id]');
  if (!btn) return;
  const m = masterArmada.find(x => x.idMobil === btn.dataset.mobilId);
  if (!m) return;
  inputMobil.value = `${m.idMobil} - ${m.namaArmada}`;
  document.getElementById('dspIdMobil').value = m.idMobil;
  document.getElementById('dspPlatTruk').value = m.noPlat;
  document.getElementById('dspSopirWa').value = m.noWa;
  boxMobil.classList.add('d-none');
  setErr('dspCariMobil', 'errDspMobil', false);
  setErr('dspPlatTruk', 'errDspPlatTruk', false);
  setErr('dspSopirWa', 'errDspSopirWa', false);
});
document.addEventListener('click', (e) => { if (!boxMobil.contains(e.target) && e.target !== inputMobil) boxMobil.classList.add('d-none'); });

document.getElementById('dspSopirWa').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/[^0-9]/g, '').slice(0, 13);
  const v = e.target.value;
  setErr('dspSopirWa', 'errDspSopirWa', Boolean(v && (!v.startsWith('08') || v.length < 10)));
});

[
  ['dspEkspedisi', 'errDspEkspedisi'], ['dspSelectSopir', 'errDspSelectSopir'],
  ['dspSopirNamaManual', 'errDspSopirManual'], ['dspPlatTruk', 'errDspPlatTruk'], ['dspKmBerangkat', 'errDspKmBerangkat']
].forEach(([i, er]) => {
  document.getElementById(i).addEventListener('input', () => setErr(i, er, false));
  document.getElementById(i).addEventListener('change', () => setErr(i, er, false));
});

document.getElementById('btnCloseGdgPodTop').addEventListener('click', () => document.getElementById('modalGudangPod').classList.remove('open'));
document.getElementById('btnCloseGdgPodBottom').addEventListener('click', () => document.getElementById('modalGudangPod').classList.remove('open'));
document.getElementById('btnGdgRecheckGps').addEventListener('click', lockGdgPodGps);
document.getElementById('btnSubmitGdgPod').addEventListener('click', submitGdgPod);

document.getElementById('taskListGudang').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, id, step, ui, label } = btn.dataset;
  const item = taskList.find(x => x.idPipeline === id);
  if (!item) return;

  if (act === 'exec') handleExecuteAction(item, step, ui, label);
  else if (act === 'regen-pod') handleRegenPod(item);
  else if (act === 'gps') handleKoreksiGps(item);
  else if (act === 'rollback') handleRollback(item);
  else if (act === 'pending') handlePending(id);
  else if (act === 'resume') handleResume(id);
});

window.addEventListener('DOMContentLoaded', init);
