/**
 * shared/config.js — Konfigurasi Tunggal Endpoint API & Storage Keys
 */
export const API_URL = 'https://script.google.com/macros/s/AKfycbyrHjtwo900NwYy3HmqkIyedLRw_WVHBzokSHRldpBfJFEoP_ZRLP_5J0I-LVB7lAfg/exec';

export const STORAGE_KEYS = Object.freeze({
  DEVICE_TOKEN: 'knb_v2_device_token',
  USER_PROFILE: 'knb_v2_user_profile',
  TV_TOKEN: 'knb_v2_tv_token',
  TV_EXPIRES_AT: 'knb_v2_tv_expires_at',
  SESSION_ACCESS_LOGGED: 'knb_v2_access_logged',
  SESSION_TV_LOGGED: 'knb_v2_tv_logged'
});

export const DIVISION_ROUTES = Object.freeze({
  MARKETING: 'marketing',
  MANAGEMENT: 'marketing',
  ADMIN: 'marketing',
  PRODUKSI: 'produksi',
  QC: 'qc',
  'STOK & DELIVERY': 'gudang',
  GUDANG: 'gudang',
  'SOPIR INTERNAL': 'sopir',
  MAINTENANCE: 'maintenance'
});

export function getDivisionFolder(divisi) {
  const key = String(divisi || '').trim().toUpperCase();
  return DIVISION_ROUTES[key] || '';
}
