// Setoran & modal toko (permintaan owner, 30 Des 2026): disimpan LANGSUNG per
// bulan, tidak lagi satu dokumen per catatan. Empat koleksi di Hot, 1 dokumen
// per toko per bulan, ID "{kodeToko}_{YYYY-MM}":
//   rekapSetoran      — Setoran ke pusat
//   rekapModalSusuk   — Modal Susuk dari pusat
//   rekapModalBelanja — Modal Belanja (jenis 'MBS') dari pusat
//   rekapTutupBuku    — Tutup Buku Modal Belanja (jenis 'Tutup Buku MBS')
//
// Isi: { kodeToko, bulan, total, [id]: { nominal, tanggal, karyawan,
// keterangan, dariPusat?, pecahan? } } — bentuknya sama dengan rekapOmsetCash dkk.
// pecahan { kertas_100000: 2, koin_500: 1 } = rincian lembaran uangnya (permintaan
// owner, 1 Jan 2027); nominal = jumlahnya. Catatan lama belum punya.
// dicatat = waktu pencatatan, supaya uang toko di tangan owner berubah mulai jam itu
// (lib/uangToko.js), bukan sejak awal hari.
// Ditulis lewat transaction (dokumen dibaca dulu, total dihitung ulang dari
// isinya), jadi dua HP yang menyimpan bersamaan tidak saling menimpa.
//
// Koleksi lama 'setoran' (satu dokumen per catatan) tidak dipakai lagi.
import { db } from '@/lib/firebase'
import { collection, doc, onSnapshot, query, runTransaction, where } from 'firebase/firestore'

export const KOLEKSI_SETORAN = {
  Setoran: 'rekapSetoran',
  'Modal Susuk': 'rekapModalSusuk',
  MBS: 'rekapModalBelanja',
  'Tutup Buku MBS': 'rekapTutupBuku',
}
const bukanCatatan = (k) => k === 'kodeToko' || k === 'bulan' || k === 'total'
const jalur = (s) => `${KOLEKSI_SETORAN[s.jenis]}/${s.kodeToko}_${s.tanggal.slice(0, 7)}`

// Kode catatan: jenis-kodeToko-tanggal-nominal, mis. "Setoran-QT-2026-07-15-50000";
// diberi angka di belakang kalau sudah dipakai di dokumen itu.
const buatId = (s, isi) => {
  const dasar = `${s.jenis.replace(/\s+/g, '')}-${s.kodeToko}-${s.tanggal}-${s.jumlah}`
  let id = dasar
  for (let n = 2; isi[id]; n++) id = `${dasar}-${n}`
  return id
}

// lama = null -> tambah; baru = null -> hapus; dua-duanya -> ubah (kalau jenis,
// toko, atau bulannya berganti, catatannya pindah dokumen).
export async function simpanSetoran(lama, baru) {
  await runTransaction(db, async (tx) => {
    const isi = {}
    for (const s of [lama, baru]) {
      if (!s || isi[jalur(s)]) continue
      const snap = await tx.get(doc(db, ...jalur(s).split('/')))
      isi[jalur(s)] = { ...(snap.exists() ? snap.data() : {}), kodeToko: s.kodeToko, bulan: s.tanggal.slice(0, 7) }
    }
    if (lama) {
      if (!isi[jalur(lama)][lama.id]) throw new Error('Catatan ini sudah diubah atau dihapus di perangkat lain. Muat ulang halaman.')
      delete isi[jalur(lama)][lama.id]
    }
    if (baru) {
      const tujuan = isi[jalur(baru)]
      const id = lama && jalur(lama) === jalur(baru) ? lama.id : buatId(baru, tujuan)
      tujuan[id] = {
        nominal: baru.jumlah, tanggal: baru.tanggal, karyawan: baru.karyawan || '', keterangan: baru.keterangan || '',
        ...(!lama || lama.dicatat ? { dicatat: lama?.dicatat || new Date().toISOString() } : {}),
        ...(baru.pecahan ? { pecahan: baru.pecahan } : {}),
        ...(lama?.dariModalPusat ? { dariPusat: true } : {}),
      }
    }
    Object.entries(isi).forEach(([j, d]) => {
      d.total = Object.entries(d).reduce((t, [k, v]) => (bukanCatatan(k) ? t : t + (Number(v.nominal) || 0)), 0)
      tx.set(doc(db, ...j.split('/')), d)
    })
  })
}

// Dokumen satu koleksi -> daftar catatan { id, kodeToko, jenis, tanggal, jumlah, ... }.
const urai = (jenis, dokumen) => dokumen.flatMap((d) => Object.entries(d).filter(([k]) => !bukanCatatan(k)).map(([id, v]) => ({
  id, kodeToko: d.kodeToko, jenis, tanggal: v.tanggal, jumlah: Number(v.nominal) || 0,
  karyawan: v.karyawan || '', keterangan: v.keterangan || '', dariModalPusat: !!v.dariPusat, pecahan: v.pecahan || null, dicatat: v.dicatat || '',
})))

// Dengarkan semua catatan (satu toko, atau semua toko kalau kodeToko kosong).
// onData dipanggil setelah keempat koleksi termuat, lalu setiap ada perubahan.
export function dengarSetoran(kodeToko, onData, onGagal = () => {}) {
  const data = {}
  const lepas = Object.entries(KOLEKSI_SETORAN).map(([jenis, kol]) => onSnapshot(
    kodeToko ? query(collection(db, kol), where('kodeToko', '==', kodeToko)) : collection(db, kol),
    (s) => {
      data[jenis] = urai(jenis, s.docs.map((d) => d.data()))
      if (Object.keys(data).length === Object.keys(KOLEKSI_SETORAN).length) onData(Object.values(data).flat())
    }, onGagal))
  return () => lepas.forEach((u) => u())
}
