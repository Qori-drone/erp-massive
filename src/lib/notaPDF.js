// Dipulihkan dari bundle JS yang sudah live di erp.massiveindonesia.com (situs
// production belum sempat terdampak oleh masalah penimpaan file yang terjadi
// di sesi ini), karena versi lokal sempat tertimpa & tidak pernah ter-commit
// ke git. Struktur & isi di bawah ini sudah dicocokkan persis dengan yang
// berjalan di production, ditambah 1 perbaikan: ukuran logo BTM diperbesar
// (logo BTM persegi jadi kekecilan kalau disamakan tinggi dengan logo QT yang
// bentuknya lebar).

let cachedHtml2CanvasPromise = null

// Data lama belum punya field `sapaan` terpisah — kata sapaannya kadang masih
// nempel di depan nama pelanggan (mis. "Pak Budi"). Kalau field sapaan kosong,
// deteksi dari kata pertama nama & pakai itu sebagai sapaan yang ditampilkan
// (walau jadinya sementara dobel "Pak Pak Budi" — nama pelanggan itu sendiri
// belum dibersihkan, itu migrasi data terpisah yang belum dilakukan di sini).
const ALIAS_SAPAAN = {
  bapak: 'Pak', pak: 'Pak', ibu: 'Bu', bu: 'Bu',
  mas: 'Mas', mbak: 'Mbak', kak: 'Kak',
  tuan: 'Tuan', nyonya: 'Nyonya', tn: 'Tuan', ny: 'Nyonya',
}
export const namaDenganSapaan = (sapaanTersimpan, nama) => {
  if (sapaanTersimpan) return `${sapaanTersimpan} ${nama || ''}`.trim()
  const kataPertama = (nama || '').trim().split(/\s+/)[0]?.toLowerCase().replace(/\.$/, '')
  const sapaanTerdeteksi = kataPertama && ALIAS_SAPAAN[kataPertama]
  return `${sapaanTerdeteksi || 'Kak'} ${nama || ''}`.trim()
}

export const NOTA_CSS = `
  #nota-cetak-area, #nota-cetak-area * { box-sizing: border-box; }
  #nota-cetak-area {
    font-family: 'Courier New', Courier, monospace;
    font-size: 11px;
    color: #000;
    background: white;
    width: 72mm;
    padding: 3mm 2mm;
  }
  #nota-cetak-area .center { text-align: center; }
  #nota-cetak-area .bold { font-weight: bold; }
  #nota-cetak-area .logo { text-align: center; margin-bottom: 4px; }
  #nota-cetak-area .logo img { display: block; height: 46px; object-fit: contain; margin: 0 auto; }
  #nota-cetak-area .logo-besar img { height: 52px; }
  #nota-cetak-area .garis { text-align: center; margin: 3px 0; font-size: 10px; }
  #nota-cetak-area .judul {
    text-align: center; font-weight: bold;
    font-size: 11px; margin: 2px 0;
    text-transform: uppercase; letter-spacing: 1px;
  }
  #nota-cetak-area .alamat { text-align: center; font-size: 9px; margin: 1px 0; }
  #nota-cetak-area .info-row {
    display: flex; justify-content: space-between;
    font-size: 10px; margin: 2px 0;
  }
  #nota-cetak-area .info-row .v { font-weight: bold; text-align: right; max-width: 55%; }
  #nota-cetak-area .info-block { font-size: 10px; margin: 2px 0; }
  #nota-cetak-area .info-block .label { }
  #nota-cetak-area .info-block .value { font-weight: bold; margin-top: 1px; word-break: break-word; }
  #nota-cetak-area .kode-service {
    text-align: center; font-weight: bold;
    font-size: 13px; margin: 3px 0; letter-spacing: 1px;
  }
  #nota-cetak-area .tbl-header {
    display: flex; justify-content: space-between;
    font-weight: bold; font-size: 10px; margin: 1px 0;
  }
  #nota-cetak-area .item { margin: 0 0 4px; font-size: 10px; }
  #nota-cetak-area .item-nama {
    display: flex; justify-content: space-between; align-items: baseline;
    font-weight: bold; margin-bottom: 1px;
  }
  #nota-cetak-area .item-nama .nm { word-break: break-word; }
  #nota-cetak-area .item-nama .hg { white-space: nowrap; padding-left: 2mm; }
  #nota-cetak-area .item-sub { font-size: 9px; padding-left: 2mm; margin-bottom: 1px; word-break: break-word; }
  #nota-cetak-area .total-row {
    display: flex; justify-content: space-between;
    font-size: 10px; margin: 2px 0;
  }
  #nota-cetak-area .total-row.grand { font-size: 12px; font-weight: bold; }
  #nota-cetak-area .diskon-note { font-size: 8.5px; color: #333; margin: 0 0 3px; }
  #nota-cetak-area .status {
    text-align: center; font-weight: bold;
    font-size: 13px; margin: 3px 0; letter-spacing: 2px;
  }
  #nota-cetak-area .garansi-title { font-weight: bold; font-size: 10px; margin: 1px 0; }
  #nota-cetak-area .garansi-item { font-size: 9.5px; margin: 1px 0; }
  #nota-cetak-area .garansi-note { font-size: 8.5px; margin-top: 2px; }
  #nota-cetak-area .qr-wrap { text-align: center; margin: 6px 0 2px; }
  #nota-cetak-area .qr-wrap img { display: block; width: 90px; height: 90px; margin: 0 auto; }
  #nota-cetak-area .qr-label { text-align: center; font-size: 8.5px; margin-top: 2px; }
  #nota-cetak-area .footer { text-align: center; font-size: 9px; margin-top: 2px; }
`

// Logo QT bentuknya lebar (rasio 3:1) jadi pas dengan tinggi 36px, tapi logo
// BTM bentuknya persegi (3000x3000) — kalau dipaksa tinggi sama, lebarnya ikut
// kecil dan tulisannya tidak kebaca. Logo BTM diberi kelas ukuran sendiri yang
// lebih besar (hanya toko BTM, logo QT tidak berubah).
const logoClassUntuk = (kodeToko) => (kodeToko === 'QT' ? 'logo' : 'logo logo-besar')

export function bangunHtmlNota(trx, pekerjaan, toko) {
  const tgl = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  const totalBiaya = pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0)
  const diskon = trx.diskon || 0
  const biayaAkhir = Math.max(totalBiaya - diskon, 0)
  const sisa = biayaAkhir - ((trx.bayarCash || 0) + (trx.nominalTF || 0))
  const adaGaransi = pekerjaan.filter((p) => p.garansi)
  const logoSrc = trx.kodeToko === 'QT' ? '/logo-qt.png' : '/logo-btm.png'
  const logoClass = logoClassUntuk(trx.kodeToko)
  const alamat = toko?.alamat || ''
  const noWa = toko?.wa || ''
  const linkCek = `https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(linkCek)}`
  const garis = '--------------------------------'
  const garisTbl = '================================'

  // Dukung data pembayaran format baru (array pembayaranSlot, tiap slot punya
  // tanggal sendiri) maupun format lama (bayarCash/nominalTF satu tanggalBayar
  // untuk semuanya), supaya nota tetap tampil benar untuk transaksi lama.
  const daftarPembayaran = (Array.isArray(trx.pembayaranSlot) && trx.pembayaranSlot.length > 0
    ? trx.pembayaranSlot
        .filter((s) => (s?.nominal || 0) > 0)
        .map((s) => ({ nominal: s.nominal, via: s.via || '-', tanggal: s.tanggal || '' }))
    : [
        trx.bayarCash > 0 ? { nominal: trx.bayarCash, via: 'Cash', tanggal: trx.tanggalBayar || '' } : null,
        trx.nominalTF > 0 ? { nominal: trx.nominalTF, via: trx.bayarVia || 'TF', tanggal: trx.tanggalBayar || '' } : null,
      ].filter(Boolean))

  return `
    <div class="${logoClass}"><img src="${logoSrc}" alt="Logo" crossorigin="anonymous" /></div>
    ${alamat ? `<div class="alamat">${alamat}</div>` : ''}
    ${noWa ? `<div class="alamat bold">WA: ${noWa}</div>` : ''}

    <div class="garis">${garisTbl}</div>
    <div class="judul">Nota Service</div>
    <div class="garis">${garis}</div>

    <div class="kode-service">${trx.kodeService}</div>
    <div class="alamat">${tgl}</div>

    <div class="garis">${garis}</div>

    <div class="info-row"><span>Pelanggan</span><span class="v">${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)}</span></div>
    <div class="info-row"><span>Perangkat</span><span class="v">${trx.merk}</span></div>
    <div class="info-block"><div class="label">Keluhan</div><div class="value">${trx.kerusakan}</div></div>
    ${trx.kelengkapan ? `<div class="info-block"><div class="label">Kelengkapan</div><div class="value">${trx.kelengkapan}</div></div>` : ''}
    <div class="info-row"><span>Tgl Masuk</span><span class="v">${trx.tanggalMasuk}</span></div>
    ${trx.tanggalDiambil ? `<div class="info-row"><span>Tgl Selesai</span><span class="v">${trx.tanggalDiambil}</span></div>` : ''}

    <div class="garis">${garis}</div>

    <div class="tbl-header"><span>Pekerjaan</span><span>Harga</span></div>
    <div class="garis">${garis}</div>

    ${pekerjaan.map((p, i) => `
      <div class="item">
        <div class="item-nama"><span class="nm">${i + 1}. ${p.subKategori || p.kategori}</span><span class="hg">Rp ${(p.biayaDeal || 0).toLocaleString('id-ID')}</span></div>
        ${p.rincian ? `<div class="item-sub">${p.rincian}</div>` : ''}
        ${p.garansi ? `<div class="item-sub">Garansi: ${p.garansi}</div>` : ''}
      </div>
    `).join('')}

    <div class="garis">${garis}</div>

    <div class="total-row"><span>Subtotal</span><span>Rp ${totalBiaya.toLocaleString('id-ID')}</span></div>
    ${diskon > 0 ? `
    <div class="total-row"><span>Diskon</span><span>- Rp ${diskon.toLocaleString('id-ID')}</span></div>
    ${trx.alasanDiskon ? `<div class="diskon-note">${trx.alasanDiskon}</div>` : ''}
    ` : ''}

    <div class="garis">${garisTbl}</div>
    <div class="total-row grand"><span>BIAYA AKHIR</span><span>Rp ${biayaAkhir.toLocaleString('id-ID')}</span></div>
    <div class="garis">${garisTbl}</div>

    ${daftarPembayaran.length > 0 ? `
    <div class="garansi-title">PEMBAYARAN:</div>
    ${daftarPembayaran.map((s, i) => {
      const label = daftarPembayaran.length > 1 ? `Payment ${i + 1}` : 'Payment'
      const ket = [s.via, s.tanggal].filter(Boolean).join(', ')
      return `
      <div class="total-row"><span>${label}</span><span>Rp ${s.nominal.toLocaleString('id-ID')}</span></div>
      ${ket ? `<div class="diskon-note">${ket}</div>` : ''}
      `
    }).join('')}
    <div class="garis">${garis}</div>
    ` : ''}

    ${trx.bonusNominal > 0 ? `
    <div class="total-row"><span>Kembalian yang Didonasikan</span><span>Rp ${trx.bonusNominal.toLocaleString('id-ID')}</span></div>
    <div class="diskon-note">${trx.bonusAlasan || 'Untuk beasiswa kursus & pendidikan tim kami. Terima kasih!'}</div>
    <div class="garis">${garis}</div>
    ` : ''}

    <div class="status">${sisa <= 0 ? '** LUNAS **' : `SISA: Rp ${sisa.toLocaleString('id-ID')}`}</div>

    ${adaGaransi.length > 0 ? `
    <div class="garis">${garis}</div>
    <div class="garansi-title">KETENTUAN GARANSI:</div>
    ${adaGaransi.map((p) => `
      <div class="garansi-item">* ${p.subKategori || p.kategori}: ${p.garansi}</div>
    `).join('')}
    <div class="garansi-note">Tidak berlaku jika terjadi kerusakan fisik baru, terkena air, atau dibongkar pihak lain.</div>
    ` : ''}

    <div class="garis">${garis}</div>
    <div class="qr-wrap">
      <img src="${qrUrl}" alt="QR" crossorigin="anonymous" />
    </div>
    <div class="qr-label">Scan untuk cek status service</div>

    <div class="garis">${garisTbl}</div>
    <div class="footer">Terima kasih atas kepercayaan Anda</div>
    <div class="footer">Simpan nota ini sebagai bukti service</div>
    <br/>
  `
}

export function siapkanPesanNotaWA(trx, toko) {
  const noHpPelanggan = trx.noHp.startsWith('0') ? '62' + trx.noHp.slice(1) : trx.noHp
  const baris = [
    `Halo ${namaDenganSapaan(trx.sapaan, trx.namaPelanggan)},😊`,
    '',
    `Perangkat Kakak ${trx.merk} dengan kode service ${trx.kodeService} telah selesai nih. Rinciannya sudah tertera di nota yg kami lampirkan ini ya Kak 📋`,
    '',
    `Jika ada yg kurang berkenan, harap langsung beritau kami di toko atau lewat WA ini ya Kak supaya segera Kami proses. Dan jika Kakak puas dengan apa yg kami lakukan, bantu kami dengan cara kasih ulasan dan rating bintang 5 ⭐⭐⭐⭐⭐ di Google Maps. Dukungan Kakak luar biasa penting bagi kami. 😊`,
  ]
  if (toko?.gmaps) baris.push('', toko.gmaps)
  baris.push('', `Terima kasih banyak sudah mempercayakan perangkatnya kepada kami 🙏🏻😇`)
  const pesan = baris.join('\n')
  const link = `https://wa.me/${noHpPelanggan}?text=${encodeURIComponent(pesan)}`
  return { noHpPelanggan, pesan, link }
}

// Ubah gambar (elemen <img> logo) jadi grayscale secara manual di pixel-level —
// html2canvas tidak membaca CSS filter, jadi grayscale-nya diproses langsung ke
// pixel gambarnya sebelum di-capture.
export function grayscaleLogoEl(imgEl) {
  return new Promise((resolve) => {
    if (!imgEl) { resolve(); return }
    const proses = () => {
      try {
        const c = document.createElement('canvas')
        c.width = imgEl.naturalWidth
        c.height = imgEl.naturalHeight
        const ctx = c.getContext('2d')
        ctx.drawImage(imgEl, 0, 0)
        const data = ctx.getImageData(0, 0, c.width, c.height)
        const d = data.data
        for (let i = 0; i < d.length; i += 4) {
          const abu = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
          d[i] = d[i + 1] = d[i + 2] = abu
        }
        ctx.putImageData(data, 0, 0)
        imgEl.src = c.toDataURL('image/png')
      } catch (e) {
        // Gagal (mis. CORS) — biarkan logo asli.
      }
      resolve()
    }
    if (imgEl.complete) proses()
    else { imgEl.onload = proses; imgEl.onerror = () => resolve() }
  })
}

// Muat library html2canvas dari CDN (kalau belum ada), lalu kembalikan fungsi
// html2canvas siap pakai. Di-cache supaya tidak muat ulang script berkali-kali.
export function muatHtml2Canvas() {
  if (window.html2canvas) return Promise.resolve(window.html2canvas)
  if (!cachedHtml2CanvasPromise) {
    cachedHtml2CanvasPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
      script.onload = () => resolve(window.html2canvas)
      script.onerror = () => { cachedHtml2CanvasPromise = null; reject(new Error('Gagal memuat html2canvas')) }
      document.head.appendChild(script)
    })
  }
  return cachedHtml2CanvasPromise
}

// Cetak gambar nota (data URL PNG hasil html2canvas) lewat iframe tersembunyi,
// supaya tidak perlu buka tab/jendela baru dan tidak ikut mencetak halaman utama.
export function cetakGambarViaIframe(gambarUrl, tinggiMm) {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const bersihkan = () => { iframe.parentNode && iframe.parentNode.removeChild(iframe) }
  const ukuranHalaman = tinggiMm ? `72mm ${tinggiMm.toFixed(2)}mm` : '80mm auto'

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" />
    <title>Cetak Nota</title>
    <style>
      * { margin: 0; padding: 0; box-sizing: border-box; }
      html, body { width: 72mm; }
      body { display: flex; justify-content: center; }
      img { display: block; width: 72mm; height: auto; }
      @page { size: ${ukuranHalaman}; margin: 0; }
    </style>
    </head><body><img src="${gambarUrl}" alt="Nota" /></body></html>`)
  doc.close()

  const img = doc.querySelector('img')
  const cetak = () => {
    iframe.contentWindow.focus()
    iframe.contentWindow.print()
    setTimeout(bersihkan, 2000)
  }
  if (img.complete) setTimeout(cetak, 50)
  else { img.onload = cetak; img.onerror = cetak }
}
