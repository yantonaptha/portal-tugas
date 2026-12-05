/**
 * shared/ui.js — Utilitas UI Murni (Sanitasi XSS, Format Tanggal, Clipboard, Kill Switch)
 */
export function escapeHtml(str) {
  return String(str === null || str === undefined ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeUrl(url) {
  const s = String(url || '').trim();
  return (s.startsWith('https://') || s.startsWith('http://')) ? s : '#';
}

export function generateRequestId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `REQ-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function formatHariTgl(val) {
  if (!val || val === '-' || val === '') return '-';
  const str = String(val).trim();
  const parts = str.split('/');
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    const y = parseInt(parts[2], 10);
    const dt = new Date(y, m, d);
    if (!isNaN(dt.getTime())) {
      const hariArr = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
      return `${hariArr[dt.getDay()]}, ${parts[0]}/${parts[1]}/${parts[2]}`;
    }
  }
  return str;
}

export function priorityBadgeHtml(prioritas) {
  const p = parseInt(prioritas, 10) || 3;
  if (p === 1) return '<span class="badge-danger">P-1 URGENT</span>';
  if (p === 2) return '<span class="badge-warning">P-2 PENTING</span>';
  return '<span class="badge-success">P-3 NORMAL</span>';
}

export function typeBadgeHtml(namaJenis, warnaBadge = '#0284c7', icon = '') {
  const bg = /^#[0-9a-fA-F]{3,8}$/.test(String(warnaBadge || '')) ? warnaBadge : '#0284c7';
  const isLight = bg.toLowerCase() === '#facc15' || bg.toLowerCase() === '#fde047';
  const fg = isLight ? '#0f172a' : '#ffffff';
  const prefix = icon ? `${escapeHtml(icon)} ` : '';
  return `<span class="badge-type-dyn" style="background:${bg};color:${fg};">${prefix}${escapeHtml(namaJenis || 'Produksi')}</span>`;
}

export function setButtonLoading(btn, isLoading, originalHtml) {
  if (!btn) return;
  if (isLoading) {
    btn.disabled = true;
    btn.innerHTML = '<span class="btn-spinner"></span> Memproses...';
  } else {
    btn.disabled = false;
    btn.innerHTML = originalHtml;
  }
}

export async function copyTextToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  document.execCommand('copy');
  document.body.removeChild(ta);
  return true;
}

export function showAppOffOverlay(reason) {
  let overlay = document.getElementById('knbAppOffOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'knbAppOffOverlay';
    overlay.style.cssText =
      'position:fixed;inset:0;background:#0f172a;color:#f8fafc;z-index:99999;' +
      'display:flex;justify-content:center;align-items:center;padding:24px;text-align:center;';
    document.body.appendChild(overlay);
    setInterval(() => window.location.reload(), 10000);
  }
  overlay.innerHTML = `
    <div style="max-width:540px;width:100%;">
      <div style="font-size:48px;margin-bottom:10px;">🔴</div>
      <h1 style="font-size:26px;font-weight:900;color:#ef4444;letter-spacing:1px;margin-bottom:14px;">SISTEM DINONAKTIFKAN</h1>
      <p style="font-size:15px;color:#cbd5e1;line-height:1.6;">${escapeHtml(reason || 'Sedang dalam pemeliharaan sistem.')}</p>
      <p style="font-size:11px;color:#64748b;margin-top:18px;">Halaman memeriksa otomatis setiap 10 detik...</p>
    </div>`;
}