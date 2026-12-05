/**
 * qc/qc.js — Portal Laboratorium QC (Backend-Driven FORM_QC & Step Dinamis)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import { escapeHtml, priorityBadgeHtml, typeBadgeHtml, setButtonLoading } from '../shared/ui.js';

let currentUser = null;
let taskList = [];

async function init() {
  try {
    currentUser = await requireDivisionAuth(['qc']);
    if (!currentUser) return;

    document.getElementById('myNamaQC').textContent = currentUser.nama;
    document.getElementById('myJabatanQC').textContent = currentUser.jabatan || 'Analis Laboratorium';
    document.getElementById('myLevelQC').textContent = currentUser.level;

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
  const btn = document.getElementById('btnRefreshQC');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: true });
    taskList = res.data || [];
    document.getElementById('labelTotalTugasQC').textContent = `${taskList.length} Pesanan`;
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
  const host = document.getElementById('taskListQC');
  if (!taskList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada pesanan uji lab aktif.</div>';
    return;
  }

  host.innerHTML = taskList.map(item => {
    const idAttr = escapeHtml(item.idPipeline);
    const actExec = findAction(item, 'EXECUTE_STEP');
    const actPending = findAction(item, 'PENDING');
    const actResume = findAction(item, 'RESUME');
    const actRollback = findAction(item, 'ROLLBACK');

    const pillsHtml = (item.pipelineSteps || []).map(st =>
      `<span class="step-pill ${st.done ? 'done' : (st.isCurrent ? 'current' : '')}">${escapeHtml(st.kodeStep)}</span>`
    ).join('');

    const prevQcNote = (item.statusQc && item.statusQc.includes('Belum OK') && item.catatanQc !== '-')
      ? `<div style="font-size:11px;color:#dc2626;font-weight:bold;margin:6px 0;background:#fef2f2;padding:7px;border-radius:6px;border:1px solid #fca5a5;">
          ⚠️ Catatan Penyesuaian Terakhir (Revisi ${item.revisiCount}x): <i>${escapeHtml(item.catatanQc)}</i>
         </div>`
      : '';

    let mainActionHtml = '';
    if (item.isPending) {
      mainActionHtml = `<div class="pending-banner">⏸️ <b>PESANAN DI-PENDING${item.pendingLevel >= 3 ? ' [DIREKSI L3]' : ''}:</b><br><i>${escapeHtml(item.pendingReason)}</i></div>`;
    } else if (item.isDone) {
      mainActionHtml = '<div style="font-size:11.5px;color:#16a34a;font-weight:700;margin-top:6px;text-align:center;background:#dcfce7;padding:8px;border-radius:6px;">✅ Pesanan Selesai / Tuntas</div>';
    } else if (actExec && actExec.tipeUi === 'FORM_QC') {
      mainActionHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px;">
          <button type="button" class="btn-action" style="background:#16a34a;margin-top:0;"
            data-act="qc-ok" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}">🟢 QC OK</button>
          <button type="button" class="btn-action" style="background:#dc2626;margin-top:0;"
            data-act="qc-fail" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}">🔴 QC Belum OK</button>
        </div>`;
    } else if (actExec) {
      const bg = /^#[0-9a-fA-F]{3,8}$/.test(actExec.warna || '') ? actExec.warna : '#059669';
      mainActionHtml = `
        <button type="button" class="btn-action" style="background:${bg};"
          data-act="exec" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}"
          data-ui="${escapeHtml(actExec.tipeUi)}" data-label="${escapeHtml(actExec.label)}">
          ${escapeHtml(actExec.label)}
        </button>`;
    } else if (item.statusQc && item.statusQc.includes('OK')) {
      mainActionHtml = '<div style="font-size:11.5px;color:#16a34a;font-weight:700;margin-top:6px;background:#dcfce7;padding:8px;border-radius:6px;text-align:center;">✅ QC OK (Lolos Uji Lab)</div>';
    } else if (item.waitingHint) {
      mainActionHtml = `<div class="waiting-hint">⏳ ${escapeHtml(item.waitingHint)}</div>`;
    }

    const secBtns = [];
    if (actRollback) secBtns.push(`<button type="button" class="btn-mini" data-act="rollback" data-id="${idAttr}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;">⏪ Rollback</button>`);
    if (actPending) secBtns.push(`<button type="button" class="btn-mini" data-act="pending" data-id="${idAttr}" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;">⏸️ Pending Order</button>`);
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
        </div>

        <div class="step-pills">${pillsHtml}</div>
        <div style="font-size:11px;color:#475569;margin-bottom:4px;">Status Terkini: <b>${escapeHtml(item.statusGlobal)}</b></div>
        ${prevQcNote}
        ${mainActionHtml}
        ${secBtns.length ? `<div class="secondary-actions">${secBtns.join('')}</div>` : ''}
      </div>`;
  }).join('');
}

async function handleQcOk(idPipeline, kodeStep) {
  const res = await Swal.fire({
    title: 'Putuskan QC OK (Lolos)?',
    text: 'Hasil analisis laboratorium menyatakan produk kimia memenuhi spesifikasi?',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#16a34a',
    confirmButtonText: 'Ya, Lolos Uji',
    cancelButtonText: 'Batal'
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Menyimpan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', {
      idPipeline,
      kodeStep,
      keputusan: 'OK',
      catatan: 'Lolos uji spesifikasi laboratorium'
    }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'QC OK Berhasil!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleQcFail(idPipeline, kodeStep) {
  const res = await Swal.fire({
    title: '🔴 QC Belum OK (Catatan)',
    text: 'Tuliskan parameter yang perlu disesuaikan (sistem otomatis mengembalikan ke Mixing bila ada, atau tetap di QC untuk uji ulang):',
    input: 'textarea',
    inputPlaceholder: 'Contoh: pH terlalu rendah / viskositas kurang...',
    showCancelButton: true,
    confirmButtonColor: '#dc2626',
    confirmButtonText: 'Kirim Instruksi Penyesuaian',
    cancelButtonText: 'Batal',
    preConfirm: (v) => { if (!v || !v.trim()) Swal.showValidationMessage('Catatan hasil lab wajib diisi!'); return v.trim(); }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Menyimpan catatan...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', {
      idPipeline,
      kodeStep,
      keputusan: 'BELUM_OK',
      catatan: res.value
    }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Tercatat!', text: 'Instruksi penyesuaian telah diteruskan.', timer: 1800, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleGenericStep(idPipeline, kodeStep, tipeUi, label) {
  let catatan = '';
  if (tipeUi === 'KLIK_CATATAN') {
    const pr = await Swal.fire({
      title: label,
      input: 'textarea',
      inputPlaceholder: 'Tuliskan catatan...',
      showCancelButton: true,
      preConfirm: (v) => { if (!v || !v.trim()) Swal.showValidationMessage('Catatan wajib diisi!'); return v.trim(); }
    });
    if (!pr.isConfirmed) return;
    catatan = pr.value;
  } else {
    const cf = await Swal.fire({ title: `${label}?`, icon: 'question', showCancelButton: true, confirmButtonText: 'Ya, Lanjutkan' });
    if (!cf.isConfirmed) return;
  }

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', { idPipeline, kodeStep, catatan }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Berhasil!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handlePending(idPipeline) {
  const res = await Swal.fire({
    title: 'Alasan Pending QC?',
    input: 'textarea',
    inputPlaceholder: 'Tuliskan alasan penahanan pesanan...',
    showCancelButton: true,
    confirmButtonColor: '#eab308',
    confirmButtonText: '⏸️ Bekukan',
    preConfirm: (v) => { if (!v || !v.trim()) Swal.showValidationMessage('Alasan wajib diisi!'); return v.trim(); }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_set_pending', { idPipeline, alasan: res.value });
    Swal.fire({ icon: 'success', title: 'Di-Pending!', timer: 1300, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleResume(idPipeline) {
  const res = await Swal.fire({ title: 'Lanjutkan Order?', icon: 'question', showCancelButton: true, confirmButtonColor: '#16a34a', confirmButtonText: '▶️ Lanjutkan' });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_resume_pending', { idPipeline });
    Swal.fire({ icon: 'success', title: 'Dilanjutkan!', timer: 1200, showConfirmButton: false });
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
    title: '⏪ Rollback / Retur Tahap',
    html: `<div style="text-align:left;font-size:12px;"><label class="form-label">Mundurkan ke:*</label><select id="swalQcRbT" class="form-select">${opts}</select><label class="form-label">Alasan:*</label><textarea id="swalQcRbR" class="form-textarea" rows="3"></textarea></div>`,
    showCancelButton: true,
    confirmButtonColor: '#b45309',
    confirmButtonText: '⏪ Eksekusi Rollback',
    preConfirm: () => {
      const targetStepIndex = parseInt(document.getElementById('swalQcRbT').value, 10);
      const alasan = document.getElementById('swalQcRbR').value.trim();
      if (!alasan) { Swal.showValidationMessage('Alasan wajib diisi!'); return false; }
      return { targetStepIndex, alasan };
    }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    const resp = await callApi('order_rollback', { idPipeline: item.idPipeline, ...res.value }, { includeRequestId: true });
    await Swal.fire({ icon: 'success', title: 'Rollback Berhasil!', text: resp.pesan, timer: 2000, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

document.getElementById('btnRefreshQC').addEventListener('click', () => loadTasks(true));
document.getElementById('taskListQC').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, id, step, ui, label } = btn.dataset;
  const item = taskList.find(x => x.idPipeline === id);
  if (!item) return;

  if (act === 'qc-ok') handleQcOk(id, step);
  else if (act === 'qc-fail') handleQcFail(id, step);
  else if (act === 'exec') handleGenericStep(id, step, ui, label);
  else if (act === 'pending') handlePending(id);
  else if (act === 'resume') handleResume(id);
  else if (act === 'rollback') handleRollback(item);
});

window.addEventListener('DOMContentLoaded', init);