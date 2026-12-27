'use client'

import { tanggalWIB, tahunWIB, jamWIB, formatTanggalID } from '@/lib/tanggal'
import { useState, useEffect, useMemo, useRef } from 'react'
import { db } from '@/lib/firebase'
import { dbWarm } from '@/lib/firebase-warm'
import { useAuth } from '@/lib/auth'
import { collection, getDocs, query, where, doc, setDoc, onSnapshot } from 'firebase/firestore'
import { kolomJenisSetoran, kolomModalPusat } from '@/lib/keuanganHarian'

const formatRp = (n) => 'Rp ' + (Number(n) || 0).toLocaleString('id-ID')

// Patokan tanggal = WIB, apa pun zona waktu perangkat — lihat src/lib/tanggal.js.
const tanggalLokal = (date = new Date()) => tanggalWIB(date)

const formatHariTanggal = (str) =>
  formatTanggalID(str, { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })

const BULAN_NAMA = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
]

const tahunSekarang = tahunWIB()
const DAFTAR_TAHUN = Array.from({ length: 6 }, (_, i) => tahunSekarang - i)

const ymSekarang = tanggalLokal().slice(0, 7)

// Semua tanggal dalam 1 bulan (1 s/d akhir bulan), dipakai supaya tabel tetap
// menampilkan setiap tanggal walau tidak ada data/omset sama sekali hari itu.
const semuaTanggalBulan = (tahun, bulan) => {
  const jumlahHari = new Date(tahun, bulan, 0).getDate()
  return Array.from({ length: jumlahHari }, (_, i) =>
    `${tahun}-${String(bulan).padStart(2, '0')}-${String(i + 1).padStart(2, '0')}`)
}

export default function KontrolKeuanganToko() {
  const { user } = useAuth()
  const punyaAkses = user?.role === 'owner' || user?.role === 'manajemen'

  const [loading, setLoading] = useState(true)
  const [errorMuat, setErrorMuat] = useState('')
  const [terakhirDimuat, setTerakhirDimuat] = useState(null)
  const [daftarToko, setDaftarToko] = useState([])
  const [keuanganHarian, setKeuanganHarian] = useState([])
  // Rangkuman arus kas BULAN YANG SEDANG DIFILTER, dihitung ULANG langsung
  // dari data mentah (setoran, modalPusat, transaksi+pekerjaan) — dipakai
  // untuk tabel Arus Kas Susuk/MBS saat mode bulanan (BUKAN Setahun), supaya
  // "Muat Ulang" selalu benar-benar akurat walau `keuanganHarian` sempat
  // meleset (misal delta gagal ter-update saat edit/hapus data mentah).
  // null = belum dihitung / sedang mode Setahun (pakai `keuanganHarian` saja).
  const [keuanganRawBulan, setKeuanganRawBulan] = useState(null)
  const [marginHarian, setMarginHarian] = useState([])
  // kasOpnameMap: "kodeToko|tanggal" -> {fisikUmum, fisikSparepart} (submit
  // TERAKHIR pada hari itu kalau ada lebih dari 1 kali opname).
  const [kasOpnameMap, setKasOpnameMap] = useState({})
  // Daftar mentah seluruh submit Kas Opname (bukan cuma yang terakhir per
  // hari) — dipakai untuk mencari "Saldo Awal" (submit terakhir SEBELUM
  // periode yang sedang ditampilkan), sebagai titik pijak Saldo Seharusnya
  // yang sekarang dihitung berkelanjutan (bukan lagi per-hari berdiri sendiri).
  const [kasOpnameList, setKasOpnameList] = useState([])
  // Potensi margin dari garapan yang masih aktif / belum final diambil (semua
  // status kecuali 'Selesai' & 'Batal') — dipakai khusus kartu kesimpulan
  // mode "Setahun" untuk tahun berjalan. { masuk, modal } dijumlahkan per
  // toko supaya bisa difilter tanpa fetch ulang.
  const [potensiPerToko, setPotensiPerToko] = useState({})

  const [filterToko, setFilterToko] = useState('Semua')
  const [customBulan, setCustomBulan] = useState(Number(ymSekarang.slice(5, 7)))
  const [customTahun, setCustomTahun] = useState(Number(ymSekarang.slice(0, 4)))
  const [tabelAktif, setTabelAktif] = useState('margin') // 'margin' | 'arusKasSusuk' | 'arusKasMbs'

  // Hitung ULANG arus kas 1 toko (atau semua toko) untuk 1 bulan tertentu,
  // langsung dari data mentah — dipanggil setiap "Muat Ulang" ditekan SELAMA
  // mode bulanan (bukan Setahun) supaya laporan ini tidak pernah ketinggalan
  // kalau koleksi rangkuman 'keuanganHarian' sempat meleset dari data
  // mentahnya (misal delta gagal tersimpan saat edit/hapus setoran, dsb).
  // Mode Setahun SENGAJA tidak lewat sini (lihat pemanggilnya di muatData) —
  // scan mentah 1 tahun penuh terlalu berat, cukup pakai 'keuanganHarian'
  // yang sudah tersimpan.
  //
  // `sisi` ('susuk' | 'mbs') membatasi HANYA kolom yang benar-benar dipakai
  // tabel yang sedang aktif dilihat, supaya tidak baca data yang tidak perlu:
  //  - 'susuk' -> setoranUmum, modalSusukMasuk, masukCash saja (TIDAK perlu
  //    buka subcollection pekerjaan sama sekali, karena rumus Arus Kas Susuk
  //    tidak melibatkan modalTF/modalCash).
  //  - 'mbs'   -> setoranTutupMBS, mbsMasuk, modalCash saja (TIDAK perlu baca
  //    setoran/modalPusat jenis Modal Susuk, TIDAK perlu baca pembayaranSlot
  //    transaksi — cuma butuh pekerjaan untuk modalCash).
  const hitungKeuanganRawBulan = async (tahun, bulan, kodeTokoFilter, sisi, daftarTokoParam) => {
    const awal = `${tahun}-${String(bulan).padStart(2, '0')}-01`
    const akhirHari = new Date(tahun, bulan, 0).getDate()
    const akhir = `${tahun}-${String(bulan).padStart(2, '0')}-${String(akhirHari).padStart(2, '0')}`
    const semuaToko = kodeTokoFilter === 'Semua'

    const catatan = {}
    const tambah = (kodeToko, tanggal, kolom, nilai) => {
      if (!kodeToko || !tanggal || !nilai) return
      if (tanggal < awal || tanggal > akhir) return
      const key = `${kodeToko}|${tanggal}`
      if (!catatan[key]) catatan[key] = { kodeToko, tanggal }
      catatan[key][kolom] = (catatan[key][kolom] || 0) + nilai
    }

    // 1. Catatan toko (koleksi 'setoran') — abaikan yang statusnya 'Rejected'
    //    (setoran lama yang ditolak pusat, tidak pernah ikut dihitung).
    //    Jenisnya dibatasi sesuai `sisi`: Tutup Buku MBS & MBS untuk sisi MBS,
    //    Setoran & Modal Susuk untuk sisi Susuk.
    const qSetoran = semuaToko
      ? query(collection(db, 'setoran'), where('tanggal', '>=', awal), where('tanggal', '<=', akhir))
      : query(collection(db, 'setoran'), where('kodeToko', '==', kodeTokoFilter), where('tanggal', '>=', awal), where('tanggal', '<=', akhir))
    const snapSetoran = await getDocs(qSetoran)
    snapSetoran.docs.forEach((d) => {
      const s = d.data()
      if (s.statusApproval === 'Rejected') return
      // Koleksi 'setoran' = catatan toko, 4 jenis: Setoran -> setoranUmum,
      // Tutup Buku MBS -> setoranTutupMBS, Modal Susuk -> modalSusukMasuk,
      // MBS -> mbsMasuk (sama seperti delta yang dicatat halaman Setoran).
      const kolom = kolomJenisSetoran(s.jenis)
      if (sisi === 'susuk' && kolom !== 'setoranUmum' && kolom !== 'modalSusukMasuk') return
      if (sisi === 'mbs' && kolom !== 'setoranTutupMBS' && kolom !== 'mbsMasuk') return
      tambah(s.kodeToko, s.tanggal, kolom, s.jumlah || 0)
    })

    // 2. Modal dari Pusat — hanya yang sudah dikonfirmasi diterima, dated
    //    ke tanggal konfirmasinya, dibatasi jenisnya sesuai `sisi` juga.
    const qModal = semuaToko
      ? query(collection(db, 'modalPusat'), where('statusTerima', '==', 'Sudah Diterima'))
      : query(collection(db, 'modalPusat'), where('kodeToko', '==', kodeTokoFilter), where('statusTerima', '==', 'Sudah Diterima'))
    const snapModal = await getDocs(qModal)
    snapModal.docs.forEach((d) => {
      const m = d.data()
      // Sudah disalin jadi catatan toko (koleksi 'setoran', dihitung di langkah 1).
      if (m.dicatatToko) return
      const kolom = kolomModalPusat(m.jenis)
      if (sisi === 'susuk' && kolom !== 'modalSusukMasuk') return
      if (sisi === 'mbs' && kolom !== 'mbsMasuk') return
      tambah(m.kodeToko, m.tanggalKonfirmasi || m.tanggal, kolom, m.jumlah || 0)
    })

    // 3. Transaksi Hot & Warm — sisi Susuk butuh Omset Cash dari
    //    pembayaranSlot (tidak perlu buka pekerjaan sama sekali); sisi MBS
    //    butuh Modal Cash dari pekerjaan (tidak perlu baca pembayaranSlot).
    const qTrxHot = semuaToko ? collection(db, 'transaksi') : query(collection(db, 'transaksi'), where('kodeToko', '==', kodeTokoFilter))
    const qTrxWarm = semuaToko ? collection(dbWarm, 'transaksi') : query(collection(dbWarm, 'transaksi'), where('kodeToko', '==', kodeTokoFilter))
    const [snapHot, snapWarm] = await Promise.all([getDocs(qTrxHot), getDocs(qTrxWarm)])
    const trxSemua = [
      ...snapHot.docs.map((d) => ({ id: d.id, sumber: 'hot', ...d.data() })),
      ...snapWarm.docs.map((d) => ({ id: d.id, sumber: 'warm', ...d.data() })),
    ]

    if (sisi === 'susuk') {
      trxSemua.forEach((t) => {
        const slots = Array.isArray(t.pembayaranSlot) ? t.pembayaranSlot : null
        if (slots && slots.length) {
          slots.forEach((s) => {
            const nominal = Number(s.nominal) || 0
            if (!nominal || !s.tanggal || s.via !== 'Cash') return
            tambah(t.kodeToko, s.tanggal, 'masukCash', nominal)
          })
        } else if ((t.bayarCash || 0) > 0) {
          tambah(t.kodeToko, t.tanggalBayar || t.tanggalMasuk, 'masukCash', t.bayarCash)
        }
      })
    }

    if (sisi === 'mbs') {
      await Promise.all(trxSemua.map(async (t) => {
        const dbSumber = t.sumber === 'warm' ? dbWarm : db
        const snapPek = await getDocs(collection(dbSumber, 'transaksi', t.id, 'pekerjaan'))
        snapPek.docs.forEach((p) => {
          const d = p.data()
          if ((d.modalCash || 0) > 0 && t.tanggalMasuk) tambah(t.kodeToko, t.tanggalMasuk, 'modalCash', d.modalCash)
        })
      }))
    }

    // Tulis balik hasil hitungan ULANG ini ke koleksi 'keuanganHarian' supaya
    // mode "Setahun" (yang bacanya langsung dari koleksi ini, bukan hitung
    // ulang dari data mentah) otomatis ikut ter-update/self-heal begitu bulan
    // ini di-"Muat Ulang" dari mode bulanan — user memang minta persis ini:
    // "setiap data bulan tertentu diperbarui, maka data tahunan juga
    // menyesuaikan". Hanya 3 kolom yang relevan ke `sisi` ini yang ditimpa
    // (nilai absolut hasil hitung ulang, termasuk ditimpa jadi 0 kalau memang
    // sudah tidak ada datanya lagi) — kolom sisi yang lain (margin, dst) sama
    // sekali tidak disentuh (pakai {merge:true}).
    const kolomSisi = sisi === 'mbs'
      ? ['setoranTutupMBS', 'mbsMasuk', 'modalCash']
      : ['setoranUmum', 'modalSusukMasuk', 'masukCash']
    const kodeTokoScope = semuaToko ? (daftarTokoParam || []).map((t) => t.kode) : [kodeTokoFilter]
    const semuaTanggal = semuaTanggalBulan(tahun, bulan).filter((t) => t <= akhir)
    const hasilTulisBalik = []
    kodeTokoScope.forEach((kode) => {
      if (!kode) return
      semuaTanggal.forEach((tanggal) => {
        const key = `${kode}|${tanggal}`
        const nilaiKolom = Object.fromEntries(kolomSisi.map((k) => [k, catatan[key]?.[k] || 0]))
        hasilTulisBalik.push({ kodeToko: kode, tanggal, ...nilaiKolom })
      })
    })
    await Promise.all(hasilTulisBalik.map((row) =>
      setDoc(doc(db, 'keuanganHarian', `${row.kodeToko}_${row.tanggal}`), row, { merge: true }).catch(() => {})
    ))

    return { records: Object.values(catatan), tulisBalik: hasilTulisBalik }
  }

  // PENTING soal kuota Firestore: data dimuat SEKALI saja (tombol "Muat
  // Ulang" manual), bukan onSnapshot — sama seperti sebelumnya, laporan ini
  // dibaca dari koleksi rangkuman 'keuanganHarian' (bukan scan data mentah),
  // jadi tetap ringan biarpun dipanggil ulang.
  // Penting: muatData() sendiri bisa MENULIS ke koleksi 'keuanganHarian'
  // (lihat tulis-balik di hitungKeuanganRawBulan) — kalau listener di bawah
  // ikut bereaksi ke tulisan itu sendiri, bisa jadi loop tak berhenti
  // (nulis -> ke-detect sebagai "aktivitas baru" -> muat ulang -> nulis lagi
  // -> ...). Flag ini dipakai listener untuk mengabaikan perubahan yang
  // terjadi SELAMA (dan sesaat setelah) muatData() sendiri sedang berjalan.
  const sedangMuatUlangRef = useRef(false)

  const muatData = async () => {
    sedangMuatUlangRef.current = true
    setLoading(true)
    setErrorMuat('')
    try {
      const [snapToko, snapKeuangan, snapKasOpname, snapMargin] = await Promise.all([
        getDocs(collection(db, 'toko')),
        getDocs(collection(db, 'keuanganHarian')),
        getDocs(collection(db, 'kasOpname')),
        getDocs(collection(db, 'marginHarian')),
      ])

      const daftarTokoBaru = snapToko.docs.map((d) => ({ id: d.id, ...d.data() }))
      let keuanganHarianBaru = snapKeuangan.docs.map((d) => d.data()).filter((r) => r.kodeToko && r.tanggal)
      setDaftarToko(daftarTokoBaru)
      setMarginHarian(snapMargin.docs.map((d) => d.data()).filter((r) => r.kodeToko && r.tanggal))

      // Saldo Tutup Toko diambil dari submit kasOpname TERAKHIR pada hari itu
      // (kalau toko sempat opname lebih dari sekali di tanggal yang sama) —
      // pakai createdAt untuk menentukan mana yang paling akhir.
      const map = {}
      const listKas = []
      snapKasOpname.docs.forEach((d) => {
        const k = d.data()
        if (!k.kodeToko || !k.tanggal) return
        listKas.push(k)
        const key = `${k.kodeToko}|${k.tanggal}`
        const waktuBaru = typeof k.createdAt === 'number' ? k.createdAt : 0
        const waktuLama = typeof map[key]?._waktu === 'number' ? map[key]._waktu : -1
        if (!map[key] || waktuBaru >= waktuLama) {
          map[key] = { fisikUmum: k.fisikUmum || 0, fisikSparepart: k.fisikSparepart || 0, _waktu: waktuBaru }
        }
      })
      setKasOpnameMap(map)
      setKasOpnameList(listKas)

      // Margin Belum Diambil: dari garapan yang masih di Hot dan BELUM final
      // diambil (status selain 'Selesai'/'Batal', keduanya sudah tercatat di
      // marginHarian lewat catatDeltaMargin). Hot biasanya cuma puluhan
      // dokumen, jadi aman di-fetch sekalian rincian pekerjaannya per garapan
      // untuk dijumlahkan jadi potensi margin per toko.
      const snapTrxHot = await getDocs(collection(db, 'transaksi'))
      const trxAktif = snapTrxHot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((t) => t.kodeToko && t.status !== 'Selesai' && t.status !== 'Batal')
      const potensi = {}
      await Promise.all(trxAktif.map(async (t) => {
        const snapPek = await getDocs(collection(db, 'transaksi', t.id, 'pekerjaan'))
        let modalTF = 0, modalCash = 0, modalStok = 0
        snapPek.docs.forEach((p) => {
          const d = p.data()
          modalTF += Number(d.modalTF) || 0
          modalCash += Number(d.modalCash) || 0
          modalStok += Number(d.modalStok) || 0
        })
        const masuk = (Number(t.bayarCash) || 0) + (Number(t.nominalTF) || 0)
        const modal = modalTF + modalCash + modalStok
        if (!potensi[t.kodeToko]) potensi[t.kodeToko] = { masuk: 0, modal: 0 }
        potensi[t.kodeToko].masuk += masuk
        potensi[t.kodeToko].modal += modal
      }))
      setPotensiPerToko(potensi)

      // Arus Kas Susuk/MBS: mode bulanan hitung ULANG dari data mentah (lihat
      // hitungKeuanganRawBulan) supaya selalu akurat; mode Setahun cukup
      // pakai 'keuanganHarian' yang sudah dimuat di atas (hindari scan berat
      // 1 tahun penuh). Dibatasi juga ke tabel yang SEDANG DILIHAT saja
      // (tabelAktif) — kalau lagi di tab "Margin Toko", tidak perlu hitung
      // arus kas mentah sama sekali; kalau di tab Susuk, tidak perlu baca
      // data khusus MBS (dan sebaliknya).
      if (customBulan !== 'SETAHUN' && (tabelAktif === 'arusKasSusuk' || tabelAktif === 'arusKasMbs')) {
        const sisi = tabelAktif === 'arusKasMbs' ? 'mbs' : 'susuk'
        const { records, tulisBalik } = await hitungKeuanganRawBulan(customTahun, customBulan, filterToko, sisi, daftarTokoBaru)
        setKeuanganRawBulan(records)

        // Terapkan juga hasil tulis-balik ke state 'keuanganHarian' LOKAL
        // (yang sudah kadung dimuat di atas SEBELUM hitung ulang ini jalan),
        // supaya kalau user langsung pindah ke mode "Setahun" di sesi yang
        // sama, angkanya sudah ikut ter-koreksi tanpa perlu reload halaman.
        const petaTulisBalik = {}
        tulisBalik.forEach((row) => { petaTulisBalik[`${row.kodeToko}|${row.tanggal}`] = row })
        const kolomSisi = sisi === 'mbs'
          ? ['setoranTutupMBS', 'mbsMasuk', 'modalCash']
          : ['setoranUmum', 'modalSusukMasuk', 'masukCash']
        const sudahAda = new Set(keuanganHarianBaru.map((r) => `${r.kodeToko}|${r.tanggal}`))
        keuanganHarianBaru = keuanganHarianBaru.map((r) => {
          const koreksi = petaTulisBalik[`${r.kodeToko}|${r.tanggal}`]
          if (!koreksi) return r
          const hasil = { ...r }
          kolomSisi.forEach((k) => { hasil[k] = koreksi[k] || 0 })
          return hasil
        })
        tulisBalik.forEach((row) => {
          const key = `${row.kodeToko}|${row.tanggal}`
          if (!sudahAda.has(key)) keuanganHarianBaru.push(row)
        })
      } else {
        setKeuanganRawBulan(null)
      }

      setKeuanganHarian(keuanganHarianBaru)
      setTerakhirDimuat(new Date())
    } catch (e) {
      setErrorMuat('Gagal memuat data. Coba klik Muat Ulang lagi. (' + (e?.message || '') + ')')
    }
    setLoading(false)
    // Jeda sebelum listener boleh bereaksi lagi, supaya "gema" dari tulisan
    // kita sendiri barusan (yang butuh beberapa saat sampai server-confirmed)
    // tidak ikut memicu muatData() lagi.
    setTimeout(() => { sedangMuatUlangRef.current = false }, 4000)
  }

  useEffect(() => {
    if (punyaAkses) muatData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punyaAkses])

  // Refresh OTOMATIS berbasis EVENT (bukan polling/interval buta) — hanya
  // aktif kalau filter yang sedang dilihat adalah bulan berjalan (bulan ini),
  // karena hanya bulan ini yang datanya masih bisa berubah (bulan-bulan yang
  // sudah lewat datanya permanen/final). Caranya: pasang listener onSnapshot
  // ke 2 koleksi rangkuman scope bulan+toko yang sedang difilter —
  // 'keuanganHarian' (SELALU langsung ditulis via catatDeltaKeuangan setiap
  // ada aktivitas setoran/modal/transaksi) dan 'marginHarian' (ditulis via
  // catatDeltaMargin setiap garapan selesai/diambil) — dua-duanya didengar
  // SEKALIGUS supaya aktivitas apapun kedeteksi, tidak peduli tab mana yang
  // sedang dilihat user. Tidak perlu dengar koleksi mentahnya langsung (lebih
  // hemat kuota). Begitu ada perubahan nyata terdeteksi -> panggil muatData()
  // supaya semua kartu/tabel ikut ter-hitung ulang dengan benar (termasuk
  // tulis-balik & saldo berkelanjutan).
  useEffect(() => {
    if (!punyaAkses) return
    if (customBulan === 'SETAHUN') return
    const ymDipilih = `${customTahun}-${String(customBulan).padStart(2, '0')}`
    if (ymDipilih !== ymSekarang) return

    const awal = `${customTahun}-${String(customBulan).padStart(2, '0')}-01`
    const akhirHari = new Date(customTahun, customBulan, 0).getDate()
    const akhir = `${customTahun}-${String(customBulan).padStart(2, '0')}-${String(akhirHari).padStart(2, '0')}`

    // Pasang listener ke 2 koleksi sekaligus: 'keuanganHarian' (sumber tab
    // Arus Kas Susuk & MBS) DAN 'marginHarian' (sumber tab Margin Toko) —
    // supaya aktivitas apapun yang mempengaruhi laporan ini terdeteksi,
    // TIDAK PEDULI tab mana yang sedang dilihat user (kalau cuma dengar
    // 'keuanganHarian' saja, garapan yang baru selesai/diambil hari ini
    // -> yang mempengaruhi 'marginHarian' -> tidak akan pernah kedengaran).
    const buatQuery = (namaKoleksi) => filterToko === 'Semua'
      ? query(collection(db, namaKoleksi), where('tanggal', '>=', awal), where('tanggal', '<=', akhir))
      : query(collection(db, namaKoleksi), where('kodeToko', '==', filterToko), where('tanggal', '>=', awal), where('tanggal', '<=', akhir))

    const buatListener = (namaKoleksi) => {
      // Snapshot PERTAMA saat listener baru dipasang selalu langsung nembak
      // (berisi seluruh data yang sudah ada), itu BUKAN aktivitas baru —
      // diabaikan supaya tidak muat ulang dobel dengan muatData() awal.
      const skipPertama = { current: true }
      return onSnapshot(buatQuery(namaKoleksi), (snap) => {
        if (skipPertama.current) {
          skipPertama.current = false
          return
        }
        if (sedangMuatUlangRef.current) return
        if (snap.docChanges().length > 0) muatData()
      }, () => {})
    }

    const unsubKeuangan = buatListener('keuanganHarian')
    const unsubMargin = buatListener('marginHarian')

    return () => { unsubKeuangan(); unsubMargin() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [punyaAkses, customBulan, customTahun, filterToko])

  // "Setahun": customBulan bisa berisi angka 1-12 (bulan biasa) atau string
  // 'SETAHUN' (opsi baru) — kalau 'SETAHUN' dipilih, laporan dikelompokkan
  // per BULAN (Januari s/d Desember) untuk 1 tahun penuh, bukan per tanggal.
  const modeSetahun = customBulan === 'SETAHUN'
  const ymAktif = `${customTahun}-${String(customBulan).padStart(2, '0')}`

  // Kalau bulan yang difilter adalah "bulan ini" (bulan berjalan), tanggal
  // yang ditampilkan cuma sampai hari ini saja (tanggal setelah hari ini
  // belum bisa ada datanya, jadi tidak perlu ditampilkan sebagai baris
  // kosong). Kalau bulan yang difilter adalah bulan yang akan datang,
  // tabelnya dikosongkan total (belum ada & tidak mungkin ada datanya).
  const daftarPeriode = useMemo(() => {
    if (modeSetahun) {
      return Array.from({ length: 12 }, (_, i) => `${customTahun}-${String(i + 1).padStart(2, '0')}`)
    }
    if (ymAktif > ymSekarang) return []
    const semuaHari = semuaTanggalBulan(customTahun, customBulan)
    if (ymAktif === ymSekarang) {
      const hariIni = Number(tanggalLokal().slice(8, 10))
      return semuaHari.slice(0, hariIni)
    }
    return semuaHari
  }, [modeSetahun, customTahun, customBulan, ymAktif])

  // Gabungkan baris-baris mentah (per kodeToko+tanggal) jadi 1 baris per
  // PERIODE (tanggal kalau mode bulanan, atau bulan kalau mode setahun):
  // kalau toko tertentu dipilih, tinggal ambil punya toko itu; kalau "Semua
  // Toko", jumlahkan seluruh toko pada periode yang sama. Periode yang tidak
  // ada datanya sama sekali tetap muncul (nilai 0) karena sumbernya
  // `daftarPeriode`, bukan cuma periode yang ada datanya.
  const agregasiPerTanggal = (records, kolomList) => {
    const peta = {}
    records
      .filter((r) => modeSetahun ? r.tanggal.slice(0, 4) === String(customTahun) : r.tanggal.slice(0, 7) === ymAktif)
      .filter((r) => filterToko === 'Semua' || r.kodeToko === filterToko)
      .forEach((r) => {
        const key = modeSetahun ? r.tanggal.slice(0, 7) : r.tanggal
        if (!peta[key]) peta[key] = {}
        kolomList.forEach((k) => {
          peta[key][k] = (peta[key][k] || 0) + (r[k] || 0)
        })
      })
    return daftarPeriode.map((periode) => ({
      tanggal: periode,
      ...Object.fromEntries(kolomList.map((k) => [k, peta[periode]?.[k] || 0])),
    }))
  }

  // Sumber Arus Kas Susuk/MBS: mode bulanan pakai hasil hitung ULANG dari
  // data mentah (keuanganRawBulan, lihat hitungKeuanganRawBulan di muatData),
  // mode Setahun pakai koleksi rangkuman 'keuanganHarian' seperti biasa.
  const sumberArusKas = modeSetahun ? keuanganHarian : (keuanganRawBulan || [])

  const barisBulanIni = useMemo(
    () => agregasiPerTanggal(sumberArusKas, [
      'masukCash', 'masukTF', 'modalTF', 'modalCash',
      'setoranUmum', 'setoranTutupMBS', 'modalSusukMasuk', 'mbsMasuk',
    ]),
    [sumberArusKas, ymAktif, filterToko, daftarPeriode, modeSetahun, customTahun]
  )

  // Daftar Margin Toko: SUMBER TERPISAH dari Arus Kas Toko — dari koleksi
  // 'marginHarian' (bukan 'keuanganHarian'), yang HANYA berisi garapan
  // berstatus 'Selesai'/'Batal' (keduanya sudah final & diambil) dan
  // tanggalnya merujuk ke tanggalDiambil, bukan tanggal pembayaran/modal
  // aktual. Ini disengaja supaya Margin Toko mencerminkan untung-rugi
  // garapan yang sudah tuntas, sedangkan Arus Kas Toko (di bawah) tetap
  // pakai tanggal aktual & semua data apa adanya tanpa memandang status
  // pengambilan.
  const barisMarginBulanIni = useMemo(
    () => agregasiPerTanggal(marginHarian, ['masukCash', 'masukTF', 'modalTF', 'modalCash', 'modalStok']),
    [marginHarian, ymAktif, filterToko, daftarPeriode, modeSetahun, customTahun]
  )

  // Daftar Margin Toko: Omset Cash/TF vs Modal TF/Cash -> Margin.
  const barisMargin = useMemo(() => barisMarginBulanIni.map((r) => {
    const omsetCash = r.masukCash || 0
    const omsetTF = r.masukTF || 0
    const modalTF = r.modalTF || 0
    const modalCash = r.modalCash || 0
    const margin = (omsetCash + omsetTF) - (modalTF + modalCash + (r.modalStok || 0))
    return { tanggal: r.tanggal, omsetCash, omsetTF, modalTF, modalCash, margin }
  }), [barisMarginBulanIni])

  // Potensi margin garapan yang belum diambil, dijumlahkan sesuai filter toko
  // yang sedang aktif (atau semua toko kalau filterToko === 'Semua').
  const marginBelumDiambil = useMemo(() => {
    return Object.entries(potensiPerToko)
      .filter(([kode]) => filterToko === 'Semua' || kode === filterToko)
      .reduce((acc, [, v]) => acc + (v.masuk - v.modal), 0)
  }, [potensiPerToko, filterToko])

  // Kartu kesimpulan khusus mode "Setahun" + tahun berjalan (tahun sekarang):
  // Margin Tahun Ini (realized, dari marginHarian), Margin Belum Diambil
  // (potensi dari garapan aktif), dan Margin Jika Diambil Semua (jumlah
  // keduanya) — supaya kelihatan proyeksi margin kalau semua backlog
  // beres diambil tahun ini juga.
  const tampilkanKartuTahunBerjalan = modeSetahun && customTahun === tahunSekarang

  const totalMargin = useMemo(() => barisMargin.reduce((acc, r) => {
    acc.omsetCash += r.omsetCash
    acc.omsetTF += r.omsetTF
    acc.modalTF += r.modalTF
    acc.modalCash += r.modalCash
    acc.margin += r.margin
    return acc
  }, { omsetCash: 0, omsetTF: 0, modalTF: 0, modalCash: 0, margin: 0 }), [barisMargin])

  // Daftar Arus Kas Toko: sisi Cash (Kas Susuk & Pemasukan) & sisi MBS (Kas
  // Modal Belanja Sp) — Saldo Seharusnya-nya BERKELANJUTAN (rolling), sama
  // seperti di halaman Kas Opname, supaya kedua laporan tidak pernah selisih:
  //  Cash: Saldo Seharusnya kemarin + Modal Susuk + Omset Cash - Setoran
  //  MBS : Saldo Seharusnya kemarin + MBS dari Pusat - MBS Terpakai - Setor Sisa MBS
  // "Kemarin" untuk baris PALING AWAL yang tampil = Saldo Awal periode (lihat
  // saldoAwalToko di bawah), diambil otomatis dari submit Kas Opname terakhir
  // SEBELUM periode ini.
  // Saldo Tutup Toko per tanggal: kalau toko tertentu dipilih, ambil punya
  // toko itu saja. Kalau "Semua Toko", jumlahkan saldo tutup semua toko yang
  // sudah submit Kas Opname pada tanggal itu (toko yang belum submit hari itu
  // tidak ikut dijumlahkan, bukan berarti dianggap 0).
  // Kalau mode setahun (periode = "YYYY-MM"), Saldo Tutup Toko dijumlahkan
  // dari seluruh submit Kas Opname sepanjang bulan itu (pendekatan yang sama
  // dengan penjumlahan "Semua Toko" per hari) — catatan: ini penjumlahan
  // saldo harian, bukan saldo akhir bulan, jadi dipakai sekadar gambaran
  // kasar untuk tampilan setahun.
  const saldoTutupPerTanggal = (periode) => {
    const cocokPeriode = (tgl) => modeSetahun ? tgl.slice(0, 7) === periode : tgl === periode
    if (filterToko !== 'Semua') {
      let cash = null, mbs = null
      Object.entries(kasOpnameMap).forEach(([key, opname]) => {
        const [kode, tgl] = key.split('|')
        if (kode !== filterToko || !cocokPeriode(tgl)) return
        cash = (cash || 0) + opname.fisikUmum
        mbs = (mbs || 0) + opname.fisikSparepart
      })
      return { cash, mbs }
    }
    let cash = null, mbs = null
    Object.entries(kasOpnameMap).forEach(([key, opname]) => {
      const [, tgl] = key.split('|')
      if (!cocokPeriode(tgl)) return
      cash = (cash || 0) + opname.fisikUmum
      mbs = (mbs || 0) + opname.fisikSparepart
    })
    return { cash, mbs }
  }

  // Saldo Awal (titik pijak Saldo Seharusnya berkelanjutan): fisik penutupan
  // dari submit Kas Opname TERAKHIR sebelum tanggal 1 periode yang sedang
  // ditampilkan — otomatis diambil, sama seperti "Saldo Kemarin" di halaman
  // Kas Opname. Kalau "Semua Toko", dijumlahkan dari saldo awal masing-masing
  // toko (independen per toko, baru dijumlahkan).
  const awalPeriode = modeSetahun
    ? `${customTahun}-01-01`
    : `${customTahun}-${String(customBulan).padStart(2, '0')}-01`

  const saldoAwalToko = (kodeToko) => {
    const punya = kasOpnameList.filter((k) => k.kodeToko === kodeToko && k.tanggal < awalPeriode)
    if (punya.length === 0) return { cash: 0, mbs: 0 }
    const tanggalTerbaru = punya.reduce((max, k) => (k.tanggal > max ? k.tanggal : max), punya[0].tanggal)
    const kandidat = punya.filter((k) => k.tanggal === tanggalTerbaru)
    const terakhir = kandidat.reduce((a, b) => ((b.createdAt || 0) > (a.createdAt || 0) ? b : a), kandidat[0])
    return { cash: terakhir.fisikUmum || 0, mbs: terakhir.fisikSparepart || 0 }
  }

  const saldoAwalCash = filterToko === 'Semua'
    ? daftarToko.reduce((sum, t) => sum + saldoAwalToko(t.kode).cash, 0)
    : saldoAwalToko(filterToko).cash
  const saldoAwalMBS = filterToko === 'Semua'
    ? daftarToko.reduce((sum, t) => sum + saldoAwalToko(t.kode).mbs, 0)
    : saldoAwalToko(filterToko).mbs

  // Saldo Seharusnya BERKELANJUTAN: Saldo Seharusnya baris sebelumnya (atau
  // Saldo Awal periode untuk baris pertama) + arus hari/bulan itu — bukan lagi
  // dihitung berdiri sendiri per baris.
  const barisArusKas = useMemo(() => {
    let runningCash = saldoAwalCash
    let runningMBS = saldoAwalMBS
    return barisBulanIni.map((r) => {
      const modalSusuk = r.modalSusukMasuk || 0
      const omsetCash = r.masukCash || 0
      const setoran = r.setoranUmum || 0
      runningCash = runningCash + modalSusuk + omsetCash - setoran
      const saldoSeharusnyaCash = runningCash

      const mbsDariPusat = r.mbsMasuk || 0
      const mbsTerpakai = r.modalCash || 0
      const setorSisaMBS = r.setoranTutupMBS || 0
      runningMBS = runningMBS + mbsDariPusat - mbsTerpakai - setorSisaMBS
      const saldoSeharusnyaMBS = runningMBS

      const { cash: saldoTutupCash, mbs: saldoTutupMBS } = saldoTutupPerTanggal(r.tanggal)

      return {
        tanggal: r.tanggal,
        modalSusuk, omsetCash, setoran, saldoSeharusnyaCash, saldoTutupCash,
        mbsDariPusat, mbsTerpakai, setorSisaMBS, saldoSeharusnyaMBS, saldoTutupMBS,
      }
    })
  }, [barisBulanIni, kasOpnameMap, filterToko, daftarToko, modeSetahun, saldoAwalCash, saldoAwalMBS])

  // Kartu ringkasan Arus Kas: total arus selama periode yang tampil, plus
  // Saldo Seharusnya & Saldo Tutup Toko TERAKHIR (baris paling akhir) — karena
  // saldonya berkelanjutan, baris terakhir itulah posisi kas paling update.
  const totalArusKas = useMemo(() => barisArusKas.reduce((acc, r) => {
    acc.modalSusuk += r.modalSusuk
    acc.omsetCash += r.omsetCash
    acc.setoran += r.setoran
    acc.mbsDariPusat += r.mbsDariPusat
    acc.mbsTerpakai += r.mbsTerpakai
    acc.setorSisaMBS += r.setorSisaMBS
    return acc
  }, { modalSusuk: 0, omsetCash: 0, setoran: 0, mbsDariPusat: 0, mbsTerpakai: 0, setorSisaMBS: 0 }), [barisArusKas])

  const arusKasTerakhir = barisArusKas.length > 0 ? barisArusKas[barisArusKas.length - 1] : null

  // Label kolom pertama tabel: "Hari, Tanggal" biasa, atau nama bulan saja
  // kalau mode setahun ("YYYY-MM" -> "Januari 2026").
  const formatPeriode = (periode) => {
    if (!modeSetahun) return formatHariTanggal(periode)
    const [th, bl] = periode.split('-')
    return `${BULAN_NAMA[Number(bl) - 1]} ${th}`
  }

  const warnaBanding = (seharusnya, tutup) => {
    if (tutup === null || tutup === undefined) return 'text-gray-300'
    return seharusnya === tutup ? 'text-green-600 font-semibold' : 'text-red-600 font-semibold'
  }

  if (!user) return null

  if (!punyaAkses) {
    return (
      <div className="p-6 text-center text-gray-400 text-sm">
        Halaman ini khusus untuk Owner & Manajemen (Finance).
      </div>
    )
  }

  const Th = ({ children, className = '' }) => (
    <th className={`border border-gray-200 px-2 py-1.5 text-xs font-semibold text-gray-500 bg-gray-50 whitespace-nowrap ${className}`}>{children}</th>
  )
  const Td = ({ children, className = '' }) => (
    <td className={`border border-gray-200 px-2 py-1 text-xs whitespace-nowrap ${className}`}>{children}</td>
  )
  const TdRp = ({ n, className = '' }) => (
    <Td className={`text-right ${(!n) ? 'text-gray-300' : ''} ${className}`}>{formatRp(n)}</Td>
  )
  const TdSaldo = ({ n, className = '' }) => (
    <Td className={`text-right ${className}`}>{n === null || n === undefined ? '-' : formatRp(n)}</Td>
  )

  return (
    <div className="p-4 max-w-screen-2xl mx-auto">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div>
          <h1 className="text-xl font-bold">Kontrol Keuangan Toko</h1>
          <p className="text-xs text-gray-400">
            Rangkuman uang keluar-masuk & arus kas toko untuk Finance — dihitung per tanggal dari koleksi rangkuman, bukan scan data mentah.
            {terakhirDimuat && ` Terakhir dimuat: ${jamWIB(terakhirDimuat, { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.`}
            {customBulan !== 'SETAHUN' && `${customTahun}-${String(customBulan).padStart(2, '0')}` === ymSekarang && ' Auto-refresh saat ada aktivitas baru (bulan berjalan).'}
          </p>
        </div>
        <button onClick={muatData} disabled={loading}
          className="bg-blue-600 text-white rounded px-3 py-1.5 text-xs font-medium hover:bg-blue-700 disabled:bg-gray-300">
          {loading ? 'Memuat...' : '🔄 Muat Ulang'}
        </button>
      </div>

      {errorMuat && (
        <div className="bg-red-50 border border-red-200 rounded p-2 text-xs text-red-600 mb-3">{errorMuat}</div>
      )}

      {/* Filter */}
      <div className="flex items-center gap-1.5 flex-wrap mb-3 bg-white rounded-lg shadow-sm p-2.5">
        <select value={filterToko} onChange={(e) => setFilterToko(e.target.value)}
          className="border rounded px-2 py-1.5 text-xs bg-white">
          <option value="Semua">Semua Toko</option>
          {daftarToko.map((t) => (
            <option key={t.id} value={t.kode}>{t.nama}</option>
          ))}
        </select>
        <select value={customBulan}
          onChange={(e) => setCustomBulan(e.target.value === 'SETAHUN' ? 'SETAHUN' : Number(e.target.value))}
          className="border rounded px-2 py-1.5 text-xs bg-white">
          <option value="SETAHUN">Setahun (Jan-Des)</option>
          {BULAN_NAMA.map((b, idx) => <option key={b} value={idx + 1}>{b}</option>)}
        </select>
        <select value={customTahun} onChange={(e) => setCustomTahun(Number(e.target.value))}
          className="border rounded px-2 py-1.5 text-xs bg-white">
          {DAFTAR_TAHUN.map((th) => <option key={th} value={th}>{th}</option>)}
        </select>

        <div className="flex gap-1 ml-auto">
          <button onClick={() => setTabelAktif('margin')}
            className={`text-xs px-3 py-1.5 rounded font-medium ${
              tabelAktif === 'margin' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border hover:bg-gray-50'
            }`}>
            Margin Toko
          </button>
          <button onClick={() => setTabelAktif('arusKasSusuk')}
            className={`text-xs px-3 py-1.5 rounded font-medium ${
              tabelAktif === 'arusKasSusuk' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border hover:bg-gray-50'
            }`}>
            Arus Kas Susuk
          </button>
          <button onClick={() => setTabelAktif('arusKasMbs')}
            className={`text-xs px-3 py-1.5 rounded font-medium ${
              tabelAktif === 'arusKasMbs' ? 'bg-blue-600 text-white' : 'bg-white text-gray-600 border hover:bg-gray-50'
            }`}>
            Arus Kas MBS
          </button>
        </div>
      </div>

      {/* Daftar Margin Toko */}
      {tabelAktif === 'margin' && (
      <div className="mb-4">
        <p className="font-semibold text-sm mb-1.5">Daftar Margin Toko</p>

        {/* Kartu ringkasan (kesimpulan dari data yang sedang tampil) */}
        {tampilkanKartuTahunBerjalan && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 mb-2">
            {[
              ['Margin Tahun Ini', totalMargin.margin, totalMargin.margin >= 0 ? 'text-green-700 font-bold' : 'text-red-700 font-bold', 'Dari garapan yang sudah tuntas diambil tahun ini.'],
              ['Margin Belum Diambil', marginBelumDiambil, 'text-amber-600 font-bold', 'Potensi dari garapan yang masih aktif / belum final diambil.'],
              ['Margin Jika Diambil Semua', totalMargin.margin + marginBelumDiambil, 'text-blue-700 font-bold', 'Margin tahun ini + potensi kalau semua backlog beres diambil.'],
            ].map(([label, n, warna, ket]) => (
              <div key={label} className="bg-white rounded-lg shadow-sm p-2.5">
                <p className="text-[11px] text-gray-400">{label}</p>
                <p className={`text-base ${warna}`}>{formatRp(n)}</p>
                <p className="text-[10px] text-gray-400 mt-0.5">{ket}</p>
              </div>
            ))}
          </div>
        )}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-2">
          {[
            ['Omset Cash', totalMargin.omsetCash, 'text-gray-700'],
            ['Omset TF', totalMargin.omsetTF, 'text-gray-700'],
            ['Modal TF', totalMargin.modalTF, 'text-red-500'],
            ['Modal Cash', totalMargin.modalCash, 'text-red-500'],
            ['Margin', totalMargin.margin, totalMargin.margin >= 0 ? 'text-green-700 font-bold' : 'text-red-700 font-bold'],
          ].map(([label, n, warna]) => (
            <div key={label} className="bg-white rounded-lg shadow-sm p-2.5">
              <p className="text-[11px] text-gray-400">{label}</p>
              <p className={`text-sm ${warna}`}>{formatRp(n)}</p>
            </div>
          ))}
        </div>

        <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th className="text-left">{modeSetahun ? 'Bulan' : 'Hari, Tanggal'}</Th>
                <Th>Omset Cash</Th>
                <Th>Omset TF</Th>
                <Th>Modal TF</Th>
                <Th>Modal Cash</Th>
                <Th>Margin</Th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Memuat data...</td></tr>
              ) : barisMargin.length === 0 ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Belum ada data untuk bulan ini.</td></tr>
              ) : (
                barisMargin.map((r, idx) => (
                  <tr key={`${r.tanggal}-${idx}`}>
                    <Td className="text-left">{formatPeriode(r.tanggal)}</Td>
                    <TdRp n={r.omsetCash} />
                    <TdRp n={r.omsetTF} />
                    <TdRp n={r.modalTF} />
                    <TdRp n={r.modalCash} />
                    <Td className={`text-right font-semibold ${r.margin >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatRp(r.margin)}</Td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Arus Kas Susuk */}
      {tabelAktif === 'arusKasSusuk' && (
      <div>
        <p className="font-semibold text-sm mb-1.5">Arus Kas Susuk</p>

        {/* Kartu ringkasan: total arus selama periode ini + posisi kas terakhir */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-2">
          {[
            ['Total Modal Susuk', totalArusKas.modalSusuk, 'text-gray-700'],
            ['Total Omset Cash', totalArusKas.omsetCash, 'text-gray-700'],
            ['Total Setoran', totalArusKas.setoran, 'text-red-500'],
            ['Saldo Seharusnya Terakhir', arusKasTerakhir?.saldoSeharusnyaCash ?? 0, 'text-blue-700 font-bold'],
            ['Saldo Tutup Toko Terakhir', arusKasTerakhir?.saldoTutupCash ?? null, warnaBanding(arusKasTerakhir?.saldoSeharusnyaCash, arusKasTerakhir?.saldoTutupCash)],
          ].map(([label, n, warna]) => (
            <div key={label} className="bg-white rounded-lg shadow-sm p-2.5">
              <p className="text-[11px] text-gray-400">{label}</p>
              <p className={`text-sm ${warna}`}>{n === null || n === undefined ? '-' : formatRp(n)}</p>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-gray-400 mb-1.5">
          Hijau = Saldo Seharusnya sama dengan Saldo Tutup Toko. Merah = ada selisih. Abu-abu (-) = toko belum submit Kas Opname hari itu.
        </p>
        <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th className="text-left">{modeSetahun ? 'Bulan' : 'Hari, Tanggal'}</Th>
                <Th>Modal Susuk</Th>
                <Th>Omset Cash</Th>
                <Th>Setoran</Th>
                <Th>Saldo Seharusnya</Th>
                <Th>Saldo Tutup Toko</Th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Memuat data...</td></tr>
              ) : barisArusKas.length === 0 ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Belum ada data untuk bulan ini.</td></tr>
              ) : (
                barisArusKas.map((r, idx) => (
                  <tr key={`${r.tanggal}-${idx}`}>
                    <Td className="text-left">{formatPeriode(r.tanggal)}</Td>
                    <TdRp n={r.modalSusuk} />
                    <TdRp n={r.omsetCash} />
                    <TdRp n={r.setoran} />
                    <Td className="text-right">{formatRp(r.saldoSeharusnyaCash)}</Td>
                    <TdSaldo n={r.saldoTutupCash} className={warnaBanding(r.saldoSeharusnyaCash, r.saldoTutupCash)} />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}

      {/* Arus Kas MBS */}
      {tabelAktif === 'arusKasMbs' && (
      <div>
        <p className="font-semibold text-sm mb-1.5">Arus Kas MBS</p>

        {/* Kartu ringkasan: total arus selama periode ini + posisi kas terakhir */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2 mb-2">
          {[
            ['Total MBS dari Pusat', totalArusKas.mbsDariPusat, 'text-gray-700'],
            ['Total MBS Terpakai', totalArusKas.mbsTerpakai, 'text-red-500'],
            ['Total Setor Sisa MBS', totalArusKas.setorSisaMBS, 'text-red-500'],
            ['Saldo Seharusnya Terakhir', arusKasTerakhir?.saldoSeharusnyaMBS ?? 0, 'text-blue-700 font-bold'],
            ['Saldo Tutup Toko Terakhir', arusKasTerakhir?.saldoTutupMBS ?? null, warnaBanding(arusKasTerakhir?.saldoSeharusnyaMBS, arusKasTerakhir?.saldoTutupMBS)],
          ].map(([label, n, warna]) => (
            <div key={label} className="bg-white rounded-lg shadow-sm p-2.5">
              <p className="text-[11px] text-gray-400">{label}</p>
              <p className={`text-sm ${warna}`}>{n === null || n === undefined ? '-' : formatRp(n)}</p>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-gray-400 mb-1.5">
          Hijau = Saldo Seharusnya sama dengan Saldo Tutup Toko. Merah = ada selisih. Abu-abu (-) = toko belum submit Kas Opname hari itu.
        </p>
        <div className="bg-white rounded-lg shadow-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr>
                <Th className="text-left">{modeSetahun ? 'Bulan' : 'Hari, Tanggal'}</Th>
                <Th>MBS dari Pusat</Th>
                <Th>MBS Terpakai</Th>
                <Th>Setor Sisa MBS</Th>
                <Th>Saldo Seharusnya</Th>
                <Th>Saldo Tutup Toko</Th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Memuat data...</td></tr>
              ) : barisArusKas.length === 0 ? (
                <tr><td colSpan={6} className="text-center text-gray-400 py-8 text-xs">Belum ada data untuk bulan ini.</td></tr>
              ) : (
                barisArusKas.map((r, idx) => (
                  <tr key={`${r.tanggal}-${idx}`}>
                    <Td className="text-left">{formatPeriode(r.tanggal)}</Td>
                    <TdRp n={r.mbsDariPusat} />
                    <TdRp n={r.mbsTerpakai} />
                    <TdRp n={r.setorSisaMBS} />
                    <Td className="text-right">{formatRp(r.saldoSeharusnyaMBS)}</Td>
                    <TdSaldo n={r.saldoTutupMBS} className={warnaBanding(r.saldoSeharusnyaMBS, r.saldoTutupMBS)} />
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
      )}
    </div>
  )
}
