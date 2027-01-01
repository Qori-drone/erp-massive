// Isi setoran: pengganti modal + margin (permintaan owner, 2 Jan 2027).
//
// Pusat (lewat divisi pengadaannya, O&S) yang membeli & memiliki stok. Toko memakai
// dulu, lalu menggantinya saat setoran: setoran 1.000.000 dengan sparepart terpakai
// 400.000 = modal 400.000 + margin 600.000. Uangnya tetap satu setoran; ini hanya
// rinciannya, dihitung dari rekap bulanan, tidak disimpan.
//
// - Modal = modalStok + biaya mitra (cash & TF) unit yang sudah diambil, mulai 2027.
// - Unit yang dibayar QRIS / TF: uangnya sudah langsung di pusat, jadi modalnya
//   lunas dari situ dulu; yang dibebankan ke setoran cash hanya kekurangannya.
// - Modal yang belum tertutup satu setoran terbawa ke setoran berikutnya.
//
// Fungsi murni (tanpa Firestore) supaya bisa diuji.
import { bacaEntriRekap, bukanFieldTransaksi } from '@/lib/rekapBulanan'
import { tanggalWIB } from '@/lib/tanggal'

export const MULAI_ISI_SETORAN = '2027-01'
const angka = (x) => Number(x) || 0
const AWAL_HARI = 0, AKHIR_HARI = Number.MAX_SAFE_INTEGER
// Jam hanya dipakai kalau dicatat di hari yang sama dengan tanggalnya.
const jam = (pada, tanggal, bawaan) => (pada && tanggalWIB(new Date(pada)) === tanggal ? Date.parse(pada) : bawaan)

// modal = [dokumen rekapModalStok, rekapModalCash, rekapModalTF]; setoran = daftar
// catatan (lib/setoran.js). -> { per: { [id setoran]: { modal, margin } }, sisa }
export const hitungIsiSetoran = ({ kodeToko, setoran, modal, omsetTF }) => {
  const milik = (d) => d.kodeToko === kodeToko && /^\d{4}-\d{2}$/.test(d.bulan || '') && d.bulan >= MULAI_ISI_SETORAN
  const entri = (dok) => dok.filter(milik).flatMap((d) => Object.entries(d).filter(([k, v]) => !bukanFieldTransaksi(k) && v && typeof v === 'object'))
  const tf = Object.fromEntries(entri(omsetTF).map(([id, v]) => [id, bacaEntriRekap(v).nominal]))
  const unit = {}
  entri(modal.flat()).forEach(([id, v]) => {
    const { nominal, tanggalDiambil } = bacaEntriRekap(v)
    unit[id] = { n: (unit[id]?.n || 0) + nominal, tanggal: tanggalDiambil, t: jam(v.diambilPada, tanggalDiambil, AWAL_HARI) }
  })
  const urut = [
    ...Object.entries(unit).map(([id, u]) => ({ ...u, n: u.n > 0 ? Math.max(0, u.n - Math.max(0, angka(tf[id]))) : u.n })),
    ...setoran.filter((s) => s.kodeToko === kodeToko && s.jenis === 'Setoran' && (s.tanggal || '') >= `${MULAI_ISI_SETORAN}-01`)
      .map((s) => ({ setor: s, tanggal: s.tanggal, t: jam(s.dicatat, s.tanggal, AKHIR_HARI) })),
  ].sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.t - b.t || (a.setor ? 1 : 0) - (b.setor ? 1 : 0))
  const per = {}
  let sisa = 0
  urut.forEach((x) => {
    if (!x.setor) { sisa += x.n; return }
    const ganti = Math.min(x.setor.jumlah, Math.max(0, sisa))
    per[x.setor.id] = { modal: ganti, margin: x.setor.jumlah - ganti }
    sisa -= ganti
  })
  return { per, sisa }
}
