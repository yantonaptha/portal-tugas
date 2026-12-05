/**
 * epod/driver.js — Logic Konfirmasi e-POD Sopir (Link Publik HMAC 48 Jam)
 */
import { callApi, collectClientMeta } from '../shared/api.js';
import { acquireGps } from '../shared/gps.js';
import { createPhotoPicker } from '../shared/photo.js';
import { escapeHtml, setButtonLoading, generateRequestId } from '../shared/ui.js';

const params = new URLSearchParams(window.location.search);
const TOKEN_POD = (params.get('token') || params.get('driverPod') || '').trim();

let gpsLat = '';
let gpsLong = '';
let currentSubmitReqId = generateRequestId();

const photoPicker = createPhotoPicker({
  inputEl: document.getElementById('inputFotoPod'),
  btnPilihEl: document.getElementById('btnPilihFotoPod'),
  gridEl: document.getElementById('gridPreviewFotoPod'),
  countEl: document.getElementById('labelFotoCountPod'),
  areaEl: document.getElementById('podPhotoArea'),
  maxPhotos: 8
});

async function lockGps() {
  const gpsEl = document.getElementById('gpsStatusText');
  gpsEl.textContent = 'Mengunci titik GPS satelit Anda...';
  try {
    const pos = await acquireGps({ timeoutMs: 12000 });
    gpsLat = pos.lat;
    gpsLong = pos.long;
    gpsEl.innerHTML = `GPS Terkunci Akurat (<code>${escapeHtml(pos.coord)}</code>)`;
  } catch (err) {
    gpsEl.innerHTML = `<span style="color:#ef4444;font-weight:bold;">⚠️ ${escapeHtml(err.message)}</span>`;
  }
}

function renderInvalidCard(message) {
  document.getElementById('smartPreloader').style.display = 'none';
  const mainCard = document.getElementById('mainCard');
  mainCard.style.display = 'block';
  mainCard.innerHTML = `
    <div style="text-align:center;padding:35px 15px;color:#ef4444;">
      <div style="font-size:48px;margin-bottom:8px;">⚠️</div>
      <h3 style="color:#1e293b;">Tautan Tidak Valid / Sudah Selesai</h3>
      <p style="font-size:12px;color:#64748b;margin-top:6px;">${escapeHtml(message)}</p>
    </div>`;
}

async function initEpod() {
  if (!TOKEN_POD) {
    renderInvalidCard('Parameter tautan e-POD tidak ditemukan.');
    return;
  }

  collectClientMeta();
  lockGps();

  const slowTimeout = setTimeout(() => {
    const sub = document.getElementById('preloaderSubtext');
    if (sub) sub.innerHTML = '<span style="color:#f59e0b;font-weight:bold;">⏳ Sinyal lambat, tetap mencoba menghubungkan ke server...</span>';
  }, 8000);

  try {
    const res = await callApi('epod_get_data', { token: TOKEN_POD }, { authMode: 'none' });
    clearTimeout(slowTimeout);
    const d = res.data;

    document.getElementById('dispOrderInfo').innerHTML = `
      <div>📋 <b>No. SPK:</b> <code style="color:#0284c7;font-weight:bold;">${escapeHtml(d.noPermintaan)}</code> [${escapeHtml(d.idPipeline)}]</div>
      <div>📄 <b>No. PO Customer:</b> <b>${escapeHtml(d.noPo || '-')}</b></div>
      <div>🏢 <b>Customer:</b> <b>${escapeHtml(d.customer)}</b></div>
      <div>📦 <b>Muatan:</b> ${escapeHtml(d.produk)} (${escapeHtml(d.qty)})</div>
      <div style="border-top:1px dashed #cbd5e1;margin-top:6px;padding-top:6px;">
        🚚 <b>Armada:</b> ${escapeHtml(d.namaArmada)}<br>
        👤 <b>Sopir:</b> ${escapeHtml(d.sopirNama)} (Plat: <b>${escapeHtml(d.platTruk)}</b>)
      </div>`;

    document.getElementById('smartPreloader').style.display = 'none';
    document.getElementById('mainCard').style.display = 'block';
  } catch (err) {
    clearTimeout(slowTimeout);
    if (err.code === 'APP_OFF') return;
    renderInvalidCard(err.message || 'Pengiriman untuk pesanan ini sudah berhasil dikonfirmasi sebelumnya.');
  }
}

async function submitPod() {
  const photos = photoPicker.getPhotos();
  if (photos.length === 0) {
    photoPicker.markError(true);
    return Swal.fire('Foto Wajib Diunggah', 'Mohon lampirkan minimal 1 foto surat jalan fisik yang sudah dicap basah customer!', 'warning');
  }
  if (!gpsLat || !gpsLong) {
    return Swal.fire('Lokasi GPS Belum Terbaca', 'Aktifkan GPS HP Anda lalu tekan Cek Ulang sebelum mengirim.', 'warning');
  }

  const confirm = await Swal.fire({
    title: 'Konfirmasi Tiba?',
    text: `Total ${photos.length} foto bukti penerimaan dan lokasi GPS akan dikirim ke kantor PT. KNB.`,
    icon: 'question',
    showCancelButton: true,
    confirmButtonColor: '#16a34a',
    confirmButtonText: 'Ya, Kirim Sekarang',
    cancelButtonText: 'Periksa Lagi'
  });

  if (!confirm.isConfirmed) return;

  const btn = document.getElementById('btnSubmitPod');
  const origHtml = btn.innerHTML;
  setButtonLoading(btn, true, origHtml);

  try {
    const meta = await collectClientMeta();
    await callApi(
      'epod_submit',
      {
        token: TOKEN_POD,
        fotoArray: photos,
        gpsLat,
        gpsLong,
        ipv4: meta.ipv4,
        requestId: currentSubmitReqId
      },
      { authMode: 'none', timeoutMs: 60000 }
    );

    document.getElementById('mainCard').innerHTML = `
      <div style="text-align:center;padding:30px 10px;color:#16a34a;">
        <div style="font-size:52px;margin-bottom:8px;">✅</div>
        <h2 style="color:#1e293b;font-size:18px;">PENGIRIMAN BERHASIL TUNTAS!</h2>
        <p style="font-size:12.5px;color:#64748b;margin-top:8px;line-height:1.5;">
          Terima kasih atas kerja samanya. Bukti ${photos.length} foto surat jalan dan posisi GPS kedatangan telah diterima oleh server kantor <b>PT. Karya Naptha Belide</b>.
        </p>
      </div>`;
  } catch (err) {
    setButtonLoading(btn, false, origHtml);
    if (err.code !== 'APP_OFF') {
      Swal.fire('Gagal Mengirim', err.message, 'error');
    }
  }
}

document.getElementById('btnRecheckGps').addEventListener('click', lockGps);
document.getElementById('btnSubmitPod').addEventListener('click', submitPod);
window.addEventListener('DOMContentLoaded', initEpod);