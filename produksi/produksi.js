/**
 * produksi/produksi.js — Portal Produksi (100% Backend-Driven Actions & Terisolasi)
 */
import { callApi } from '../shared/api.js';
import { requireDivisionAuth, clearDeviceSession } from '../shared/auth.js';
import { escapeHtml, priorityBadgeHtml, typeBadgeHtml, setButtonLoading } from '../shared/ui.js';

let currentUser = null;
let taskList = [];

async function init() {
  try {
    currentUser = await requireDivisionAuth(['produksi']);
    if (!currentUser) return;

    document.getElementById('myNamaProduksi').textContent = currentUser.nama;
    document.getElementById('myJabatanProduksi').textContent = currentUser.jabatan || 'Operator Produksi';
    document.getElementById('myLevelProduksi').textContent = currentUser.level;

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
  const btn = document.getElementById('btnRefreshProduksi');
  if (isManual) setButtonLoading(btn, true, '🔄 Refresh');

  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: true });
    taskList = res.data || [];
    document.getElementById('labelTotalTugasProduksi').textContent = `${taskList.length} Pesanan`;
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
  const host = document.getElementById('taskListProduksi');
  if (!taskList.length) {
    host.innerHTML = '<div style="text-align:center;padding:30px;color:#64748b;background:#fff;border-radius:10px;border:1px solid #cbd5e1;">Tidak ada pesanan produksi aktif.</div>';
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

    const qcRejectBanner = (!item.isPending && String(item.statusGlobal || '').toUpperCase().includes('BELUM OK'))
      ? `<div style="font-size:11.5px;color:#dc2626;font-weight:700;margin:6px 0;background:#fef2f2;border:1.5px solid #fca5a5;padding:8px 10px;border-radius:6px;">
          ⚠️ <b>QC BELUM OK (Revisi ke-${item.revisiCount}):</b><br><i>${escapeHtml(item.catatanQc)}</i>
         </div>`
      : '';

    let mainActionHtml = '';
    if (item.isPending) {
      mainActionHtml = `<div class="pending-banner">⏸️ <b>PESANAN DI-PENDING${item.pendingLevel >= 3 ? ' [DIREKSI L3]' : ''}:</b><br><i>${escapeHtml(item.pendingReason)}</i></div>`;
    } else if (item.isDone) {
      mainActionHtml = '<div style="font-size:11.5px;color:#16a34a;font-weight:700;margin-top:6px;text-align:center;background:#dcfce7;padding:8px;border-radius:6px;">✅ Pesanan Selesai / Tuntas</div>';
    } else if (actExec) {
      const bg = /^#[0-9a-fA-F]{3,8}$/.test(actExec.warna || '') ? actExec.warna : '#0284c7';
      mainActionHtml = `
        <button type="button" class="btn-action" style="background:${bg};"
          data-act="exec" data-id="${idAttr}" data-step="${escapeHtml(actExec.kodeStep)}"
          data-ui="${escapeHtml(actExec.tipeUi)}" data-label="${escapeHtml(actExec.label)}">
          ${escapeHtml(actExec.label)}
        </button>`;
    } else if (item.waitingHint) {
      mainActionHtml = `<div class="waiting-hint">⏳ ${escapeHtml(item.waitingHint)}</div>`;
    }

    const secBtns = [];
    if (actRollback) secBtns.push(`<button type="button" class="btn-mini" data-act="rollback" data-id="${idAttr}" style="background:#fff7ed;color:#c2410c;border:1px solid #fdba74;">⏪ Rollback</button>`);
    if (actPending) secBtns.push(`<button type="button" class="btn-mini" data-act="pending" data-id="${idAttr}" style="background:#fef3c7;color:#b45309;border:1px solid #fde047;">⏸️ Pending Order</button>`);
    if (actResume) secBtns.push(`<button type="button" class="btn-mini" data-act="resume" data-id="${idAttr}" style="background:#dcfce7;color:#16a34a;border:1px solid #86efac;">▶️ Lanjutkan Order</button>`);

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
          ${item.catatanMarketing !== '-' ? `<br>📝 <i>${escapeHtml(item.catatanMarketing)}</i>` : ''}
        </div>

        <div class="step-pills">${pillsHtml}</div>
        <div style="font-size:11px;color:#475569;margin-bottom:4px;">Status Terkini: <b>${escapeHtml(item.statusGlobal)}</b></div>
        ${qcRejectBanner}
        ${mainActionHtml}
        ${secBtns.length ? `<div class="secondary-actions">${secBtns.join('')}</div>` : ''}
      </div>`;
  }).join('');
}

async function handleExecuteStep(idPipeline, kodeStep, tipeUi, label) {
  let catatan = '';

  if (tipeUi === 'KLIK_CATATAN') {
    const prompt = await Swal.fire({
      title: label,
      input: 'textarea',
      inputPlaceholder: 'Tuliskan catatan pelaksanaan tahap ini...',
      showCancelButton: true,
      confirmButtonColor: '#0284c7',
      confirmButtonText: 'Ya, Simpan',
      cancelButtonText: 'Batal',
      preConfirm: (v) => {
        if (!v || !v.trim()) Swal.showValidationMessage('Catatan wajib diisi!');
        return v.trim();
      }
    });
    if (!prompt.isConfirmed) return;
    catatan = prompt.value;
  } else {
    const confirm = await Swal.fire({
      title: `${label}?`,
      text: 'Konfirmasi pembaruan status untuk pesanan ini?',
      icon: 'question',
      showCancelButton: true,
      confirmButtonColor: '#0284c7',
      confirmButtonText: 'Ya, Lanjutkan',
      cancelButtonText: 'Batal'
    });
    if (!confirm.isConfirmed) return;
  }

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_execute_step', { idPipeline, kodeStep, catatan }, { includeRequestId: true });
    Swal.fire({ icon: 'success', title: 'Berhasil Di-update!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Update', err.message, 'error');
  }
}

async function handlePending(idPipeline) {
  const res = await Swal.fire({
    title: 'Alasan Pending Produksi?',
    input: 'textarea',
    inputPlaceholder: 'Sebutkan kendala produksi (mesin rusak, bahan kurang, dll)...',
    showCancelButton: true,
    confirmButtonColor: '#eab308',
    confirmButtonText: '⏸️ Bekukan Produksi',
    preConfirm: (v) => { if (!v || !v.trim()) Swal.showValidationMessage('Alasan wajib diisi!'); return v.trim(); }
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_set_pending', { idPipeline, alasan: res.value });
    Swal.fire({ icon: 'success', title: 'Produksi Di-Pending!', timer: 1300, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleResume(idPipeline) {
  const res = await Swal.fire({
    title: 'Lanjutkan Order Produksi?',
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#16a34a',
    confirmButtonText: '▶️ Ya, Lanjutkan'
  });
  if (!res.isConfirmed) return;

  Swal.fire({ title: 'Memproses...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });
  try {
    await callApi('order_resume_pending', { idPipeline });
    Swal.fire({ icon: 'success', title: 'Pesanan Dilanjutkan!', timer: 1200, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal', err.message, 'error');
  }
}

async function handleRollback(item) {
  const act = findAction(item, 'ROLLBACK');
  if (!act || !act.targets || !act.targets.length) return;

  const optsHtml = act.targets.map(t => `<option value="${t.index}">${escapeHtml(t.label)}</option>`).join('');
  const res = await Swal.fire({
    title: '⏪ Rollback / Retur Tahap',
    html: `
      <div style="text-align:left;font-size:12px;">
        <label class="form-label">Mundurkan ke Tahap:*</label>
        <select id="swalPrdRbTarget" class="form-select">${optsHtml}</select>
        <label class="form-label">Alasan Retur (Wajib Audit):*</label>
        <textarea id="swalPrdRbReason" class="form-textarea" rows="3" placeholder="Misal: Penambahan volume produksi / koreksi formula..."></textarea>
      </div>`,
    showCancelButton: true,
    confirmButtonColor: '#b45309',
    confirmButtonText: '⏪ Eksekusi Rollback',
    preConfirm: () => {
      const targetStepIndex = parseInt(document.getElementById('swalPrdRbTarget').value, 10);
      const alasan = document.getElementById('swalPrdRbReason').value.trim();
      if (!alasan) { Swal.showValidationMessage('Alasan rollback wajib diisi!'); return false; }
      return { targetStepIndex, alasan };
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
    await Swal.fire({ icon: 'success', title: 'Rollback Berhasil!', text: resp.pesan, timer: 2000, showConfirmButton: false });
    await loadTasks(false);
  } catch (err) {
    if (err.code !== 'APP_OFF') Swal.fire('Gagal Rollback', err.message, 'error');
  }
}

document.getElementById('btnRefreshProduksi').addEventListener('click', () => loadTasks(true));
document.getElementById('taskListProduksi').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const { act, id, step, ui, label } = btn.dataset;
  const item = taskList.find(x => x.idPipeline === id);
  if (!item) return;

  if (act === 'exec') handleExecuteStep(id, step, ui, label);
  else if (act === 'pending') handlePending(id);
  else if (act === 'resume') handleResume(id);
  else if (act === 'rollback') handleRollback(item);
});

window.addEventListener('DOMContentLoaded', init);