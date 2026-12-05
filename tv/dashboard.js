/**
 * tv/dashboard.js — Logic Mission Control TV 55" & Mobile Executive View
 */
import { STORAGE_KEYS } from '../shared/config.js';
import { callApi, collectClientMeta } from '../shared/api.js';
import { getTvToken, saveTvSession, clearTvSession, isTvSessionLocallyValid } from '../shared/auth.js';
import { escapeHtml, sanitizeUrl, formatHariTgl, priorityBadgeHtml, typeBadgeHtml } from '../shared/ui.js';

let currentPinInput = '';
let isVerifyingPin = false;
let activeDataset = [];
let currentHash = '';
let globalAudioCtx = null;
let modalAutoCloseTimer = null;
let activeFotoList = [];
let currentFotoIndex = 0;
let livePollInterval = null;
let isPollingNow = false;

// ============================================================================
// AUDIO CHIME KHUSUS SMART TV
// ============================================================================
function getAudioContext() {
  if (!globalAudioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) globalAudioCtx = new AudioCtx();
  }
  if (globalAudioCtx && globalAudioCtx.state === 'suspended') {
    globalAudioCtx.resume();
  }
  return globalAudioCtx;
}

function playTone(ctx) {
  const now = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'sine';
  osc1.frequency.setValueAtTime(659.25, now);
  gain1.gain.setValueAtTime(0.5, now);
  gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
  osc1.connect(gain1);
  gain1.connect(ctx.destination);
  osc1.start(now);
  osc1.stop(now + 0.6);

  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(880, now + 0.15);
  gain2.gain.setValueAtTime(0.6, now + 0.15);
  gain2.gain.exponentialRampToValueAtTime(0.001, now + 1.2);
  osc2.connect(gain2);
  gain2.connect(ctx.destination);
  osc2.start(now + 0.15);
  osc2.stop(now + 1.2);
}

function playChimeAlert() {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') ctx.resume().then(() => playTone(ctx));
    else playTone(ctx);
  } catch (_) {}
}

// ============================================================================
// BRANKAS PIN & SESI 24 JAM
// ============================================================================
function updatePinDots() {
  let mask = '';
  for (let i = 0; i < 6; i++) mask += (i < currentPinInput.length) ? '●' : '_';
  document.getElementById('pinDots').textContent = mask;
}

function showToastBrankas(pesan, tipe) {
  const t = document.getElementById('toastBrankas');
  t.style.display = 'block';
  if (tipe === 'info') { t.style.background = 'rgba(2,132,199,0.2)'; t.style.border = '1.5px solid #0284c7'; t.style.color = '#38bdf8'; }
  else if (tipe === 'success') { t.style.background = 'rgba(16,185,129,0.25)'; t.style.border = '1.5px solid #10b981'; t.style.color = '#34d399'; }
  else { t.style.background = 'rgba(239,68,68,0.25)'; t.style.border = '1.5px solid #ef4444'; t.style.color = '#f87171'; }
  t.textContent = pesan;
}

async function verifikasiPin() {
  isVerifyingPin = true;
  showToastBrankas('⏳ Memverifikasi PIN...', 'info');
  try {
    const meta = await collectClientMeta();
    const res = await callApi(
      'tv_verify_pin',
      { pin: currentPinInput, ipv4: meta.ipv4, userAgent: meta.userAgent },
      { authMode: 'none' }
    );
    showToastBrankas('✅ PIN Benar! Menyiapkan Layar TV...', 'success');
    saveTvSession(res.tvToken, res.expiresAtMs);
    sessionStorage.setItem(STORAGE_KEYS.SESSION_TV_LOGGED, 'true');
    setTimeout(() => bukaAplikasiDashboard(true), 1000);
  } catch (err) {
    if (err.code !== 'APP_OFF') {
      showToastBrankas('❌ ' + (err.message || 'PIN Salah!'), 'error');
    }
    currentPinInput = '';
    updatePinDots();
  } finally {
    isVerifyingPin = false;
  }
}

async function kunciLayarTv(logToServer = true) {
  const oldToken = getTvToken();
  clearTvSession();
  if (livePollInterval) { clearInterval(livePollInterval); livePollInterval = null; }
  currentPinInput = '';
  updatePinDots();
  document.getElementById('dashboardApp').style.display = 'none';
  document.getElementById('lockScreen').style.display = 'flex';

  if (logToServer && oldToken) {
    try {
      const meta = await collectClientMeta();
      await callApi('tv_lock_screen', { ipv4: meta.ipv4, userAgent: meta.userAgent }, { authMode: 'none' });
    } catch (_) {}
  }
}

async function bukaAplikasiDashboard(justVerified = false) {
  const t = document.getElementById('toastBrankas');
  t.style.display = 'none';
  document.getElementById('lockScreen').style.display = 'none';
  document.getElementById('dashboardApp').style.display = 'block';

  if (!justVerified && !sessionStorage.getItem(STORAGE_KEYS.SESSION_TV_LOGGED)) {
    try {
      const meta = await collectClientMeta();
      await callApi('tv_log_resume', { ipv4: meta.ipv4, userAgent: meta.userAgent }, { authMode: 'tv' });
      sessionStorage.setItem(STORAGE_KEYS.SESSION_TV_LOGGED, 'true');
    } catch (err) {
      if (err.code === 'UNAUTHORIZED') {
        kunciLayarTv(false);
        return;
      }
    }
  }

  await muatDataDashboardAwal();
  if (livePollInterval) clearInterval(livePollInterval);
  livePollInterval = setInterval(cekPembaruanLive, 8000);
}

// ============================================================================
// FETCH & POLLING REAL-TIME
// ============================================================================
async function muatDataDashboardAwal() {
  try {
    const res = await callApi('dashboard_get_feed', { filterByDivision: false }, { authMode: 'tv' });
    activeDataset = res.data || [];
    currentHash = res.hash || '';
    renderTampilanGanda(activeDataset, null);
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') {
      kunciLayarTv(false);
    }
  }
}

async function cekPembaruanLive() {
  if (isPollingNow) return;
  isPollingNow = true;
  try {
    const res = await callApi('dashboard_poll', { lastHash: currentHash }, { authMode: 'tv' });
    if (res && res.hasChange && res.data) {
      const oldMap = {};
      activeDataset.forEach(item => { oldMap[item.idPipeline] = item; });

      let changedId = null;
      let changedStep = null;
      for (const newItem of res.data) {
        const oldItem = oldMap[newItem.idPipeline];
        if (!oldItem || oldItem.updateTerakhir !== newItem.updateTerakhir || oldItem.statusGlobal !== newItem.statusGlobal) {
          changedId = newItem.idPipeline;
          changedStep = newItem.currentStep;
          break;
        }
      }

      activeDataset = res.data;
      currentHash = res.newHash;
      playChimeAlert();
      renderTampilanGanda(activeDataset, changedId);

      setTimeout(() => {
        document.querySelectorAll('.row-highlight').forEach(el => el.classList.remove('row-highlight'));
      }, 5000);

      if (changedId) bukaModalDetail(changedId, true, changedStep);
    }
  } catch (err) {
    if (err.code === 'UNAUTHORIZED') kunciLayarTv(false);
  } finally {
    isPollingNow = false;
  }
}

// ============================================================================
// BADGE STATUS & RENDERER DUAL-VIEW (TV 55" + MOBILE)
// ============================================================================
function generateStatusBadge(item) {
  const sg = String(item.statusGlobal || '').trim();
  const sgUp = sg.toUpperCase();
  const isField = item.stepPipeline && item.stepPipeline.includes('FIELD_');
  const pic = isField
    ? (item.picMaintenance !== '-' ? item.picMaintenance : 'Teknisi')
    : (item.picKirim !== '-' ? item.picKirim : 'Sopir');
  const armadaText = item.namaArmada !== '-'
    ? `${item.namaArmada}${item.noPolisiTruk !== '-' ? ' (' + item.noPolisiTruk + ')' : ''}`
    : (item.noPolisiTruk !== '-' ? item.noPolisiTruk : 'Armada Kantor');

  if (item.isPending) {
    const labelDir = item.pendingLevel >= 3 ? '<span style="color:#ef4444;font-weight:900;">👑 [DIREKSI]</span> ' : '';
    return `
      <div class="badge-pending">⏸️ PENDING</div>
      <div style="font-size:10.5px;color:#ef4444;margin-top:4px;line-height:1.25;font-weight:bold;word-break:break-word;max-width:190px;margin-inline:auto;">
        ⚠️ ${labelDir}${escapeHtml(item.pendingReason !== '-' ? item.pendingReason : sg)}
      </div>`;
  }

  if (sgUp.includes('BELUM OK') || sgUp.includes('DITOLAK')) {
    const ket = item.catatanQc && item.catatanQc !== '-'
      ? `<div style="font-size:10px;color:#fca5a5;margin-top:4px;font-weight:600;background:rgba(239,68,68,0.2);padding:3px 6px;border-radius:4px;border:1px solid rgba(239,68,68,0.4);">⚠️ ${escapeHtml(item.catatanQc)}</div>`
      : '';
    return `<div class="badge-danger-pulse">⚠️ ${escapeHtml(sg)}</div>${ket}`;
  }

  if (sgUp.includes('RETUR KE')) {
    return `<div class="badge-status-retur">⏪ ${escapeHtml(sg)}</div>`;
  }

  if (item.waktuSampaiKantor !== '-' || sgUp.includes('SAMPAI KANTOR')) {
    const jarak = item.jarakKm > 0 ? ` • Jarak: ${item.jarakKm} KM` : '';
    return `
      <div class="badge-status-truk-kantor">🏢 TRUK SAMPAI KANTOR</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)}${jarak}</div>`;
  }

  if (isField && (item.waktuTiba !== '-' || sgUp.includes('SELESAI PEKERJAAN'))) {
    return `
      <div class="badge-status-tuntas">🏁 PEKERJAAN SELESAI ✅</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)}${!item.isDone ? ' • Menuju Kantor' : ''}</div>`;
  }

  if (isField && sgUp.includes('SAMPAI LOKASI')) {
    return `
      <div class="badge-status-mixing-mulai">📍 DI LOKASI CUSTOMER</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)}</div>`;
  }

  if (isField && sgUp.includes('BERANGKAT KE LOKASI')) {
    return `
      <div class="badge-status-truk-jalan">🚚 TEKNISI MENUJU LOKASI</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)} (KM: ${escapeHtml(item.kmBerangkat)})</div>`;
  }

  if (item.waktuTiba !== '-' || sgUp.includes('TUNTAS')) {
    const tail = !item.isDone ? 'Menuju Kantor' : 'Selesai';
    return `
      <div class="badge-status-tuntas">🏁 TUNTAS DITERIMA ✅</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)} • ${tail}</div>`;
  }

  if (sgUp.includes('TRUK JALAN') || sgUp.includes('BERANGKAT KIRIM')) {
    return `
      <div class="badge-status-truk-jalan">🚚 TRUK DI PERJALANAN</div>
      <div class="subtext-truk">${escapeHtml(pic)} • ${escapeHtml(armadaText)}</div>`;
  }

  if (sgUp.includes('QC OK')) return '<div class="badge-status-qc-ok">🔬 QC OK (Lolos Uji)</div>';
  if (sgUp.includes('SELESAI MIXING')) return '<div class="badge-status-mixing-selesai">⏳ Selesai Mixing</div>';
  if (sgUp.includes('MULAI MIXING')) return '<div class="badge-status-mixing-mulai">⚙️ Mulai Mixing</div>';
  if (sgUp.includes('BAHAN BAKU')) return '<div class="badge-status-bahan">📦 Bahan Baku Siap</div>';
  if (sgUp.includes('FORMULA')) return '<div class="badge-status-formula">🧪 Formula Kimia Siap</div>';
  if (sgUp.includes('ORDER DITERBITKAN')) return '<div class="badge-status-order">📋 Order Diterbitkan</div>';

  return `<div class="badge-neutral">${escapeHtml(sg)}</div>`;
}

function buildPhotoAndGpsButtons(item) {
  const adaMuat = item.fotoBerangkatUrl && item.fotoBerangkatUrl.startsWith('http');
  const adaTiba = item.fotoTibaUrl && item.fotoTibaUrl.startsWith('http');
  const sudahTiba = item.waktuTiba !== '-' || item.isDone;

  let btnFoto = '<span style="font-size:10.5px;color:#64748b;">Belum ada foto</span>';
  if (sudahTiba && adaTiba) {
    btnFoto = `<button type="button" class="btn-photo-action" data-photo-id="${escapeHtml(item.idPipeline)}" data-photo-kat="TIBA" style="background:#16a34a;">📸 Foto Tiba</button>`;
  } else if (adaMuat) {
    btnFoto = `<button type="button" class="btn-photo-action" data-photo-id="${escapeHtml(item.idPipeline)}" data-photo-kat="BERANGKAT" style="background:#0284c7;">📸 Foto Berangkat</button>`;
  } else if (adaTiba) {
    btnFoto = `<button type="button" class="btn-photo-action" data-photo-id="${escapeHtml(item.idPipeline)}" data-photo-kat="TIBA" style="background:#16a34a;">📸 Foto Tiba</button>`;
  }

  const safeGps = sanitizeUrl(item.linkGpsTiba);
  const btnGps = safeGps !== '#'
    ? `<a href="${escapeHtml(safeGps)}" target="_blank" rel="noopener noreferrer" class="btn-gps-action">📍 GPS</a>`
    : '';

  return { btnFoto, btnGps };
}

function renderTampilanGanda(list, changedId) {
  const tbody = document.getElementById('tableBodyPipeline');
  const cardHost = document.getElementById('cardListPipeline');

  if (!list || list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;padding:30px;color:#94a3b8;">Tidak ada antrean pesanan aktif saat ini.</td></tr>';
    cardHost.innerHTML = '<div style="text-align:center;padding:30px;color:#94a3b8;background:#1e293b;border-radius:10px;">Tidak ada antrean pesanan aktif saat ini.</div>';
    return;
  }

  tbody.innerHTML = list.map(item => {
    const hl = (changedId && item.idPipeline === changedId) ? 'row-highlight' : '';
    const { btnFoto, btnGps } = buildPhotoAndGpsButtons(item);
    return `
      <tr class="clickable-row ${hl}" data-detail-id="${escapeHtml(item.idPipeline)}">
        <td style="text-align:center;">${priorityBadgeHtml(item.prioritas)}</td>
        <td>
          <div style="font-weight:bold;color:#fff;font-size:13.5px;">${escapeHtml(item.customer)}</div>
          <div style="font-size:11px;color:#cbd5e1;margin-top:2px;">📄 PO: <span style="color:#facc15;font-family:monospace;font-weight:bold;">${escapeHtml(item.noPo)}</span></div>
          <div style="font-size:11.5px;color:#38bdf8;font-family:monospace;font-weight:bold;margin-top:1px;">
            📋 ${escapeHtml(item.noPermintaan)} <span style="font-size:9.5px;color:#94a3b8;font-weight:normal;">[${escapeHtml(item.idPipeline)}]</span>
            <span style="font-size:10.5px;color:#94a3b8;font-family:sans-serif;font-weight:normal;">(${escapeHtml(item.namaMarketing)})</span>
          </div>
        </td>
        <td>
          <div style="font-weight:bold;color:#f8fafc;font-size:13px;">${escapeHtml(item.produk)}</div>
          <div style="font-size:11.5px;color:#94a3b8;">${escapeHtml(item.qty)} ${escapeHtml(item.satuan)}</div>
          ${typeBadgeHtml(item.namaJenis, item.warnaBadge, item.iconJenis)}
        </td>
        <td style="text-align:center;">
          <div style="font-weight:bold;color:#facc15;font-family:monospace;font-size:12.5px;">${escapeHtml(formatHariTgl(item.deadline))}</div>
        </td>
        <td style="text-align:center;">
          <div style="background:#0f172a;border:1px solid #334155;border-radius:6px;padding:5px 8px;display:inline-block;width:96%;text-align:left;">
            <div style="font-size:11.5px;font-family:monospace;margin-bottom:2px;color:${item.tglPengiriman !== '-' ? '#38bdf8' : '#64748b'};">🛫 <b>Brkt:</b> ${escapeHtml(item.tglPengiriman)}</div>
            <div style="font-size:11.5px;font-family:monospace;color:${item.waktuTiba !== '-' ? '#10b981' : '#64748b'};font-weight:${item.waktuTiba !== '-' ? 'bold' : 'normal'};">🏁 <b>Tiba:</b> ${escapeHtml(item.waktuTiba)}</div>
          </div>
        </td>
        <td style="text-align:center;">${generateStatusBadge(item)}</td>
        <td style="text-align:center;">
          <div style="font-size:11px;color:#cbd5e1;margin-bottom:4px;max-width:140px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-inline:auto;" title="${escapeHtml(item.catatanMarketing)}">${escapeHtml(item.catatanMarketing)}</div>
          <div style="display:flex;justify-content:center;align-items:center;flex-wrap:wrap;gap:3px;">${btnFoto}${btnGps}</div>
        </td>
      </tr>`;
  }).join('');

  cardHost.innerHTML = list.map(item => {
    const hl = (changedId && item.idPipeline === changedId) ? 'row-highlight' : '';
    const { btnFoto, btnGps } = buildPhotoAndGpsButtons(item);
    return `
      <div class="pipeline-mobile-card ${hl}" data-detail-id="${escapeHtml(item.idPipeline)}">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
          ${priorityBadgeHtml(item.prioritas)}
          <div style="font-size:11.5px;color:#facc15;font-weight:bold;font-family:monospace;">🎯 ${escapeHtml(formatHariTgl(item.deadline))}</div>
        </div>
        <div style="font-size:14.5px;font-weight:900;color:#fff;margin-bottom:2px;">${escapeHtml(item.customer)}</div>
        <div style="font-size:11.5px;color:#cbd5e1;margin-bottom:6px;">
          📄 <b>PO:</b> <span style="color:#facc15;">${escapeHtml(item.noPo)}</span> | 📋 <span style="color:#38bdf8;font-family:monospace;">${escapeHtml(item.noPermintaan)}</span> [${escapeHtml(item.idPipeline)}] (${escapeHtml(item.namaMarketing)})
        </div>
        <div style="font-size:12px;color:#cbd5e1;background:#0f172a;padding:6px 10px;border-radius:6px;border:1px solid #334155;margin-bottom:8px;">
          📦 <b>${escapeHtml(item.produk)}</b> (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)}) ${typeBadgeHtml(item.namaJenis, item.warnaBadge, item.iconJenis)}
          <div style="border-top:1px dashed #334155;margin-top:5px;padding-top:5px;font-family:monospace;font-size:11px;">
            <div style="color:${item.tglPengiriman !== '-' ? '#38bdf8' : '#64748b'};">🛫 <b>Brkt:</b> ${escapeHtml(item.tglPengiriman)}</div>
            <div style="color:${item.waktuTiba !== '-' ? '#10b981' : '#64748b'};">🏁 <b>Tiba:</b> ${escapeHtml(item.waktuTiba)}</div>
          </div>
        </div>
        <div style="text-align:center;margin-bottom:6px;">${generateStatusBadge(item)}</div>
        <div style="font-size:11px;color:#94a3b8;border-top:1px dashed #334155;padding-top:6px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">📝 ${escapeHtml(item.catatanMarketing)}</span>
          <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">${btnFoto}${btnGps}<span style="color:#38bdf8;font-weight:bold;">Rincian →</span></div>
        </div>
      </div>`;
  }).join('');
}

// ============================================================================
// MODAL DETAIL & SLIDER FOTO
// ============================================================================
function bukaModalDetail(idPipeline, isAutoPopup = false, changedStep = null) {
  const item = activeDataset.find(x => x.idPipeline === idPipeline);
  if (!item) return;

  if (modalAutoCloseTimer) { clearTimeout(modalAutoCloseTimer); modalAutoCloseTimer = null; }

  const safeGps = sanitizeUrl(item.linkGpsTiba);
  const gmapsHtml = safeGps !== '#'
    ? `<a href="${escapeHtml(safeGps)}" target="_blank" rel="noopener noreferrer" style="color:#38bdf8;font-weight:bold;">📍 Buka Google Maps</a>`
    : '<span style="color:#64748b;">-</span>';

  const stepsHtml = (item.pipelineSteps || []).map(st => {
    const isHl = isAutoPopup && changedStep === st.kodeStep;
    const mark = st.done ? '✅' : (st.isCurrent ? '🔵' : '⬜');
    const style = isHl ? 'background:#facc15;color:#0f172a;padding:1px 6px;border-radius:4px;font-weight:800;' : '';
    const dynLog = item.simpleStepsLog && item.simpleStepsLog[st.kodeStep];
    const dynExtra = dynLog ? ` — ${escapeHtml(dynLog.pic)} (${escapeHtml(dynLog.waktu)})` : '';
    return `<div style="font-size:11.5px;${style}">${mark} <b>${escapeHtml(st.namaTombol)}</b> <span style="color:${isHl ? '#0f172a' : '#94a3b8'};">[${escapeHtml(st.divisiPelaksana)}]</span>${dynExtra}</div>`;
  }).join('');

  document.getElementById('dtlSpkTitle').textContent = `${item.noPermintaan} - ${item.customer}`;
  document.getElementById('dtlContent').innerHTML = `
    <div style="background:#1e293b;padding:6px 8px;border-radius:6px;margin-bottom:8px;font-family:monospace;font-size:11.5px;color:#38bdf8;">
      🔑 <b>ID Sistem:</b> ${escapeHtml(item.idPipeline)} | <b>Revisi/Retur:</b> ${item.revisiCount}x
    </div>
    <div><b>🏢 Customer:</b> ${escapeHtml(item.customer)}</div>
    <div><b>📄 No. PO:</b> ${escapeHtml(item.noPo)} | <b>Marketing:</b> ${escapeHtml(item.namaMarketing)}</div>
    <div><b>📋 No. SPK:</b> ${escapeHtml(item.noPermintaan)}</div>
    <div><b>📦 Produk:</b> ${escapeHtml(item.produk)} (${escapeHtml(item.qty)} ${escapeHtml(item.satuan)})</div>
    <div><b>🔧 Jenis Tugas:</b> ${escapeHtml(item.namaJenis)} | <b>Prioritas:</b> P-${item.prioritas}</div>
    <hr style="border-color:#334155;margin:8px 0;">
    <div><b>🎯 Target Sampai:</b> <span style="color:#facc15;font-weight:bold;">${escapeHtml(formatHariTgl(item.deadline))}</span></div>
    <div><b>🛫 Berangkat:</b> <span style="color:#38bdf8;">${escapeHtml(item.tglPengiriman)}</span></div>
    <div><b>🏁 Tiba Customer:</b> <span style="color:#10b981;font-weight:bold;">${escapeHtml(item.waktuTiba)}</span></div>
    <div><b>🏢 Sampai Kantor:</b> <span style="color:#818cf8;font-weight:bold;">${escapeHtml(item.waktuSampaiKantor)}</span></div>
    <div><b>📝 Catatan:</b> ${escapeHtml(item.catatanMarketing)}</div>
    <hr style="border-color:#334155;margin:8px 0;">
    <div><b>🧪 Formula:</b> ${escapeHtml(item.picFormula)} (${escapeHtml(item.waktuFormula)})</div>
    <div><b>📦 Bahan Baku:</b> ${escapeHtml(item.picBahan)} (${escapeHtml(item.waktuBahan)})</div>
    <div><b>⚙️ Mixing:</b> ${escapeHtml(item.picMixing)} | Mulai: ${escapeHtml(item.waktuMulaiMixing)} | Selesai: ${escapeHtml(item.waktuSelesaiMixing)}</div>
    <div><b>🔬 QC Lab:</b> ${escapeHtml(item.statusQc)} (PIC: ${escapeHtml(item.picQc)}, ${escapeHtml(item.waktuQc)})</div>
    ${item.catatanQc !== '-' ? `<div style="font-size:11px;color:#fca5a5;padding-left:16px;">└ <i>Catatan QC: ${escapeHtml(item.catatanQc)}</i></div>` : ''}
    <div><b>🚛 Logistik:</b> ${escapeHtml(item.jenisArmada)} | ${escapeHtml(item.namaArmada)} (${escapeHtml(item.noPolisiTruk)}) | PIC: ${escapeHtml(item.picKirim)}</div>
    <div><b>⏱️ KM:</b> ${escapeHtml(item.kmBerangkat)} → ${escapeHtml(item.kmPulang)}${item.jarakKm > 0 ? ` (Jarak: ${item.jarakKm} KM)` : ''} | <b>🗺️ GPS:</b> ${gmapsHtml}</div>
    ${item.picMaintenance !== '-' ? `<div><b>🛠️ Maintenance:</b> ${escapeHtml(item.picMaintenance)} | Catatan: ${escapeHtml(item.catatanMaintenance)}</div>` : ''}
    <hr style="border-color:#334155;margin:8px 0;">
    <div style="font-weight:bold;color:#38bdf8;margin-bottom:4px;">📌 Progres Alur Pipeline:</div>
    ${stepsHtml}
  `;
  document.getElementById('modalDetail').classList.add('open');
  if (isAutoPopup) {
    modalAutoCloseTimer = setTimeout(tutupModalDetail, 10000);
  }
}

function tutupModalDetail() {
  if (modalAutoCloseTimer) { clearTimeout(modalAutoCloseTimer); modalAutoCloseTimer = null; }
  document.getElementById('modalDetail').classList.remove('open');
}

async function bukaModalFoto(idPipeline, kategori) {
  activeFotoList = [];
  currentFotoIndex = 0;

  const title = document.getElementById('lblFotoTitle');
  const counter = document.getElementById('fotoSliderCounter');
  const loading = document.getElementById('fotoSliderLoading');
  const img = document.getElementById('fotoSliderImg');
  const controls = document.getElementById('fotoSliderControls');

  title.textContent = (kategori === 'TIBA') ? `📸 Foto Dokumen Tiba (${idPipeline})` : `📸 Foto Muatan / Alat (${idPipeline})`;
  counter.textContent = 'Mengambil foto dari Google Drive...';
  loading.style.display = 'block';
  loading.innerHTML = '<span class="btn-spinner"></span> Menghubungkan ke Drive...';
  img.style.display = 'none';
  controls.style.display = 'none';
  document.getElementById('modalFotoProduksi').classList.add('open');

  try {
    const res = await callApi('order_get_photos', { idPipeline, kategori }, { authMode: 'tv' });
    if (!res.data || res.data.length === 0) {
      loading.textContent = '⚠️ Tidak ada foto dokumentasi tersimpan untuk pesanan ini.';
      counter.textContent = '(0 Foto)';
      return;
    }
    activeFotoList = res.data;
    renderFotoAktif();
  } catch (err) {
    loading.textContent = `❌ Gagal memuat foto: ${err.message}`;
    counter.textContent = '(Gagal)';
  }
}

function renderFotoAktif() {
  if (activeFotoList.length === 0) return;
  const foto = activeFotoList[currentFotoIndex];
  const counter = document.getElementById('fotoSliderCounter');
  const loading = document.getElementById('fotoSliderLoading');
  const img = document.getElementById('fotoSliderImg');
  const controls = document.getElementById('fotoSliderControls');
  const btnPrev = document.getElementById('btnFotoPrev');
  const btnNext = document.getElementById('btnFotoNext');

  counter.textContent = `Foto ${currentFotoIndex + 1} dari ${activeFotoList.length} - ${foto.judul}`;
  loading.style.display = 'block';
  loading.innerHTML = '<span class="btn-spinner"></span> Memuat gambar...';
  img.style.display = 'none';

  const probe = new Image();
  probe.onload = () => { loading.style.display = 'none'; img.src = foto.url; img.style.display = 'block'; };
  probe.onerror = () => {
    const fb = new Image();
    fb.onload = () => { loading.style.display = 'none'; img.src = foto.fallbackUrl || foto.url; img.style.display = 'block'; };
    fb.onerror = () => {
      const safeDirect = sanitizeUrl(foto.directUrl);
      loading.innerHTML = `<div style="padding:20px;text-align:center;"><div style="color:#f87171;font-weight:bold;font-size:12px;margin-bottom:8px;">Foto tidak dapat dimuat langsung.</div><a href="${escapeHtml(safeDirect)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background:#0284c7;color:#fff;padding:6px 14px;border-radius:6px;font-size:11.5px;text-decoration:none;font-weight:bold;">🔗 Buka di Tab Baru</a></div>`;
    };
    fb.src = foto.fallbackUrl || foto.url;
  };
  probe.src = foto.url;

  if (activeFotoList.length > 1) {
    controls.style.display = 'flex';
    btnPrev.disabled = currentFotoIndex === 0;
    btnNext.disabled = currentFotoIndex === activeFotoList.length - 1;
    btnPrev.style.opacity = btnPrev.disabled ? '0.4' : '1';
    btnNext.style.opacity = btnNext.disabled ? '0.4' : '1';
  } else {
    controls.style.display = 'none';
  }
}

function tutupModalFoto() {
  document.getElementById('modalFotoProduksi').classList.remove('open');
  document.getElementById('fotoSliderImg').src = '';
  activeFotoList = [];
}

// ============================================================================
// EVENT LISTENERS (ZERO INLINE ONCLICK)
// ============================================================================
document.getElementById('pinKeypad').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-key]');
  if (!btn || isVerifyingPin) return;
  const key = btn.dataset.key;
  if (key === 'C') currentPinInput = '';
  else if (key === 'BS') currentPinInput = currentPinInput.slice(0, -1);
  else if (currentPinInput.length < 6) currentPinInput += key;
  updatePinDots();
  if (currentPinInput.length === 6) verifikasiPin();
});

document.getElementById('btnToggleSound').addEventListener('click', () => {
  playChimeAlert();
  const btn = document.getElementById('btnToggleSound');
  btn.style.background = '#0284c7';
  btn.style.color = '#fff';
  btn.textContent = '🔊 Suara TV: AKTIF';
  setTimeout(() => { btn.style.background = '#1e293b'; btn.style.color = '#38bdf8'; }, 1000);
});

document.getElementById('btnLockScreen').addEventListener('click', () => kunciLayarTv(true));
document.getElementById('btnCloseDetailTop').addEventListener('click', tutupModalDetail);
document.getElementById('btnCloseDetailBottom').addEventListener('click', tutupModalDetail);
document.getElementById('btnCloseFotoTop').addEventListener('click', tutupModalFoto);
document.getElementById('btnCloseFotoBottom').addEventListener('click', tutupModalFoto);
document.getElementById('btnFotoPrev').addEventListener('click', () => { if (currentFotoIndex > 0) { currentFotoIndex--; renderFotoAktif(); } });
document.getElementById('btnFotoNext').addEventListener('click', () => { if (currentFotoIndex < activeFotoList.length - 1) { currentFotoIndex++; renderFotoAktif(); } });

document.addEventListener('click', (e) => {
  getAudioContext();
  const photoBtn = e.target.closest('[data-photo-id]');
  if (photoBtn) {
    e.stopPropagation();
    bukaModalFoto(photoBtn.dataset.photoId, photoBtn.dataset.photoKat);
    return;
  }
  if (e.target.closest('a.btn-gps-action')) return;
  const detailTrigger = e.target.closest('[data-detail-id]');
  if (detailTrigger) {
    bukaModalDetail(detailTrigger.dataset.detailId, false);
  }
});

document.addEventListener('keydown', (e) => {
  const fotoOpen = document.getElementById('modalFotoProduksi').classList.contains('open');
  if (fotoOpen) {
    if (e.key === 'ArrowLeft' && currentFotoIndex > 0) { currentFotoIndex--; renderFotoAktif(); }
    else if (e.key === 'ArrowRight' && currentFotoIndex < activeFotoList.length - 1) { currentFotoIndex++; renderFotoAktif(); }
    else if (e.key === 'Escape') tutupModalFoto();
  } else if (e.key === 'Escape') {
    tutupModalDetail();
  }
});

window.addEventListener('DOMContentLoaded', () => {
  setInterval(() => {
    document.getElementById('liveClock').textContent = new Date().toLocaleTimeString('id-ID') + ' WIB';
  }, 1000);
  collectClientMeta();
  if (isTvSessionLocallyValid()) {
    bukaAplikasiDashboard(false);
  }
});