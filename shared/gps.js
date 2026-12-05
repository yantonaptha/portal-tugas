/**
 * shared/gps.js — Utilitas Penguncian Titik Koordinat GPS Browser
 */
export function acquireGps(options = {}) {
  const timeoutMs = options.timeoutMs || 12000;
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Browser tidak mendukung GPS.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude.toFixed(6);
        const long = pos.coords.longitude.toFixed(6);
        resolve({
          lat,
          long,
          coord: `${lat}, ${long}`,
          accuracy: Math.round(pos.coords.accuracy || 0)
        });
      },
      (err) => {
        let msg = 'GPS belum aktif atau izin lokasi ditolak.';
        if (err && err.code === 1) msg = 'Izin lokasi ditolak. Aktifkan izin lokasi browser lalu klik Cek Ulang.';
        else if (err && err.code === 3) msg = 'Waktu pencarian satelit GPS habis. Coba pindah ke area terbuka lalu Cek Ulang.';
        reject(new Error(msg));
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 }
    );
  });
}