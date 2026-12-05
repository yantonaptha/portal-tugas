/**
 * shared/photo.js — Kompresi Foto Canvas & Pengelola Grid Multi-Foto (Maks 8 Foto)
 */
export function compressImageFile(file, maxWidth = 1200, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung browser.'));
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          let width = img.width;
          let height = img.height;
          if (width > maxWidth) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          }
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        } catch (err) {
          reject(err);
        }
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Pengelola reusable untuk input multi-foto + preview grid
 */
export function createPhotoPicker({ inputEl, btnPilihEl, gridEl, countEl, areaEl, errEl, maxPhotos = 8 }) {
  let photos = [];

  function render() {
    if (gridEl) {
      gridEl.innerHTML = '';
      photos.forEach((b64, idx) => {
        const box = document.createElement('div');
        box.className = 'knb-photo-thumb';

        const img = document.createElement('img');
        img.src = b64;
        img.alt = `Foto ${idx + 1}`;

        const btnRem = document.createElement('button');
        btnRem.type = 'button';
        btnRem.className = 'knb-photo-remove';
        btnRem.textContent = '✖';
        btnRem.addEventListener('click', () => {
          photos.splice(idx, 1);
          render();
        });

        box.appendChild(img);
        box.appendChild(btnRem);

        if (idx === 0) {
          const badge = document.createElement('div');
          badge.className = 'knb-photo-utama';
          badge.textContent = 'UTAMA';
          box.appendChild(badge);
        }

        gridEl.appendChild(box);
      });
    }

    if (countEl) countEl.textContent = `(${photos.length}/${maxPhotos} Foto)`;
    if (btnPilihEl) btnPilihEl.style.display = photos.length >= maxPhotos ? 'none' : 'block';

    if (photos.length > 0) {
      if (areaEl) areaEl.classList.remove('photo-area-error');
      if (errEl) errEl.style.display = 'none';
    }
  }

  if (btnPilihEl && inputEl) {
    btnPilihEl.addEventListener('click', () => inputEl.click());
  }

  if (inputEl) {
    inputEl.addEventListener('change', async () => {
      if (!inputEl.files || inputEl.files.length === 0) return;
      const files = Array.from(inputEl.files);

      if (photos.length + files.length > maxPhotos) {
        if (window.Swal) {
          window.Swal.fire({
            icon: 'warning',
            title: 'Batas Foto',
            text: `Maksimal ${maxPhotos} foto. Anda sudah memilih ${photos.length} foto.`
          });
        }
        inputEl.value = '';
        return;
      }

      if (window.Swal) {
        window.Swal.fire({
          title: 'Mengompres Foto...',
          allowOutsideClick: false,
          didOpen: () => window.Swal.showLoading()
        });
      }

      try {
        for (const f of files) {
          if (photos.length < maxPhotos) {
            const b64 = await compressImageFile(f, 1200, 0.75);
            photos.push(b64);
          }
        }
        if (window.Swal) window.Swal.close();
      } catch (err) {
        if (window.Swal) {
          window.Swal.fire({ icon: 'error', title: 'Gagal Proses Foto', text: err.message });
        }
      }

      inputEl.value = '';
      render();
    });
  }

  render();

  return {
    getPhotos: () => photos.slice(),
    count: () => photos.length,
    clear: () => {
      photos = [];
      if (inputEl) inputEl.value = '';
      if (areaEl) areaEl.classList.remove('photo-area-error');
      if (errEl) errEl.style.display = 'none';
      render();
    },
    markError: (isErr) => {
      if (areaEl) areaEl.classList.toggle('photo-area-error', isErr);
      if (errEl) errEl.style.display = isErr ? 'block' : 'none';
    }
  };
}