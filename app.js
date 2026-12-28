/**
 * app.js — Gerbang Pairing Perangkat (HMAC-SHA256), Reset OTP & Auto-Router Divisi
 */
import { getDivisionFolder, STORAGE_KEYS } from './shared/config.js';
import { callApi, collectClientMeta } from './shared/api.js';
import { getDeviceToken, saveDeviceSession, clearDeviceSession } from './shared/auth.js';
import { setButtonLoading } from './shared/ui.js';

const loadingEl = document.getElementById('loadingScreen');
const pairingEl = document.getElementById('pairingScreen');
const otpResetEl = document.getElementById('otpResetScreen');

const inputNik = document.getElementById('regNik');
const inputPin = document.getElementById('regPin');
const errNik = document.getElementById('errRegNik');
const errPin = document.getElementById('errRegPin');
const btnSubmit = document.getElementById('btnSubmitPairing');

const otpUserNameEl = document.getElementById('otpUserName');
const otpUserMetaEl = document.getElementById('otpUserMeta');
const otpNoChannelAlertEl = document.getElementById('otpNoChannelAlert');
const otpChannelWrapEl = document.getElementById('otpChannelWrap');
const btnOtpTelegram = document.getElementById('btnOtpTelegram');
const btnOtpEmail = document.getElementById('btnOtpEmail');
const otpTelegramSubEl = document.getElementById('otpTelegramSub');
const otpEmailSubEl = document.getElementById('otpEmailSub');
const otpCooldownHintEl = document.getElementById('otpCooldownHint');

const otpVerifySectionEl = document.getElementById('otpVerifySection');
const otpSentChannelEl = document.getElementById('otpSentChannel');
const otpSentTargetEl = document.getElementById('otpSentTarget');
const otpExpiryTimerEl = document.getElementById('otpExpiryTimer');
const inputOtpCode = document.getElementById('inputOtpCode');
const errOtpCode = document.getElementById('errOtpCode');
const btnVerifyOtp = document.getElementById('btnVerifyOtp');
const btnBackToPairing = document.getElementById('btnBackToPairing');

let pendingResetState = null;
let otpExpiryTimerId = null;
let otpCooldownTimerId = null;
let cooldownUntilMs = 0;

function stopOtpTimers() {
  if (otpExpiryTimerId) {
    clearInterval(otpExpiryTimerId);
    otpExpiryTimerId = null;
  }
  if (otpCooldownTimerId) {
    clearInterval(otpCooldownTimerId);
    otpCooldownTimerId = null;
  }
}

function showPairing(noticeMsg = '') {
  stopOtpTimers();
  pendingResetState = null;
  cooldownUntilMs = 0;

  loadingEl.style.display = 'none';
  otpResetEl.style.display = 'none';
  pairingEl.style.display = 'block';

  if (noticeMsg) {
    Swal.fire('Perhatian', noticeMsg, 'warning');
  }
}

function syncOtpChannelButtons() {
  if (!pendingResetState) return;
  const ch = pendingResetState.otpChannels || {};
  const remCooldown = Math.max(0, Math.ceil((cooldownUntilMs - Date.now()) / 1000));
  const inCooldown = remCooldown > 0;

  btnOtpTelegram.disabled = !ch.telegram || inCooldown;
  btnOtpEmail.disabled = !ch.email || inCooldown;

  btnOtpTelegram.style.opacity = ch.telegram ? (inCooldown ? '0.6' : '1') : '0.45';
  btnOtpEmail.style.opacity = ch.email ? (inCooldown ? '0.6' : '1') : '0.45';

  if (inCooldown) {
    otpCooldownHintEl.style.display = 'block';
    otpCooldownHintEl.textContent = `⏳ Kirim ulang OTP tersedia dalam ${remCooldown} detik`;
  } else {
    otpCooldownHintEl.style.display = 'none';
    otpCooldownHintEl.textContent = '';
  }
}

function startCooldownTimer(untilMs) {
  if (otpCooldownTimerId) clearInterval(otpCooldownTimerId);
  cooldownUntilMs = untilMs;
  syncOtpChannelButtons();

  otpCooldownTimerId = setInterval(() => {
    if (Date.now() >= cooldownUntilMs) {
      clearInterval(otpCooldownTimerId);
      otpCooldownTimerId = null;
      cooldownUntilMs = 0;
    }
    syncOtpChannelButtons();
  }, 1000);
}

function startExpiryTimer(expiresAtMs) {
  if (otpExpiryTimerId) clearInterval(otpExpiryTimerId);

  const renderTick = () => {
    const remSec = Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
    if (remSec <= 0) {
      otpExpiryTimerEl.textContent = '⏰ Kode OTP kedaluwarsa. Silakan kirim ulang OTP.';
      otpExpiryTimerEl.style.color = '#dc2626';
      clearInterval(otpExpiryTimerId);
      otpExpiryTimerId = null;
      return;
    }
    const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
    const ss = String(remSec % 60).padStart(2, '0');
    otpExpiryTimerEl.textContent = `⏳ Berlaku: ${mm}:${ss}`;
    otpExpiryTimerEl.style.color = '#0284c7';
  };

  renderTick();
  otpExpiryTimerId = setInterval(renderTick, 1000);
}

function showOtpResetScreen(nik, pin, lockedRes) {
  stopOtpTimers();
  cooldownUntilMs = 0;

  const ch = lockedRes.otpChannels || {};
  pendingResetState = { nik, pin, otpChannels: ch };

  otpUserNameEl.textContent = lockedRes.nama || nik;
  otpUserMetaEl.textContent = `${nik} • ${lockedRes.divisi || '-'}`;

  otpTelegramSubEl.textContent = ch.telegram ? (ch.telegramMasked || 'Terhubung') : 'Belum terdaftar';
  otpEmailSubEl.textContent = ch.email ? (ch.emailMasked || 'Terdaftar') : 'Belum terdaftar';

  const hasAnyChannel = Boolean(ch.telegram || ch.email);
  otpNoChannelAlertEl.style.display = hasAnyChannel ? 'none' : 'block';
  otpChannelWrapEl.style.display = hasAnyChannel ? 'block' : 'none';

  otpVerifySectionEl.style.display = 'none';
  inputOtpCode.value = '';
  inputOtpCode.classList.remove('input-error');
  errOtpCode.style.display = 'none';
  otpCooldownHintEl.style.display = 'none';

  syncOtpChannelButtons();

  loadingEl.style.display = 'none';
  pairingEl.style.display = 'none';
  otpResetEl.style.display = 'block';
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

    if (res && res.status === 'device_locked') {
      setButtonLoading(btnSubmit, false, origHtml);
      showOtpResetScreen(nik, pin, res);
      return;
    }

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

async function handleRequestOtp(channel) {
  if (!pendingResetState) return;
  const activeBtn = channel === 'TELEGRAM' ? btnOtpTelegram : btnOtpEmail;
  const otherBtn = channel === 'TELEGRAM' ? btnOtpEmail : btnOtpTelegram;
  const origHtml = activeBtn.innerHTML;

  setButtonLoading(activeBtn, true, origHtml);
  otherBtn.disabled = true;

  try {
    const meta = await collectClientMeta();
    const res = await callApi(
      'auth_request_device_reset_otp',
      {
        nik: pendingResetState.nik,
        pin: pendingResetState.pin,
        channel,
        ipv4: meta.ipv4,
        userAgent: meta.userAgent
      },
      { authMode: 'none' }
    );

    otpSentChannelEl.textContent = res.channel === 'TELEGRAM' ? 'Telegram' : 'Email';
    otpSentTargetEl.textContent = res.maskedTarget || '-';
    otpVerifySectionEl.style.display = 'block';
    inputOtpCode.value = '';
    inputOtpCode.classList.remove('input-error');
    errOtpCode.style.display = 'none';

    const expMs = res.expiresAtMs || (Date.now() + (res.ttlSec || 300) * 1000);
    const cdMs = Date.now() + (res.cooldownSec || 60) * 1000;
    startExpiryTimer(expMs);
    startCooldownTimer(cdMs);

    inputOtpCode.focus();
  } catch (err) {
    if (err.code !== 'APP_OFF') {
      await Swal.fire({ icon: 'error', title: 'Gagal Kirim OTP', text: err.message });
      if (err.message && err.message.includes('dikunci')) {
        showPairing();
        return;
      }
    }
  } finally {
    activeBtn.innerHTML = origHtml;
    syncOtpChannelButtons();
  }
}

async function handleVerifyOtp() {
  if (!pendingResetState) return;
  const otp = inputOtpCode.value.replace(/\D/g, '').trim();

  if (!/^\d{6}$/.test(otp)) {
    inputOtpCode.classList.add('input-error');
    errOtpCode.style.display = 'block';
    inputOtpCode.focus();
    return;
  }

  const origHtml = btnVerifyOtp.innerHTML;
  setButtonLoading(btnVerifyOtp, true, origHtml);

  try {
    const meta = await collectClientMeta();
    const res = await callApi(
      'auth_verify_device_reset_otp',
      {
        nik: pendingResetState.nik,
        pin: pendingResetState.pin,
        otp,
        ipv4: meta.ipv4,
        userAgent: meta.userAgent
      },
      { authMode: 'none' }
    );

    stopOtpTimers();
    pendingResetState = null;

    saveDeviceSession(res.deviceToken, res.user);
    sessionStorage.setItem(STORAGE_KEYS.SESSION_ACCESS_LOGGED, 'true');

    await Swal.fire({
      icon: 'success',
      title: 'Perangkat Berhasil Direset!',
      text: `Terhubung sebagai: ${res.user.nama} (${res.user.divisi})`,
      timer: 1500,
      showConfirmButton: false
    });
    redirectToDivision(res.user.divisi);
  } catch (err) {
    setButtonLoading(btnVerifyOtp, false, origHtml);
    inputOtpCode.value = '';

    if (err.code !== 'APP_OFF') {
      await Swal.fire({ icon: 'error', title: 'Verifikasi OTP Gagal', text: err.message });
      if (err.message && err.message.includes('dikunci')) {
        showPairing();
        return;
      }
      inputOtpCode.focus();
    }
  }
}

inputNik.addEventListener('input', () => { inputNik.classList.remove('input-error'); errNik.style.display = 'none'; });
inputPin.addEventListener('input', () => { inputPin.classList.remove('input-error'); errPin.style.display = 'none'; });
inputPin.addEventListener('keydown', (e) => { if (e.key === 'Enter') handlePairingSubmit(); });
btnSubmit.addEventListener('click', handlePairingSubmit);

btnOtpTelegram.addEventListener('click', () => handleRequestOtp('TELEGRAM'));
btnOtpEmail.addEventListener('click', () => handleRequestOtp('EMAIL'));
btnVerifyOtp.addEventListener('click', handleVerifyOtp);
btnBackToPairing.addEventListener('click', () => showPairing());

inputOtpCode.addEventListener('input', () => {
  inputOtpCode.value = inputOtpCode.value.replace(/\D/g, '').slice(0, 6);
  inputOtpCode.classList.remove('input-error');
  errOtpCode.style.display = 'none';
});
inputOtpCode.addEventListener('keydown', (e) => { if (e.key === 'Enter') handleVerifyOtp(); });

window.addEventListener('DOMContentLoaded', initGateway);
