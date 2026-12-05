/**
 * sopir/sopir.js — Portal Sopir Internal (Backend-Driven POD & KM Pulang)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import { acquireGps } from '../shared/gps.js';
import { createPhotoPicker } from '../shared/photo.js';
import { escapeHtml, setButtonLoading, generateRequestId } from '../shared/ui.js';

let currentUser = null;
let taskList = [];
let activePodReqId = generateRequestId();

const photoPicker = createPhotoPicker({
  inputEl: document.getElementById('rcvInputFoto'),
  btnPilihEl: document.getElementById('btnPilihFotoTiba'),
  gridEl: document.getElementById('gridPreviewFotoTiba'),
  countEl: document.getElementById('labelFotoCountTiba'),
  areaEl: document.getElementById('rcvPhotoArea'),
  errEl: document.getElementById('errRcvFoto'),
  maxPhotos: 8
});

async function init() {
  try {
    currentUser = await requireDivisionAuth(['sopir']);
    if (!currentUser) return;

    document.getElementById('myNamaSopir').textContent = currentUser.nama;
    document.getElementById('myNikSopir').textContent = currentUser.nik;
    await loadTasks(false);
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      clearDeviceSession();
      window.location.replace('../');
    } else if (err.code !== 'APP_OFF') {
      Swal.fire('Gagal Memuat', err.message, 'error');
    }
  }
}

async function loadTasks(isManual = false) {
  const btn = document.getElementById('btnRefreshSopir');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: true });
    taskList = res.data || [];
    document.getElementById('labelTotalTugasSopir').textContent = `${taskList.length} Pesanan`;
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
  const host = document.getElementById('taskListSopir');
  if (!taskList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada muatan aktif untuk mobil ini.</div>';
    return;
  }

  host.innerHTML = taskList.map(item => {
    const idAttr = escapeHtml(item.idPipeline);
    const actExec = findAction(item, 'EXECUTE_STEP');

    let actionHtml = '';
    if (item.isPending) {
      actionHtml = `<div class="pending-banner">⏸️ <b>PESANAN DI-PENDING:</b> <i>${escapeHtml(item.pendingReason)}</i></div>`;
    } else if (item.isDone) {
      actionHtml = '<div style="font-size:11.5px;color:#1e293b;background:#e0e7ff;border:1.5px solid #818cf8;padding:8px 10px;border-radius:6px;text-align:center;margin-top:8px;font-weight:800;">✅ Pengiriman Tuntas (Armada di kantor)</div>';
    } else if (actExec) {
      const bg = /^#[0-9a-fA-F]{3,8}$/.test(actExec.warna || '') ? actExec.warna : '#16a34a';
      const statusPill = item.waktuTiba !== '-'
        ? '<div style="font-size:11px;color:#16a34a;background:#dcfce7;border:1px solid #86efac;padding:6px 10px;border-radius:6px;text-align:center;margin-top:6px;font-weight:700;">✅ Barang Tiba di Customer • Pulang ke Kantor</div>'
        : `<div style="font-size:11px;color:#0284c7;background:#f0f9ff;border:1px solid #bae6fd;padding:6px 10px;border-radius:6px;text-align:center;margin-top:6px;font-weight:700;">🚚 ${escapeHtml(item.namaArmada)} (${escapeHtml(item.noPolisiTruk)})</div>`;

      actionHtml = `${statusPill}
        <button type="button" class="btn-action" style="background:${bg};"
          data-act="exec" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}"
          data-ui="${escapeHtml(actExec.tipeUi)}" data-label="${escapeHtml(actExec.label)}">
          ${escapeHtml(actExec.label)}
        </button>`;
    } else if (item.waitingHint) {
      actionHtml = `<div class="waiting-hint">⏳ ${escapeHtml(item.waitingHint)}</div>`;
    }

    return `
      <div class="card-task">
        <div style="font-weight:900;font-size:14.5px;color:#1e293b;">${escapeHtml(item.customer)}</div>
        <div style="font-size:11.5px;color:#64748b;margin:2px 0;">
          📋 <b>SPK:</b> ${escapeHtml(item.noPermintaan)} [${idAttr}] | 📄 <b>PO:</b> ${escapeHtml(item.noPo)}
        </div>
        <div style="font-size:12px;color:#334155;background:#f8fafc;padding:6px 8px;border-radius:6px;border:1px solid #e2e8f0;margin:4px 0 6px;">
          📦 <b>${escapeHtml(item.produk)}</b> (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)})<br>
          👤 <b>Sopir:</b> ${escapeHtml(item.picKirim)} | ⏱️ <b>KM Berangkat:</b> ${escapeHtml(item.kmBerangkat)}
        </div>
        ${actionHtml}
      </div>`;
  }).join('');
}

async function lockGpsSopir() {
  const el = document.getElementById('rcvGpsStatus');
  el.textContent = 'Mengunci titik GPS kedatangan...';
  try {
    const pos = await acquireGps();
    document.getElementById('rcvLatValue').value = pos.lat;
    document.getElementById('rcvLongValue').value = pos.long;
    el.innerHTML = `GPS Terkunci (<code>${escapeHtml(pos.coord)}</code>)`;
    document.getElementById('errRcvGps').style.display = 'none';
  } catch (err) {
    el.innerHTML = `<span style="color:#ef4444;font-weight:bold;">⚠️ ${escapeHtml(err.message)}</span>`;
  }
}

function openPodModal(item, kodeStep) {
  activePodReqId = generateRequestId();
  document.getElementById('rcvIdPipeline').value = item.idPipeline;
  document.getElementById('rcvKodeStep').value = kodeStep;
  document.getElementById('rcvLatValue').value = '';
  document.getElementById('rcvLongValue').value = '';
  document.getElementById('errRcvGps').style.display = 'none';
  photoPicker.clear();
  document.getElementById('modalReceive').classList.add('open');
  lockGpsSopir();
}

async function submitPodInternal() {
  const lat = document.getElementById('rcvLatValue').value.trim();
  const long = document.getElementById('rcvLongValue').value.trim();
  const photos = photoPicker.getPhotos();

  let hasErr = false;
  if (!lat || !long) { document.getElementById('errRcvGps').style.display = 'block'; hasErr = true; }
  if (!photos.length) { photoPicker.markError(true); hasErr = true; }
  if (hasErr) return;

  const btn = document.getElementById('btnSubmitReceive');
  const orig = btn.innerHTML;
  setButtonLoading(btn, true, orig);

  try {
    await callApi('order_execute_step', {
      requestId: activePodReqId,
      idPipeline: document.getElementById('rcvIdPipeline').value,
      kodeStep: document.getElementById('rcvKodeStep').value,
      gpsLat: lat,
      gpsLong: long,
      fotoTibaArray: photos
    }, { timeoutMs: 60000 });

    document.getElementById('modalReceive').classList.remove('open');
    await Swal.fire({ icon: 'success', title: 'Pengiriman Tuntas Diterima!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Menyimpan', err.message, 'error');
  } finally {
    setButtonLoading(btn, false, orig);
  }
}

async function openKmPulangPrompt(item, kodeStep) {
  const kmAwal = parseFloat(item.kmBerangkat) || 0;
  const res = await Swal.fire({
    title: 'Catat KM Pulang Kantor',
    html: `
      <div style="font-size:12px;text-align:left;margin-bottom:8px;background:#f8fafc;padding:10px;border-radius:6px;border:1px solid #e2e8f0;">
        🏢 <b>Truk telah kembali di kantor PT. KNB</b><br>
        📋 <b>No. SPK:</b> ${escapeHtml(item.noPermintaan)}<br>
        🛫 <b>KM Berangkat:</b> <code style="color:#0284c7;font-weight:bold;">${kmAwal || '-'}</code>
      </div>`,
    input: 'number',
    inputPlaceholder: 'Ketik angka KM spedometer saat ini...',
    showCancelButton: true,
    confirmButtonColor: '#0284c7',
    confirmButtonText: '💾 Simpan KM Pulang',
    cancelButtonText: 'Batal',
    preConfirm: (val) => {
      const n = parseFloat(val);
      if (!val || isNaN(n) || n <= 0) { Swal.showValidationMessage('Angka KM spedometer wajib diisi!'); return false; }
      if (kmAwal > 0 && n <= kmAwal) { Swal.showValidationMessage(`KM Pulang (${n}) harus lebih besar dari KM Berangkat (${kmAwal})!`); return false; }
      return String(n);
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
    Swal.fire({ icon: 'success', title: 'Truk Resmi Kembali di Kantor!', timer: 1400, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleAction(item, kodeStep, tipeUi, label) {
  if (tipeUi === 'FORM_POD') return openPodModal(item, kodeStep);
  if (tipeUi === 'FORM_KM_PULANG') return openKmPulangPrompt(item, kodeStep);

  let catatan = '';
  if (tipeUi === 'KLIK_CATATAN') {
    const pr = await Swal.fire({ title: label, input: 'textarea', showCancelButton: true, preConfirm: v => (!v || !v.trim()) ? Swal.showValidationMessage('Wajib diisi!') : v.trim() });
    if (!pr.isConfirmed) return;
    catatan = pr.value;
  } else {
    const cf = await Swal.fire({ title: `${label}?`, icon: 'question', showCancelButton: true, confirmButtonText: 'Ya, Lanjutkan' });
    if (!cf.isConfirmed) return;
  }

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', { idPipeline: item.idPipeline, kodeStep, catatan }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Berhasil!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

document.getElementById('btnRefreshSopir').addEventListener('click', () => loadTasks(true));
document.getElementById('btnCloseRcvTop').addEventListener('click', () => document.getElementById('modalReceive').classList.remove('open'));
document.getElementById('btnCloseRcvBottom').addEventListener('click', () => document.getElementById('modalReceive').classList.remove('open'));
document.getElementById('btnRecheckGpsSopir').addEventListener('click', lockGpsSopir);
document.getElementById('btnSubmitReceive').addEventListener('click', submitPodInternal);

document.getElementById('taskListSopir').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act="exec"]');
  if (!btn) return;
  const item = taskList.find(x => x.idPipeline === btn.dataset.id);
  if (!item) return;
  handleAction(item, btn.dataset.step, btn.dataset.ui, btn.dataset.label);
});

window.addEventListener('DOMContentLoaded', init);