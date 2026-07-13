// Modul ini menghasilkan KONTEN nota (markup + style + teks WA) yang dipakai
// langsung di dalam popup React (bukan lagi document.write ke window terpisah).
// Ini supaya Clipboard API (copy gambar/teks) dan state React bisa jalan normal,
// dan gambar notanya benar-benar sementara (cuma ada selama popup terbuka).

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
  #nota-cetak-area .logo img { display: block; height: 36px; object-fit: contain; margin: 0 auto; }
  #nota-cetak-area .garis { text-align: center; margin: 3px 0; font-size: 10px; }
  #nota-cetak-area .judul {
    text-align: center; font-weight: bold;
    font-size: 11px; margin: 2px 0;
    text-transform: uppercase; letter-spacing: 1px;
  }
  #nota-cetak-area .alamat { text-align: center; font-size: 9px; margin: 1px 0; }
  #nota-cetak-area .info-row {
    display: flex; justify-content: space-between;
    font-size: 10px; margin: 1px 0;
  }
  #nota-cetak-area .info-row .v { font-weight: bold; text-align: right; max-width: 55%; }
  #nota-cetak-area .kode-service {
    text-align: center; font-weight: bold;
    font-size: 13px; margin: 3px 0; letter-spacing: 1px;
  }
  #nota-cetak-area .tbl-header {
    display: flex; justify-content: space-between;
    font-weight: bold; font-size: 10px; margin: 1px 0;
  }
  #nota-cetak-area .item { margin: 2px 0; font-size: 10px; }
  #nota-cetak-area .item-nama { font-weight: bold; }
  #nota-cetak-area .item-sub { font-size: 9px; padding-left: 2mm; }
  #nota-cetak-area .item-harga {
    display: flex; justify-content: space-between;
    font-size: 10px; padding-left: 2mm;
  }
  #nota-cetak-area .total-row {
    display: flex; justify-content: space-between;
    font-size: 10px; margin: 1px 0;
  }
  #nota-cetak-area .total-row.grand { font-size: 12px; font-weight: bold; }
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

// Bangun markup HTML (string) untuk isi div#nota-cetak-area — dipakai lewat
// dangerouslySetInnerHTML supaya bisa ditangkap html2canvas & dicetak langsung.
export function bangunHtmlNota(transaksi, pekerjaan, toko) {
  const trx = transaksi
  const tgl = new Date().toLocaleDateString('id-ID', {
    day: 'numeric', month: 'long', year: 'numeric'
  })

  const totalBiaya = pekerjaan.reduce((s, p) => s + (p.biayaDeal || 0), 0)
  const totalBayar = (trx.bayarCash || 0) + (trx.nominalTF || 0)
  const sisa = totalBiaya - totalBayar
  const adaGaransi = pekerjaan.filter((p) => p.garansi)
  const logoSrc = trx.kodeToko === 'QT' ? '/logo-qt.png' : '/logo-btm.png'
  const alamat = toko?.alamat || ''
  const noWa = toko?.wa || ''
  const linkCek = `https://massiveindonesia.com/cek-status-service/?nomor=${trx.kodeService}`
  const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=120x120&data=${encodeURIComponent(linkCek)}`

  const garis = '--------------------------------'
  const garisTbl = '================================'

  return `
    <div class="logo"><img src="${logoSrc}" alt="Logo" crossorigin="anonymous" /></div>
    ${alamat ? `<div class="alamat">${alamat}</div>` : ''}
    ${noWa ? `<div class="alamat bold">WA: ${noWa}</div>` : ''}

    <div class="garis">${garisTbl}</div>
    <div class="judul">Nota Service</div>
    <div class="garis">${garis}</div>

    <div class="kode-service">${trx.kodeService}</div>
    <div class="alamat">${tgl}</div>

    <div class="garis">${garis}</div>

    <div class="info-row"><span>Pelanggan</span><span class="v">${trx.namaPelanggan}</span></div>
    <div class="info-row"><span>Perangkat</span><span class="v">${trx.merk}</span></div>
    <div class="info-row"><span>Keluhan</span><span class="v">${trx.kerusakan}</span></div>
    <div class="info-row"><span>Tgl Masuk</span><span class="v">${trx.tanggalMasuk}</span></div>
    ${trx.tanggalDiambil ? `<div class="info-row"><span>Tgl Selesai</span><span class="v">${trx.tanggalDiambil}</span></div>` : ''}

    <div class="garis">${garis}</div>

    <div class="tbl-header"><span>Pekerjaan</span><span>Harga</span></div>
    <div class="garis">${garis}</div>

    ${pekerjaan.map((p, i) => `
      <div class="item">
        <div class="item-nama">${i + 1}. ${p.subKategori || p.kategori}</div>
        ${p.rincian ? `<div class="item-sub">   ${p.rincian}</div>` : ''}
        ${p.garansi ? `<div class="item-sub">   Garansi: ${p.garansi}</div>` : ''}
        <div class="item-harga"><span></span><span>Rp ${(p.biayaDeal || 0).toLocaleString('id-ID')}</span></div>
      </div>
    `).join('')}

    <div class="garis">${garis}</div>

    ${trx.bayarCash > 0 ? `<div class="total-row"><span>Cash</span><span>Rp ${trx.bayarCash.toLocaleString('id-ID')}</span></div>` : ''}
    ${trx.nominalTF > 0 ? `<div class="total-row"><span>TF${trx.bayarVia ? ` (${trx.bayarVia})` : ''}</span><span>Rp ${trx.nominalTF.toLocaleString('id-ID')}</span></div>` : ''}

    <div class="garis">${garisTbl}</div>
    <div class="total-row grand"><span>TOTAL</span><span>Rp ${totalBiaya.toLocaleString('id-ID')}</span></div>
    <div class="garis">${garisTbl}</div>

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

// Teks pesan WA + link wa.me (nomer customer, format 62xxx) untuk nota. Ada
// ajakan kasih bintang 5 di Google Maps — pakai link gmaps toko kalau ada di
// data toko (field "gmaps"), kalau tidak ada, ajakannya tanpa link.
export function siapkanPesanNotaWA(transaksi, toko) {
  const noHpPelanggan = transaksi.noHp.startsWith('0')
    ? '62' + transaksi.noHp.slice(1)
    : transaksi.noHp
  const baris = [
    `Halo Kak ${transaksi.namaPelanggan},😊`,
    ``,
    `Perangkat Kakak ${transaksi.merk} dengan kode service ${transaksi.kodeService} telah selesai nih. Rinciannya sudah tertera di nota yg kami lampirkan ini ya Kak 📋`,
    ``,
    `Jika ada yg kurang berkenan, harap langsung beritau kami di toko atau lewat WA ini ya Kak supaya segera Kami proses. Dan jika Kakak puas dengan apa yg kami lakukan, bantu kami dengan cara kasih ulasan dan rating bintang 5 ⭐⭐⭐⭐⭐ di Google Maps. Dukungan Kakak luar biasa penting bagi kami. 😊`,
  ]
  if (toko?.gmaps) baris.push(``, toko.gmaps)
  baris.push(``, `Terima kasih banyak sudah mempercayakan perangkatnya kepada kami 🙏🏻😇`)
  const pesan = baris.join('\n')
  const link = `https://wa.me/${noHpPelanggan}?text=${encodeURIComponent(pesan)}`
  return { noHpPelanggan, pesan, link }
}

// html2canvas tidak membaca CSS "filter", jadi grayscale-nya harus manual per
// pixel dulu sebelum capture, supaya hasil PNG-nya konsisten hitam-putih.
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
        const px = data.data
        for (let i = 0; i < px.length; i += 4) {
          const abu = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114
          px[i] = px[i + 1] = px[i + 2] = abu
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

// Muat library html2canvas dari CDN sekali saja (dipakai bareng-bareng kalau
// popup nota dibuka berkali-kali).
let html2canvasPromise = null
export function muatHtml2Canvas() {
  if (typeof window !== 'undefined' && window.html2canvas) {
    return Promise.resolve(window.html2canvas)
  }
  if (!html2canvasPromise) {
    html2canvasPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
      script.onload = () => resolve(window.html2canvas)
      script.onerror = () => { html2canvasPromise = null; reject(new Error('Gagal memuat html2canvas')) }
      document.head.appendChild(script)
    })
  }
  return html2canvasPromise
}

// CSS versi standalone (dipakai di dalam iframe cetak) — sama persis dengan
// NOTA_CSS tapi tanpa prefix "#nota-cetak-area" karena di iframe, body
// langsung berisi kontennya sendiri (tidak perlu trik visibility lagi).
const NOTA_CSS_CETAK = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: 'Courier New', Courier, monospace;
    font-size: 11px; color: #000; background: #fff;
    width: 72mm; padding: 3mm 2mm;
  }
  .center { text-align: center; }
  .bold { font-weight: bold; }
  .logo { text-align: center; margin-bottom: 4px; }
  .logo img { display: block; height: 36px; object-fit: contain; margin: 0 auto; }
  .garis { text-align: center; margin: 3px 0; font-size: 10px; }
  .judul {
    text-align: center; font-weight: bold;
    font-size: 11px; margin: 2px 0;
    text-transform: uppercase; letter-spacing: 1px;
  }
  .alamat { text-align: center; font-size: 9px; margin: 1px 0; }
  .info-row { display: flex; justify-content: space-between; font-size: 10px; margin: 1px 0; }
  .info-row .v { font-weight: bold; text-align: right; max-width: 55%; }
  .kode-service { text-align: center; font-weight: bold; font-size: 13px; margin: 3px 0; letter-spacing: 1px; }
  .tbl-header { display: flex; justify-content: space-between; font-weight: bold; font-size: 10px; margin: 1px 0; }
  .item { margin: 2px 0; font-size: 10px; }
  .item-nama { font-weight: bold; }
  .item-sub { font-size: 9px; padding-left: 2mm; }
  .item-harga { display: flex; justify-content: space-between; font-size: 10px; padding-left: 2mm; }
  .total-row { display: flex; justify-content: space-between; font-size: 10px; margin: 1px 0; }
  .total-row.grand { font-size: 12px; font-weight: bold; }
  .status { text-align: center; font-weight: bold; font-size: 13px; margin: 3px 0; letter-spacing: 2px; }
  .garansi-title { font-weight: bold; font-size: 10px; margin: 1px 0; }
  .garansi-item { font-size: 9.5px; margin: 1px 0; }
  .garansi-note { font-size: 8.5px; margin-top: 2px; }
  .qr-wrap { text-align: center; margin: 6px 0 2px; }
  .qr-wrap img { display: block; width: 90px; height: 90px; margin: 0 auto; }
  .qr-label { text-align: center; font-size: 8.5px; margin-top: 2px; }
  .footer { text-align: center; font-size: 9px; margin-top: 2px; }
  @page { size: 80mm auto; margin: 0; }
`

// Cetak nota lewat iframe tersembunyi yang terisolasi dari halaman utama —
// jauh lebih aman daripada trik CSS "sembunyikan semua kecuali nota" di
// halaman yang sama, yang gampang berantakan kalau ada elemen lain (preview
// gambar, sisa render html2canvas, dll) ikut ke-print.
export function cetakViaIframe(innerHtml) {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const hapusIframe = () => {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
  }

  const doc = iframe.contentWindow.document
  doc.open()
  doc.write(`<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8" />
    <title>Cetak Nota</title>
    <style>${NOTA_CSS_CETAK}</style>
    </head><body>${innerHtml}</body></html>`)
  doc.close()

  const cetakSekarang = () => {
    const imgs = doc.querySelectorAll('img')
    let selesai = 0
    const jalankanPrint = () => {
      iframe.contentWindow.focus()
      iframe.contentWindow.print()
      // Iframe dilepas belakangan, kasih jeda supaya dialog print sempat kebuka.
      setTimeout(hapusIframe, 2000)
    }
    if (imgs.length === 0) { jalankanPrint(); return }
    imgs.forEach((img) => {
      if (img.complete) {
        selesai++
        if (selesai === imgs.length) jalankanPrint()
      } else {
        img.onload = img.onerror = () => {
          selesai++
          if (selesai === imgs.length) jalankanPrint()
        }
      }
    })
  }

  // Tunggu iframe-nya sendiri siap sebelum mulai cek gambar di dalamnya.
  setTimeout(cetakSekarang, 50)
}

// Cetak dari gambar nota yang SUDAH DIBUAT sebelumnya (data URL hasil
// html2canvas) — tidak generate ulang, tinggal ditaruh di iframe cetak
// sebagai <img> lebar penuh 72mm supaya hasilnya identik dengan preview.
export function cetakGambarViaIframe(gambarUrl) {
  // "auto" untuk tinggi @page kadang tidak dihormati browser saat print,
  // jadi balik ke ukuran kertas default (Letter/A4) — hasilnya kepotong jadi
  // beberapa halaman. Makanya tinggi kertas dihitung eksplisit dari rasio
  // gambar dulu, baru iframe cetaknya dibuka.
  const gambar = new Image()
  gambar.onload = () => {
    const tinggiMM = gambar.naturalWidth > 0
      ? (72 * gambar.naturalHeight) / gambar.naturalWidth
      : null
    bukaIframeCetakGambar(gambarUrl, tinggiMM)
  }
  gambar.onerror = () => bukaIframeCetakGambar(gambarUrl, null)
  gambar.src = gambarUrl
}

function bukaIframeCetakGambar(gambarUrl, tinggiMM) {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  document.body.appendChild(iframe)

  const hapusIframe = () => {
    if (iframe.parentNode) iframe.parentNode.removeChild(iframe)
  }

  const ukuranHalaman = tinggiMM ? `72mm ${tinggiMM.toFixed(2)}mm` : `80mm auto`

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
  const jalankanPrint = () => {
    iframe.contentWindow.focus()
    iframe.contentWindow.print()
    setTimeout(hapusIframe, 2000)
  }
  if (img.complete) setTimeout(jalankanPrint, 50)
  else img.onload = img.onerror = jalankanPrint
}
