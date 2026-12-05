/**
 * maintenance/maintenance.js — Portal Maintenance & Field Service (Backend-Driven)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import { acquireGps } from '../shared/gps.js';
import { createPhotoPicker } from '../shared/photo.js';
import { escapeHtml, priorityBadgeHtml, typeBadgeHtml, setButtonLoading, generateRequestId } from '../shared/ui.js';

let currentUser = null;
let masterArmada = [];
let taskList = [];
let reqIdBrk = generateRequestId();
let reqIdSls = generateRequestId();
let reqIdKm = generateRequestId();

const brkPhotoPicker = createPhotoPicker({
  inputEl: document.getElementById('inputFotoMntBrk'),
  btnPilihEl: document.getElementById('btnPilihFotoMntBrk'),
  gridEl: document.getElementById('gridPreviewFotoMntBrk'),
  countEl: document.getElementById('labelFotoCountMntBrk'),
  areaEl: document.getElementById('mntPhotoAreaBerangkat'),
  errEl: document.getElementById('errMntFotoBerangkat'),
  maxPhotos: 8
});

const slsPhotoPicker = createPhotoPicker({
  inputEl: document.getElementById('inputFotoMntSls'),
  btnPilihEl: document.getElementById('btnPilihFotoMntSls'),
  gridEl: document.getElementById('gridPreviewFotoMntSls'),
  countEl: document.getElementById('labelFotoCountMntSls'),
  areaEl: document.getElementById('mntPhotoAreaSelesai'),
  errEl: document.getElementById('errMntFotoSelesai'),
  maxPhotos: 8
});

async function init() {
  try {
    currentUser = await requireDivisionAuth(['maintenance']);
    if (!currentUser) return;

    document.getElementById('myNamaMaintenance').textContent = currentUser.nama;
    document.getElementById('myLevelMaintenance').textContent = currentUser.level;
    document.getElementById('myNikMaintenance').textContent = currentUser.nik;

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
  masterArmada = (res.data && res.data.armada) ? res.data.armada : [];
}

async function loadTasks(isManual = false) {
  const btn = document.getElementById('btnRefreshMaintenance');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: true });
    taskList = res.data || [];
    document.getElementById('labelTotalTugasMaintenance').textContent = `${taskList.length} Pesanan`;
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
  const host = document.getElementById('taskListMaintenance');
  if (!taskList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada tugas lapangan aktif.</div>';
    return;
  }

  host.innerHTML = taskList.map(item => {
    const idAttr = escapeHtml(item.idPipeline);
    const actExec = findAction(item, 'EXECUTE_STEP');
    const actGps = findAction(item, 'KOREKSI_GPS');
    const actRollback = findAction(item, 'ROLLBACK');
    const actPending = findAction(item, 'PENDING');
    const actResume = findAction(item, 'RESUME');

    const pillsHtml = (item.pipelineSteps || []).map(st =>
      `<span class="step-pill ${st.done ? 'done' : (st.isCurrent ? 'current' : '')}">${escapeHtml(st.kodeStep)}</span>`
    ).join('');

    let mainHtml = '';
    if (item.isPending) {
      mainHtml = `<div class="pending-banner">⏸️ <b>TUGAS DI-PENDING:</b> <i>${escapeHtml(item.pendingReason)}</i></div>`;
    } else if (item.isDone) {
      mainHtml = '<div style="font-size:11.5px;color:#1e293b;background:#e0e7ff;border:1.5px solid #818cf8;padding:8px 10px;border-radius:6px;text-align:center;margin-top:8px;font-weight:800;">✅ Pekerjaan Tuntas (Armada di kantor)</div>';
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

    const secBtns = [];
    if (actGps) secBtns.push(`<button type="button" class="btn-mini" data-act="gps" data-id="${idAttr}" style="background:#e0f2fe;color:#0369a1;border:1px solid #7dd3fc;">📍 Koreksi GPS</button>`);
    if (actRollback) secBtns.push(`<button type="button" class="btn-mini" data-act="rollback" data-id="${idAttr}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;">⏪ Rollback</button>`);
    if (actPending) secBtns.push(`<button type="button" class="btn-mini" data-act="pending" data-id="${idAttr}" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;">⏸️ Pending</button>`);
    if (actResume) secBtns.push(`<button type="button" class="btn-mini" data-act="resume" data-id="${idAttr}" style="background:#dcfce7;color:#16a34a;border:1px solid #86efac;">▶️ Lanjutkan</button>`);

    return `
      <div class="card-task">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <div>
            <span style="font-weight:900;color:#0284c7;font-family:monospace;font-size:13px;">${escapeHtml(item.noPermintaan)}</span>
            <span style="font-size:10px;color:#64748b;font-family:monospace;margin-left:4px;">[${idAttr}]</span>
          </div>
          ${priorityBadgeHtml(item.prioritas)}
        </div>

        <div style="font-weight:900;font-size:14px;color:#1e293b;">${escapeHtml(item.customer)}</div>
        <div style="font-size:12px;color:#334155;background:#f8fafc;padding:6px 8px;border-radius:6px;border:1px solid #e2e8f0;margin:4px 0 6px;">
          📦 <b>${escapeHtml(item.produk)}</b> ${typeBadgeHtml(item.namaJenis, item.warnaBadge, item.iconJenis)}<br>
          📅 <b>Target:</b> <span style="color:#b45309;font-weight:bold;">${escapeHtml(item.deadline)}</span>
          ${item.catatanMarketing !== '-' ? `<br>📝 <i>${escapeHtml(item.catatanMarketing)}</i>` : ''}
        </div>

        <div class="step-pills">${pillsHtml}</div>
        <div style="font-size:11px;color:#475569;margin-bottom:4px;">Status Terkini: <b>${escapeHtml(item.statusGlobal)}</b></div>
        ${mainHtml}
        ${secBtns.length ? `<div class="secondary-actions">${secBtns.join('')}</div>` : ''}
      </div>`;
  }).join('');
}

// ============================================================================
// MODAL 1: BERANGKAT KE LOKASI
// ============================================================================
function setErr(inId, errId, isErr) {
  const el = document.getElementById(inId);
  const err = document.getElementById(errId);
  if (el) el.classList.toggle('input-error', isErr);
  if (err) err.style.display = isErr ? 'block' : 'none';
}

function openBerangkatModal(item, kodeStep) {
  reqIdBrk = generateRequestId();
  document.getElementById('mntBrkIdPipeline').value = item.idPipeline;
  document.getElementById('mntBrkKodeStep').value = kodeStep;
  document.getElementById('mntBrkIdMobil').value = '';
  document.getElementById('lblMntBerangkatTitle').textContent = `🚚 BERANGKAT: ${item.namaJenis.toUpperCase()}`;
  document.getElementById('lblMntBerangkatSpk').textContent = `SPK: ${item.noPermintaan} [${item.idPipeline}]`;

  ['mntCariMobil', 'mntPlatTruk', 'mntKmBerangkat'].forEach(id => {
    document.getElementById(id).value = '';
    document.getElementById(id).classList.remove('input-error');
  });
  ['errMntMobil', 'errMntPlat', 'errMntKmBerangkat'].forEach(id => { document.getElementById(id).style.display = 'none'; });

  brkPhotoPicker.clear();
  document.getElementById('modalMntBerangkat').classList.add('open');
}

function renderSuggestMobilMnt() {
  const input = document.getElementById('mntCariMobil');
  const host = document.getElementById('suggestBoxMobilMnt');
  const q = input.value.trim().toLowerCase();
  if (!q) { host.classList.add('d-none'); return; }

  const hits = masterArmada.filter(m =>
    m.idMobil.toLowerCase().includes(q) || m.namaArmada.toLowerCase().includes(q) || m.noPlat.toLowerCase().includes(q)
  ).slice(0, 6);

  if (!hits.length) {
    host.innerHTML = '<div style="padding:10px;font-size:11.5px;color:#64748b;font-style:italic;">Armada tidak ditemukan di Master_Armada</div>';
  } else {
    host.innerHTML = hits.map(m => `
      <button type="button" class="suggest-item" data-mobil-id="${escapeHtml(m.idMobil)}">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <span style="font-family:monospace;font-weight:800;color:#0284c7;">${escapeHtml(m.idMobil)}</span>
          <span style="background:#e0f2fe;color:#0369a1;font-size:10px;font-weight:700;padding:1px 6px;border-radius:4px;">${escapeHtml(m.noPlat)}</span>
        </div>
        <div style="font-weight:700;font-size:12px;color:#1e293b;margin-top:2px;">${escapeHtml(m.namaArmada)}</div>
      </button>`).join('');
  }
  host.classList.remove('d-none');
}

async function submitBerangkat() {
  const rawMobil = document.getElementById('mntCariMobil').value.trim();
  const idMobil = document.getElementById('mntBrkIdMobil').value.trim().toUpperCase();
  const platTruk = document.getElementById('mntPlatTruk').value.trim().toUpperCase();
  const km = document.getElementById('mntKmBerangkat').value.trim();
  const photos = brkPhotoPicker.getPhotos();

  let hasErr = false;
  if (!rawMobil) { setErr('mntCariMobil', 'errMntMobil', true); hasErr = true; }
  if (!platTruk) { setErr('mntPlatTruk', 'errMntPlat', true); hasErr = true; }
  if (!km || parseFloat(km) <= 0) { setErr('mntKmBerangkat', 'errMntKmBerangkat', true); hasErr = true; }
  if (!photos.length) { brkPhotoPicker.markError(true); hasErr = true; }
  if (hasErr) return;

  const namaArmada = (rawMobil.includes(' - ') ? rawMobil.split(' - ').slice(1).join(' - ') : rawMobil).toUpperCase();
  const btn = document.getElementById('btnSubmitMntBerangkat');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);

  try {
    await callApi('order_execute_step', {
      requestId: reqIdBrk,
      idPipeline: document.getElementById('mntBrkIdPipeline').value,
      kodeStep: document.getElementById('mntBrkKodeStep').value,
      idMobil,
      namaArmada,
      platTruk,
      kmBerangkat: km,
      fotoBerangkatArray: photos
    }, { timeoutMs: 60000 });

    document.getElementById('modalMntBerangkat').classList.remove('open');
    await Swal.fire({ icon: 'success', title: 'Perjalanan Dimulai!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

// ============================================================================
// MODAL 2: SELESAI PEKERJAAN LAPANGAN
// ============================================================================
async function lockGpsMnt() {
  const el = document.getElementById('mntGpsStatus');
  el.textContent = 'Mengunci titik GPS customer...';
  try {
    const pos = await acquireGps();
    document.getElementById('mntSlsLat').value = pos.lat;
    document.getElementById('mntSlsLong').value = pos.long;
    el.innerHTML = `GPS Terkunci (<code>${escapeHtml(pos.coord)}</code>)`;
    document.getElementById('errMntGps').style.display = 'none';
  } catch (err) {
    el.innerHTML = `<span style="color:#ef4444;font-weight:bold;">⚠️ ${escapeHtml(err.message)}</span>`;
  }
}

function openSelesaiModal(item, kodeStep) {
  reqIdSls = generateRequestId();
  document.getElementById('mntSlsIdPipeline').value = item.idPipeline;
  document.getElementById('mntSlsKodeStep').value = kodeStep;
  document.getElementById('mntSlsLat').value = '';
  document.getElementById('mntSlsLong').value = '';
  document.getElementById('mntCatatanSelesai').value = '';
  document.getElementById('lblMntSelesaiTitle').textContent = `🏁 SELESAI: ${item.namaJenis.toUpperCase()}`;
  document.getElementById('lblMntSelesaiSpk').textContent = `SPK: ${item.noPermintaan} [${item.idPipeline}]`;
  setErr('mntCatatanSelesai', 'errMntCatatan', false);
  document.getElementById('errMntGps').style.display = 'none';
  slsPhotoPicker.clear();
  document.getElementById('modalMntSelesai').classList.add('open');
  lockGpsMnt();
}

async function submitSelesai() {
  const lat = document.getElementById('mntSlsLat').value.trim();
  const long = document.getElementById('mntSlsLong').value.trim();
  const catatan = document.getElementById('mntCatatanSelesai').value.trim();
  const photos = slsPhotoPicker.getPhotos();

  let hasErr = false;
  if (!lat || !long) { document.getElementById('errMntGps').style.display = 'block'; hasErr = true; }
  if (!photos.length) { slsPhotoPicker.markError(true); hasErr = true; }
  if (!catatan) { setErr('mntCatatanSelesai', 'errMntCatatan', true); hasErr = true; }
  if (hasErr) return;

  const btn = document.getElementById('btnSubmitMntSelesai');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);

  try {
    await callApi('order_execute_step', {
      requestId: reqIdSls,
      idPipeline: document.getElementById('mntSlsIdPipeline').value,
      kodeStep: document.getElementById('mntSlsKodeStep').value,
      gpsLat: lat,
      gpsLong: long,
      fotoTibaArray: photos,
      catatan
    }, { timeoutMs: 60000 });

    document.getElementById('modalMntSelesai').classList.remove('open');
    await Swal.fire({ icon: 'success', title: 'Pekerjaan Lapangan Selesai!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

// ============================================================================
// MODAL 3: CATAT KM PULANG
// ============================================================================
function openKmPulangModal(item, kodeStep) {
  reqIdKm = generateRequestId();
  const kmAwal = parseFloat(item.kmBerangkat) || 0;
  document.getElementById('mntPlgIdPipeline').value = item.idPipeline;
  document.getElementById('mntPlgKodeStep').value = kodeStep;
  document.getElementById('mntPlgKmAwal').value = String(kmAwal);
  document.getElementById('mntPlgNoSpk').textContent = item.noPermintaan;
  document.getElementById('mntPlgKmAwalTeks').textContent = kmAwal || '-';
  document.getElementById('mntKmPulangInput').value = '';
  setErr('mntKmPulangInput', 'errMntKmPulang', false);
  document.getElementById('modalMntKmPulang').classList.add('open');
}

async function submitKmPulang() {
  const kmAwal = parseFloat(document.getElementById('mntPlgKmAwal').value) || 0;
  const kmVal = document.getElementById('mntKmPulangInput').value.trim();
  const kmNum = parseFloat(kmVal);

  if (!kmVal || isNaN(kmNum) || kmNum <= 0 || (kmAwal > 0 && kmNum <= kmAwal)) {
    document.getElementById('errMntKmPulang').textContent = kmAwal > 0
      ? `⚠️ KM Pulang harus lebih besar dari KM Berangkat (${kmAwal})!`
      : '⚠️ Angka KM Pulang wajib valid!';
    setErr('mntKmPulangInput', 'errMntKmPulang', true);
    return;
  }

  const btn = document.getElementById('btnSubmitMntKmPulang');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);
  try {
    await callApi('order_execute_step', {
      requestId: reqIdKm,
      idPipeline: document.getElementById('mntPlgIdPipeline').value,
      kodeStep: document.getElementById('mntPlgKodeStep').value,
      kmPulang: String(kmNum)
    });
    document.getElementById('modalMntKmPulang').classList.remove('open');
    await Swal.fire({ icon: 'success', title: 'Armada Resmi Kembali di Kantor!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

// ============================================================================
// DISPATCHER AKSI STEP & SEKUNDER
// ============================================================================
async function handleExecAction(item, kodeStep, tipeUi, label) {
  if (tipeUi === 'FORM_FIELD_BERANGKAT') return openBerangkatModal(item, kodeStep);
  if (tipeUi === 'FORM_FIELD_SELESAI') return openSelesaiModal(item, kodeStep);
  if (tipeUi === 'FORM_KM_PULANG') return openKmPulangModal(item, kodeStep);

  let catatan = '';
  if (tipeUi === 'KLIK_CATATAN') {
    const pr = await Swal.fire({ title: label, input: 'textarea', showCancelButton: true, preConfirm: v => (!v || !v.trim()) ? Swal.showValidationMessage('Catatan wajib diisi!') : v.trim() });
    if (!pr.isConfirmed) return;
    catatan = pr.value;
  } else {
    const cf = await Swal.fire({ title: `${label}?`, text: `Konfirmasi untuk ${item.customer}?`, icon: 'question', showCancelButton: true, confirmButtonColor: '#0284c7', confirmButtonText: 'Ya, Konfirmasi' });
    if (!cf.isConfirmed) return;
  }

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', { idPipeline: item.idPipeline, kodeStep, catatan }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Berhasil Di-update!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleKoreksiGps(item) {
  const res = await Swal.fire({
    title: '📍 Koreksi Titik GPS Manual',
    html: `<div style="text-align:left;font-size:12px;"><label class="form-label">Koordinat (Lat, Long):*</label><input id="swalMntGpsC" class="form-input" value="${escapeHtml(item.koordinatGpsTiba !== '-' ? item.koordinatGpsTiba : '')}"><label class="form-label">Alasan:*</label><textarea id="swalMntGpsR" class="form-textarea" rows="2"></textarea></div>`,
    showCancelButton: true,
    confirmButtonText: '💾 Simpan GPS',
    preConfirm: () => {
      const koordinatGps = document.getElementById('swalMntGpsC').value.trim();
      const alasan = document.getElementById('swalMntGpsR').value.trim();
      if (!koordinatGps || koordinatGps.split(',').length !== 2) { Swal.showValidationMessage('Format GPS: Lat, Long'); return false; }
      if (!alasan) { Swal.showValidationMessage('Alasan wajib diisi!'); return false; }
      return { koordinatGps, alasan };
    }
  });
  if (!res.isConfirmed) return;
  Swal.fire({ title: 'Menyimpan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_correct_gps', { idPipeline: item.idPipeline, ...res.value });
    Swal.fire({ icon: 'success', title: 'GPS Diperbarui!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) { if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error'); }
}

async function handleRollback(item) {
  const act = findAction(item, 'ROLLBACK');
  if (!act || !act.targets || !act.targets.length) return;
  const opts = act.targets.map(t => `<option value="${t.index}">${escapeHtml(t.label)}</option>`).join('');
  const res = await Swal.fire({
    title: '⏪ Rollback / Retur Tahap',
    html: `<div style="text-align:left;font-size:12px;"><label class="form-label">Mundurkan ke:*</label><select id="swalMntRbT" class="form-select">${opts}</select><label class="form-label">Alasan:*</label><textarea id="swalMntRbR" class="form-textarea" rows="3"></textarea></div>`,
    showCancelButton: true,
    confirmButtonColor: '#b45309',
    confirmButtonText: '⏪ Rollback',
    preConfirm: () => {
      const targetStepIndex = parseInt(document.getElementById('swalMntRbT').value, 10);
      const alasan = document.getElementById('swalMntRbR').value.trim();
      if (!alasan) { Swal.showValidationMessage('Alasan wajib diisi!'); return false; }
      return { targetStepIndex, alasan };
    }
  });
  if (!res.isConfirmed) return;
  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_rollback', { idPipeline: item.idPipeline, ...res.value }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Rollback Berhasil!', timer: 1600, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) { if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error'); }
}

async function handlePending(idPipeline) {
  const res = await Swal.fire({ title: 'Pending Tugas?', input: 'textarea', showCancelButton: true, confirmButtonColor: '#eab308', confirmButtonText: '⏸️ Bekukan', preConfirm: v => (!v || !v.trim()) ? Swal.showValidationMessage('Wajib diisi!') : v.trim() });
  if (!res.isConfirmed) return;
  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_set_pending', { idPipeline, alasan: res.value });
    Swal.fire({ icon: 'success', title: 'Di-Pending!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) { if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error'); }
}

async function handleResume(idPipeline) {
  const res = await Swal.fire({ title: 'Lanjutkan Tugas?', icon: 'question', showCancelButton: true, confirmButtonColor: '#16a34a', confirmButtonText: '▶️ Lanjutkan' });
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
document.getElementById('btnRefreshMaintenance').addEventListener('click', () => loadTasks(true));

document.getElementById('btnCloseMntBrkTop').addEventListener('click', () => document.getElementById('modalMntBerangkat').classList.remove('open'));
document.getElementById('btnCloseMntBrkBottom').addEventListener('click', () => document.getElementById('modalMntBerangkat').classList.remove('open'));
document.getElementById('btnSubmitMntBerangkat').addEventListener('click', submitBerangkat);

const inMobilMnt = document.getElementById('mntCariMobil');
const boxMobilMnt = document.getElementById('suggestBoxMobilMnt');
inMobilMnt.addEventListener('input', () => { setErr('mntCariMobil', 'errMntMobil', false); renderSuggestMobilMnt(); });
inMobilMnt.addEventListener('focus', renderSuggestMobilMnt);
boxMobilMnt.addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-mobil-id]');
  if (!btn) return;
  const m = masterArmada.find(x => x.idMobil === btn.dataset.mobilId);
  if (!m) return;
  inMobilMnt.value = `${m.idMobil} - ${m.namaArmada}`;
  document.getElementById('mntBrkIdMobil').value = m.idMobil;
  document.getElementById('mntPlatTruk').value = m.noPlat;
  boxMobilMnt.classList.add('d-none');
  setErr('mntCariMobil', 'errMntMobil', false);
  setErr('mntPlatTruk', 'errMntPlat', false);
});
document.addEventListener('click', (e) => { if (!boxMobilMnt.contains(e.target) && e.target !== inMobilMnt) boxMobilMnt.classList.add('d-none'); });

document.getElementById('btnCloseMntSlsTop').addEventListener('click', () => document.getElementById('modalMntSelesai').classList.remove('open'));
document.getElementById('btnCloseMntSlsBottom').addEventListener('click', () => document.getElementById('modalMntSelesai').classList.remove('open'));
document.getElementById('btnRecheckGpsMnt').addEventListener('click', lockGpsMnt);
document.getElementById('btnSubmitMntSelesai').addEventListener('click', submitSelesai);

document.getElementById('btnCloseMntKmTop').addEventListener('click', () => document.getElementById('modalMntKmPulang').classList.remove('open'));
document.getElementById('btnCloseMntKmBottom').addEventListener('click', () => document.getElementById('modalMntKmPulang').classList.remove('open'));
document.getElementById('btnSubmitMntKmPulang').addEventListener('click', submitKmPulang);

[
  ['mntPlatTruk', 'errMntPlat'], ['mntKmBerangkat', 'errMntKmBerangkat'],
  ['mntCatatanSelesai', 'errMntCatatan'], ['mntKmPulangInput', 'errMntKmPulang']
].forEach(([i, er]) => {
  document.getElementById(i).addEventListener('input', () => setErr(i, er, false));
});

document.getElementById('taskListMaintenance').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, id, step, ui, label } = btn.dataset;
  const item = taskList.find(x => x.idPipeline === id);
  if (!item) return;

  if (act === 'exec') handleExecAction(item, step, ui, label);
  else if (act === 'gps') handleKoreksiGps(item);
  else if (act === 'rollback') handleRollback(item);
  else if (act === 'pending') handlePending(id);
  else if (act === 'resume') handleResume(id);
});

window.addEventListener('DOMContentLoaded', init);