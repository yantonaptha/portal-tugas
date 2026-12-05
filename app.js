/**
 * app.js — Gerbang Pairing Perangkat (HMAC-SHA256) & Auto-Router ke Modul Divisi
 */
import { getDivisionFolder, STORAGE_KEYS } from './shared/config.js';
import { callApi, collectClientMeta } from './shared/api.js';
import { getDeviceToken, saveDeviceSession, clearDeviceSession } from './shared/auth.js';
import { setButtonLoading } from './shared/ui.js';

const loadingEl = document.getElementById('loadingScreen');
const pairingEl = document.getElementById('pairingScreen');
const inputNik = document.getElementById('regNik');
const inputPin = document.getElementById('regPin');
const errNik = document.getElementById('errRegNik');
const errPin = document.getElementById('errRegPin');
const btnSubmit = document.getElementById('btnSubmitPairing');

function showPairing(noticeMsg = '') {
  loadingEl.style.display = 'none';
  pairingEl.style.display = 'block';
  if (noticeMsg) {
    Swal.fire('Perhatian', noticeMsg, 'warning');
  }
}

function redirectToDivision(divisi) {
  const folder = getDivisionFolder(divisi);
  if (!folder) {
    showPairing(`Modul untuk divisi "${divisi}" belum tersedia.`);
    return;
  }
  window.location.replace(`./${folder}/`);
}

async function initGateway() {
  // 1. Kompatibilitas link e-POD lama (?driverPod=... -> ./epod/?token=...)
  const params = new URLSearchParams(window.location.search);
  const legacyPod = params.get('driverPod') || params.get('token');
  if (legacyPod) {
    window.location.replace(`./epod/?token=${encodeURIComponent(legacyPod)}`);
    return;
  }

  // Prefetch IPv4 & info perangkat
  collectClientMeta();

  const savedNotice = sessionStorage.getItem('knb_v2_auth_notice') || '';
  if (savedNotice) sessionStorage.removeItem('knb_v2_auth_notice');

  const savedToken = getDeviceToken();
  if (!savedToken) {
    showPairing(savedNotice);
    return;
  }

  try {
    const meta = await collectClientMeta();
    const res = await callApi(
      'auth_check_device',
      { deviceToken: savedToken, logAccess: false, ipv4: meta.ipv4, userAgent: meta.userAgent },
      { authMode: 'none' }
    );

    if (res && res.status === 'registered' && res.user) {
      saveDeviceSession(savedToken, res.user);
      redirectToDivision(res.user.divisi);
    } else {
      clearDeviceSession();
      showPairing((res && res.message) || savedNotice);
    }
  } catch (err) {
    if (err.code === 'APP_OFF') return;
    showPairing(err.message);
  }
}

async function handlePairingSubmit() {
  const nik = inputNik.value.trim().toUpperCase();
  const pin = inputPin.value.trim();

  let hasErr = false;
  if (!nik) { inputNik.classList.add('input-error'); errNik.style.display = 'block'; hasErr = true; }
  if (!pin) { inputPin.classList.add('input-error'); errPin.style.display = 'block'; hasErr = true; }
  if (hasErr) return;

  const origHtml = btnSubmit.innerHTML;
  setButtonLoading(btnSubmit, true, origHtml);

  try {
    const meta = await collectClientMeta();
    const res = await callApi(
      'auth_register_device',
      { nik, pin, ipv4: meta.ipv4, userAgent: meta.userAgent },
      { authMode: 'none' }
    );

    saveDeviceSession(res.deviceToken, res.user);
    sessionStorage.setItem(STORAGE_KEYS.SESSION_ACCESS_LOGGED, 'true');

    await Swal.fire({
      icon: 'success',
      title: 'Perangkat Terdaftar!',
      text: `Terhubung sebagai: ${res.user.nama} (${res.user.divisi})`,
      timer: 1400,
      showConfirmButton: false
    });
    redirectToDivision(res.user.divisi);
  } catch (err) {
    setButtonLoading(btnSubmit, false, origHtml);
    if (err.code !== 'APP_OFF') {
      Swal.fire({ icon: 'error', title: 'Gagal Aktivasi', text: err.message });
    }
  }
}

inputNik.addEventListener('input', () => { inputNik.classList.remove('input-error'); errNik.style.display = 'none'; });
inputPin.addEventListener('input', () => { inputPin.classList.remove('input-error'); errPin.style.display = 'none'; });
inputPin.addEventListener('keydown', (e) => { if (e.key === 'Enter') handlePairingSubmit(); });
btnSubmit.addEventListener('click', handlePairingSubmit);

window.addEventListener('DOMContentLoaded', initGateway);