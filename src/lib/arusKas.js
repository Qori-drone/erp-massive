// Arus kas toko (permintaan owner, 30 Des 2026). Rumusnya sama dengan
// "Kontrol Cash" di sheet:
//   Kas susuk            = sisa lalu + omset cash + modal susuk − setoran
//   Operasional dan Stok = sisa lalu + titipan dari pusat − modal cash sparepart
//                          − operasional yang dibayar toko − tutup buku
// Operasional dan Stok (dulu "Modal Belanja"; kunci data tetap `belanja` / 'MBS')
// = uang cash yang dititipkan owner ke toko. Operasionalnya baru ikut dihitung
// mulai Jan 2027 (lib/operasional.js).
//
// Omset cash & modal cash dari rekapOmsetCash / rekapModalCash (menurut bulan
// unit diambil), BUKAN dari keuanganHarian (angka lamanya tidak sama dengan
// sheet). Unit yang belum diambil tidak punya bulan, jadi dihitung di bulan
// berjalan: uangnya memang sudah masuk / keluar dari laci.
//
// Fungsi murni (tanpa Firestore) supaya bisa diuji.
const angka = (x) => Number(x) || 0
const BLM = 'BlmDiambil'

// rekap: dokumen-dokumen satu koleksi rekap; hasil: [[tanggal, nominal]] per hari.
const perTanggal = (rekap, kodeToko, bulan, bulanIni) => {
  const m = {}
  rekap.filter((d) => d.kodeToko === kodeToko && (d.bulan === bulan || (d.bulan === BLM && bulan === bulanIni))).forEach((d) => {
    Object.entries(d).forEach(([k, v]) => {
      if (k === 'kodeToko' || k === 'bulan' || k === 'total' || k === 'id') return
      const nominal = angka(typeof v === 'number' ? v : v?.nominal)
      const tgl = (d.bulan !== BLM && v?.tanggalDiambil) || ''
      if (nominal) m[tgl] = (m[tgl] || 0) + nominal
    })
  })
  return Object.entries(m)
}

export const hitungArusKas = ({ kodeToko, bulan, bulanAwal, bulanIni, omsetCash, modalCash, setoran, operasional = [], geserBulan }) => {
  const milik = setoran.filter((s) => s.kodeToko === kodeToko)
  const dariCatatan = (jenis, b) => milik.filter((s) => s.jenis === jenis && s.tanggal?.slice(0, 7) === b).map((s) => [s.tanggal, angka(s.jumlah)])
  const operasionalCash = (b) => operasional.filter((d) => d.kodeToko === kodeToko && d.bulan === b)
    .flatMap((d) => Object.values(d).filter((v) => v?.cash).map((v) => [v.tanggal, angka(v.cash), v.kategori]))
  const baris = (label, tanda, rincian) => ({
    label,
    nilai: tanda * rincian.reduce((s, [, n]) => s + n, 0),
    // Terbaru di atas; yang belum diambil paling atas.
    rincian: [...rincian].sort((a, b) => (b[0] || '9').localeCompare(a[0] || '9')).map(([t, n, nama]) => [t, tanda * n, nama]),
  })
  const sebulan = (b) => ({
    susuk: [
      baris('Omset cash', 1, perTanggal(omsetCash, kodeToko, b, bulanIni)),
      baris('Modal susuk dari Massive', 1, dariCatatan('Modal Susuk', b)),
      baris('Setoran ke Massive', -1, dariCatatan('Setoran', b)),
    ],
    belanja: [
      baris('Titipan dari Massive', 1, dariCatatan('MBS', b)),
      baris(b >= '2027-01' ? 'Biaya mitra cash' : 'Sparepart cash', -1, perTanggal(modalCash, kodeToko, b, bulanIni)),
      ...(b >= '2027-01' ? [baris('Operasional & stok cash', -1, operasionalCash(b))] : []),
      baris('Tutup buku', -1, dariCatatan('Tutup Buku MBS', b)),
    ],
  })
  const jumlah = (l) => l.reduce((s, x) => s + x.nilai, 0)
  const awal = { susuk: 0, belanja: 0 }
  for (let b = bulanAwal; b < bulan; b = geserBulan(b, 1)) {
    const h = sebulan(b)
    awal.susuk += jumlah(h.susuk)
    awal.belanja += jumlah(h.belanja)
  }
  const h = sebulan(bulan)
  const susun = (k) => ({ awal: awal[k], baris: h[k], akhir: awal[k] + jumlah(h[k]) })
  return { susuk: susun('susuk'), belanja: susun('belanja') }
}
