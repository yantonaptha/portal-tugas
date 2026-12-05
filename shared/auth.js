/**
 * shared/auth.js — Helper Sesi Perangkat (HMAC) & Sesi Layar TV
 */
import { STORAGE_KEYS, getDivisionFolder } from './config.js';
import { callApi, collectClientMeta } from './api.js';

export function getDeviceToken() {
  return localStorage.getItem(STORAGE_KEYS.DEVICE_TOKEN) || '';
}

export function saveDeviceSession(deviceToken, user) {
  localStorage.setItem(STORAGE_KEYS.DEVICE_TOKEN, deviceToken);
  if (user) {
    localStorage.setItem(STORAGE_KEYS.USER_PROFILE, JSON.stringify(user));
  }
}

export function clearDeviceSession() {
  localStorage.removeItem(STORAGE_KEYS.DEVICE_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.USER_PROFILE);
  sessionStorage.removeItem(STORAGE_KEYS.SESSION_ACCESS_LOGGED);
}

export function getTvToken() {
  return localStorage.getItem(STORAGE_KEYS.TV_TOKEN) || '';
}

export function saveTvSession(tvToken, expiresAtMs) {
  localStorage.setItem(STORAGE_KEYS.TV_TOKEN, tvToken);
  if (expiresAtMs) {
    localStorage.setItem(STORAGE_KEYS.TV_EXPIRES_AT, String(expiresAtMs));
  }
}

export function clearTvSession() {
  localStorage.removeItem(STORAGE_KEYS.TV_TOKEN);
  localStorage.removeItem(STORAGE_KEYS.TV_EXPIRES_AT);
  sessionStorage.removeItem(STORAGE_KEYS.SESSION_TV_LOGGED);
}

export function isTvSessionLocallyValid() {
  const token = getTvToken();
  const exp = parseInt(localStorage.getItem(STORAGE_KEYS.TV_EXPIRES_AT) || '0', 10);
  return Boolean(token && exp > Date.now());
}

/**
 * Penjaga akses untuk setiap halaman modul divisi terisolasi.
 * Memverifikasi token perangkat 3 lapis di server & mengarahkan ke folder yang sesuai.
 * @param {string[]} allowedFolders - contoh: ['produksi'] atau ['marketing']
 */
export async function requireDivisionAuth(allowedFolders = []) {
  const token = getDeviceToken();
  if (!token) {
    window.location.replace('../');
    return null;
  }

  const meta = await collectClientMeta();
  const shouldLog = !sessionStorage.getItem(STORAGE_KEYS.SESSION_ACCESS_LOGGED);

  let res;
  try {
    res = await callApi(
      'auth_check_device',
      { deviceToken: token, logAccess: shouldLog, ipv4: meta.ipv4, userAgent: meta.userAgent },
      { authMode: 'none' }
    );
  } catch (err) {
    if (err.code === 'APP_OFF') return null;
    throw err;
  }

  if (!res || res.status !== 'registered' || !res.user) {
    clearDeviceSession();
    if (res && res.message) {
      sessionStorage.setItem('knb_v2_auth_notice', res.message);
    }
    window.location.replace('../');
    return null;
  }

  if (shouldLog) {
    sessionStorage.setItem(STORAGE_KEYS.SESSION_ACCESS_LOGGED, 'true');
  }
  saveDeviceSession(token, res.user);

  const userFolder = getDivisionFolder(res.user.divisi);
  if (allowedFolders.length > 0 && !allowedFolders.includes(userFolder)) {
    window.location.replace(userFolder ? `../${userFolder}/` : '../');
    return null;
  }

  return res.user;
}