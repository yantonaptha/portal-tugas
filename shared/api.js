/**
 * shared/api.js — HTTP Client GAS (POST text/plain Anti-CORS Preflight) & Client Meta
 */
import { API_URL, STORAGE_KEYS } from './config.js';
import { showAppOffOverlay, generateRequestId } from './ui.js';

let cachedClientMeta = null;

export async function collectClientMeta() {
  if (cachedClientMeta && cachedClientMeta.ipv4 !== '-') {
    return cachedClientMeta;
  }

  let ua = navigator.userAgent || 'Browser';
  if (navigator.userAgentData && navigator.userAgentData.getHighEntropyValues) {
    try {
      const hints = await navigator.userAgentData.getHighEntropyValues(['model', 'platform', 'platformVersion']);
      ua = `${hints.model || 'Device'} (${hints.platform || 'OS'} ${hints.platformVersion || ''})`.trim();
    } catch (_) {}
  }

  let ipv4 = '-';
  let lokasi = '';

  const fetchWithTimeout = (url, ms) => {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), ms);
    return fetch(url, { signal: controller.signal }).finally(() => clearTimeout(tid));
  };

  try {
    const [resIpify, resGeo] = await Promise.allSettled([
      fetchWithTimeout('https://api.ipify.org?format=json', 1500).then(r => r.json()),
      fetchWithTimeout('https://ipinfo.io/json', 1500).then(r => r.json())
    ]);

    if (resIpify.status === 'fulfilled' && resIpify.value && resIpify.value.ip) {
      ipv4 = String(resIpify.value.ip).trim();
    }
    if (resGeo.status === 'fulfilled' && resGeo.value) {
      if (ipv4 === '-' && resGeo.value.ip && /^\d{1,3}(\.\d{1,3}){3}$/.test(resGeo.value.ip)) {
        ipv4 = resGeo.value.ip;
      }
      if (resGeo.value.city) {
        lokasi = `[${resGeo.value.city}${resGeo.value.region ? ', ' + resGeo.value.region : ''}] `;
      }
    }
  } catch (_) {}

  cachedClientMeta = { ipv4, userAgent: `${lokasi}${ua}` };
  return cachedClientMeta;
}

/**
 * Memanggil API Google Apps Script tanpa CORS preflight (text/plain;charset=utf-8)
 * @param {string} action
 * @param {object} payload
 * @param {{ authMode?: 'device' | 'tv' | 'none', timeoutMs?: number, includeRequestId?: boolean }} options
 */
export async function callApi(action, payload = {}, options = {}) {
  const authMode = options.authMode || 'device';
  const timeoutMs = options.timeoutMs || 35000;

  const auth = {};
  if (authMode === 'device') {
    const tok = localStorage.getItem(STORAGE_KEYS.DEVICE_TOKEN) || '';
    if (tok) auth.deviceToken = tok;
  } else if (authMode === 'tv') {
    const tvTok = localStorage.getItem(STORAGE_KEYS.TV_TOKEN) || '';
    if (tvTok) auth.tvToken = tvTok;
  }

  const finalPayload = Object.assign({}, payload);
  if (options.includeRequestId && !finalPayload.requestId) {
    finalPayload.requestId = generateRequestId();
  }
  if (!finalPayload.ipv4 && cachedClientMeta && cachedClientMeta.ipv4) {
    finalPayload.ipv4 = cachedClientMeta.ipv4;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(API_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, auth, payload: finalPayload }),
      signal: controller.signal
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new Error('Koneksi ke server melebihi batas waktu. Periksa sinyal internet Anda.');
    }
    throw new Error('Gagal terhubung ke server: ' + (err.message || 'Jaringan terputus.'));
  } finally {
    clearTimeout(timer);
  }

  let json;
  try {
    json = await response.json();
  } catch (_) {
    throw new Error('Respon server tidak valid. Pastikan URL Web App /exec sudah benar.');
  }

  if (json && json.status === 'app_off') {
    showAppOffOverlay(json.message || 'Sistem sedang dinonaktifkan sementara.');
    const e = new Error(json.message || 'Sistem sedang dinonaktifkan.');
    e.code = 'APP_OFF';
    throw e;
  }

  if (json && json.status === 'unauthorized') {
    const e = new Error(json.message || 'Sesi atau perangkat tidak sah.');
    e.code = 'UNAUTHORIZED';
    throw e;
  }

  if (!json || json.status === 'error') {
    const e = new Error((json && json.message) ? json.message : 'Terjadi kesalahan pada server.');
    e.data = json;
    throw e;
  }

  return json;
}