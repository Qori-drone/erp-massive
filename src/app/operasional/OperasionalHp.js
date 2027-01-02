'use client'

// Tampilan HP halaman Operasional (gaya sama dengan Pendapatan): pilihan toko
// di bar atas, satu kartu ringkasan per bulan (total + per akun akuntansi, lihat lib/akunOperasional.js), lalu daftar
// biaya per tanggal yang bisa dilipat. Input lewat tombol + di bar atas; ketuk
// baris biaya untuk mengubah / menghapus. Desktop memakai tampilan di page.js.
// Khusus biaya TOKO: biaya operasional pusat (kodeToko 'PUSAT') sengaja tidak
// ikut di sini — nanti punya halaman & kategori sendiri.
//
// Akun toko (prop `tokoSendiri`, lihat OperasionalToko.js) memakai tampilan yang
// sama di HP & desktop, tapi hanya untuk biaya yang dibayar dari kas Operasional
// dan Stok tokonya sendiri: pilihan toko, asal uang, dan akun tidak ditampilkan.
import { namaToko } from '@/lib/tim'
import { tokoBerlaku, tokoDiPeriode, tokoUntukIsi } from '@/lib/tokoAktif'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { arrayUnion, deleteField, doc, updateDoc } from 'firebase/firestore'
import { db } from '@/lib/firebase'
import PilihUnit from '@/components/PilihUnit'
import PilihTokoSparepart from '@/components/PilihTokoSparepart'
import { urutkanKategori } from '@/lib/kategoriOperasional'
import { AKUN_BEBAN, AKUN_BUKAN_BEBAN, AKUN_DIMUKA, akunBawaan, bagianAkun, labelAkun, ringkasAkun } from '@/lib/akunOperasional'
import { AKUN_STOK, adaPemakaian, totalPakai, totalRetur } from '@/lib/stok'
import { DIBAYAR, MULAI_OPERASIONAL, dibayarBawaan, dibayarDari, isiDibayar, simpanBiaya } from '@/lib/operasional'
import { KATEGORI_LANGGANAN } from '@/lib/langganan'
import { muatCatatan } from '@/lib/operasionalBulanan'
import { ANGSURAN_KUR, KATEGORI_BUNGA_KUR, KATEGORI_KUR, jadwalKur } from '@/lib/kur'
import { bulanWIB, jamDicatat, tanggalWIB } from '@/lib/tanggal'

const BULAN_AWAL = '2025-01'
const NAMA_BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']
const NAMA_BULAN_PANJANG = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
// Ruko ikut dihitung sebagai Langganan di ringkasan & saringannya.
const satukan = (b) => (b.akun === 'Sewa' ? { ...b, akun: 'Langganan' } : b)
const SEMUA = '' // akun kosong = semua biaya
const PERLU_CEK = '?' // hanya catatan yang masih perlu dilengkapi

const formatRp = (n) => `${n < 0 ? '-' : ''}Rp ${Math.abs(n || 0).toLocaleString('id-ID')}`
const angka = (s) => Number(String(s || '').replace(/\D/g, '')) || 0
const labelBulan = (b) => { const [y, m] = b.split('-').map(Number); return `${NAMA_BULAN_PANJANG[m - 1]} ${y}` }
const labelTanggal = (iso) => {
  const [y, m, d] = iso.split('-').map(Number)
  return `${HARI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${d} ${NAMA_BULAN[m - 1]}`
}
const geserBulan = (b, n) => {
  const [y, m] = b.split('-').map(Number)
  const i = y * 12 + (m - 1) + n
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
}
const ambilSlotSubjudul = () => document.getElementById('slot-subjudul-hp')
const tanpaLangganan = () => () => {}

function Ikon({ d, className }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.2" className={className} aria-hidden="true">
      <path d={d} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Lembar({ judul, onTutup, onKembali, children }) {
  return (
    <div className="fixed inset-0 z-[80] bg-black/50 flex items-end md:items-center md:justify-center" onClick={onTutup}>
      <div role="dialog" aria-label={judul} onClick={(e) => e.stopPropagation()}
        className="w-full max-h-[88dvh] flex flex-col bg-white rounded-t-3xl md:rounded-3xl md:max-w-md shadow-2xl px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div aria-hidden="true" className="mx-auto mb-2 h-1 w-10 shrink-0 rounded-full bg-gray-200" />
        <div className="shrink-0 flex items-center gap-2 mb-3">
          {onKembali && (
            <button type="button" onClick={onKembali} aria-label="Kembali" className="w-8 h-8 -ml-2 grid place-items-center rounded-full text-gray-500 active:bg-gray-100">
              <Ikon d="M12.5 5l-5 5 5 5" className="w-4 h-4" />
            </button>
          )}
          <p className="flex-1 min-w-0 truncate text-[16px] font-semibold text-gray-900">{judul}</p>
          <button type="button" onClick={onTutup} aria-label="Tutup"
            className="shrink-0 w-8 h-8 -mr-1 rounded-full bg-gray-100 grid place-items-center text-gray-500 active:bg-gray-200">
            <Ikon d="M5.5 5.5l9 9M14.5 5.5l-9 9" className="w-4 h-4" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

// Asal uangnya ditampilkan mulai Jan 2027 (sejak dipakai menghitung kas).
const labelBayar = (b) => (b.nonTunai && (b.returDari || b.amortisasi) ? 'tidak mengurangi kas' : b.returDari && b.tukar ? 'ditukar' + (b.saldo ? `, sisa nyaldo ${b.saldoToko}` : '') : b.saldo ? `saldo ${b.saldoToko}` : b.tukar ? 'hasil tukar' : b.nonTunai ? 'sudah dibayar di muka' : b.tanggal >= `${MULAI_OPERASIONAL}-01` ? DIBAYAR[dibayarDari(b)] : '')

// Belanja stok: nama barangnya; retur / hangus: keterangannya.
const judulBiaya = (b) => (b.returDari && b.keterangan) || b.stokNama || b.sub || b.kategori
const keteranganBiaya = (b) => (b.returDari || b.stokNama ? '' : b.keterangan)
// Popup input / ubah biaya. awal.id terisi = mengubah catatan yang ada.
function LembarBiaya({ awal, tokoSendiri, daftarToko, daftarKategori, onTutup, onTersimpan }) {
  const tokoIsi = tokoUntukIsi(daftarToko.map((t) => t.kode), awal.id && awal.kodeToko)
  const [isian, setF] = useState(awal)
  // Tinggal satu toko yang buka: langsung terisi, tidak perlu dipilih.
  const f = tokoSendiri || tokoIsi.includes(isian.kodeToko) ? isian : { ...isian, kodeToko: tokoIsi.length === 1 ? tokoIsi[0] : '' }
  const [langkah, setLangkah] = useState('') // '' formulir | 'kategori' | 'sub'
  const [cari, setCari] = useState('')
  const [pilihNama, setPilihNama] = useState(false)
  const [pilihToko, setPilihToko] = useState(false)
  const [sibuk, setSibuk] = useState(false)
  const ubah = (x) => setF((p) => ({ ...p, ...x }))
  // Akun 'Persediaan sparepart' = belanja stok: perlu nama & jumlah barang (lib/stok.js).
  const akunIni = f.akun || (f.kategori ? akunBawaan(f) : '')
  const stok = akunIni === AKUN_STOK
  // Dibayar toko (kas Operasional dan Stok) atau pusat. Belum dipilih = ikut tebakan
  // menurut kategorinya; catatan lama yang terbagi dua dibiarkan kalau tidak diubah.
  const terbagi = !!awal.id && angka(awal.cash) > 0 && angka(awal.tfPusat) > 0 && angka(f.jumlah) === awal.jumlah && !f.dibayar
  const dariSaldo = !!awal.saldo // pembayarannya tidak diubah di sini
  const dibayar = tokoSendiri ? 'toko' : f.dibayar || dibayarDari(awal) || (f.kategori && !terbagi ? dibayarBawaan(f) : '')
  // Angsuran KUR baru: otomatis dipisah jadi pokok & bunga (lib/kur.js).
  const kur = !awal.id && f.kategori === KATEGORI_KUR && angka(f.jumlah) === ANGSURAN_KUR ? jadwalKur(f.tanggal) : null
  const bisa = angka(f.jumlah) > 0 && f.kodeToko && f.kategori && f.tanggal && !sibuk
    && (!stok || ((f.stokNama || '').trim() && angka(f.stokQty) > 0 && (awal.id || f.beliDi)))

  const simpan = async () => {
    if (!bisa) return
    const terpakai = totalPakai(awal).qty + totalRetur(awal).qty + angka(awal.stokKeluar)
    if (adaPemakaian(awal) && (!stok || f.kodeToko !== awal.kodeToko)) { alert('Stok ini sudah dipakai di transaksi, jadi akun dan tokonya tidak bisa diganti.'); return }
    if (stok && angka(f.stokQty) < terpakai) { alert(`Sudah terpakai ${terpakai}, jumlah barang tidak bisa kurang dari itu.`); return }
    if (dariSaldo && (angka(f.jumlah) !== awal.jumlah || f.kodeToko !== awal.kodeToko)) { alert('Dibayar dari saldo toko sparepart. Kalau harganya salah, hapus lalu catat ulang lewat halaman Stok.'); return }
    setSibuk(true)
    const data = {
      kodeToko: f.kodeToko, frekuensi: f.frekuensi, grup: f.grup, kategori: f.kategori, sub: f.sub || '',
      akun: akunIni, jumlah: angka(f.jumlah), keterangan: (f.keterangan || '').trim(), tanggal: f.tanggal,
      ...(terbagi || dariSaldo || awal.nonTunai ? {} : isiDibayar(dibayar, angka(f.jumlah))),
      ...(tokoSendiri && !awal.id ? { olehToko: true } : {}),
      ...(stok ? { stokNama: f.stokNama.trim(), stokQty: angka(f.stokQty), beliDi: f.beliDi || '', ...f.barang } : {}),
    }
    try {
      if (kur) {
        const bagian = (nominal) => ({ ...data, jumlah: nominal, ...isiDibayar(dibayar, nominal), keterangan: data.keterangan || `Angsuran ke-${kur.ke}` })
        await simpanBiaya(null, bagian(kur.pokok))
        await simpanBiaya(null, { ...bagian(kur.bunga), kategori: KATEGORI_BUNGA_KUR, sub: '', akun: 'Beban keuangan' })
      } else await simpanBiaya(awal.id ? awal : null, awal.perluCek ? { ...data, perluCek: deleteField() } : data)
      onTersimpan(data)
    } catch (e) {
      setSibuk(false)
      alert('Gagal menyimpan: ' + e.message)
    }
  }
  const hapus = async () => {
    if (adaPemakaian(awal)) { alert('Stok ini sudah dipakai di transaksi. Hapus dulu dari pekerjaannya.'); return }
    if (!confirm(`Hapus biaya ${f.kategori} ${formatRp(awal.jumlah)}?`)) return
    setSibuk(true)
    try {
      await simpanBiaya(awal, null)
      onTutup()
    } catch (e) {
      setSibuk(false)
      alert('Gagal menghapus: ' + e.message)
    }
  }

  const katIni = daftarKategori.find((k) => k.nama === f.kategori)
  // Pilih kategori (sekalian sub-nya kalau diketuk dari hasil pencarian).
  const pilih = (k, sub) => {
    const ganti = k.nama !== f.kategori
    ubah({
      sub: sub ?? (ganti ? '' : f.sub || ''),
      ...(ganti ? { kategori: k.nama, grup: k.grup, frekuensi: k.frekuensi, akun: akunBawaan(k) } : {}),
      ...(ganti && k.nama === KATEGORI_KUR && !awal.id && !angka(f.jumlah) ? { jumlah: ANGSURAN_KUR } : {}),
    })
    setCari('')
    // Belanja stok: langsung memilih barangnya, tidak mengetik.
    const barang = akunBawaan(k) === AKUN_STOK
    if (barang) setPilihNama(true)
    setLangkah(sub === undefined && k.sub?.length && !barang ? 'sub' : '')
  }
  // Sub yang belum ada ikut disimpan di kategorinya, jadi lain kali tinggal diketuk.
  const tambahSub = async () => {
    const baru = cari.trim().replace(/\s+/g, ' ').replace(/,/g, ' ')
    if (!baru || !katIni) return
    const ada = (katIni.sub || []).find((s) => s.toLowerCase() === baru.toLowerCase())
    pilih(katIni, ada || baru)
    if (!ada) updateDoc(doc(db, 'kategoriOperasional', katIni.id), { sub: arrayUnion(baru) }).catch((e) => alert('Sub kategori gagal disimpan: ' + e.message))
  }

  if (langkah === 'sub' && katIni) {
    return (
      <Lembar judul={katIni.nama} onTutup={onTutup} onKembali={() => { setCari(''); setLangkah('kategori') }}>
        <form onSubmit={(e) => { e.preventDefault(); tambahSub() }} className="shrink-0 h-11 pl-3.5 pr-1.5 flex items-center gap-2 rounded-xl bg-gray-100">
          <input value={cari} maxLength={40} onChange={(e) => setCari(e.target.value)} placeholder="Tulis yang belum ada" aria-label="Sub kategori baru" className="flex-1 min-w-0 bg-transparent outline-none" />
          <button type="submit" disabled={!cari.trim()} className="shrink-0 h-8 px-3 rounded-lg text-[13px] font-medium text-blue-600 disabled:text-gray-300">Tambah</button>
        </form>
        <div className="mt-2 h-[60dvh] overflow-y-auto overscroll-contain">
          {[...(katIni.sub || []), ...(f.sub && !(katIni.sub || []).includes(f.sub) ? [f.sub] : []), ''].map((s) => (
            <button key={s || '-'} type="button" onClick={() => pilih(katIni, s)}
              className={`w-full px-3 py-2.5 rounded-lg text-left text-sm active:bg-gray-100 ${s && s === f.sub ? 'bg-blue-50 text-blue-600 font-medium' : s ? 'text-gray-800' : 'text-gray-400'}`}>
              {s || 'Tanpa sub kategori'}
            </button>
          ))}
        </div>
      </Lembar>
    )
  }
  if (langkah) {
    const q = cari.trim().toLowerCase()
    // Satu pintu (owner, 2 Jan 2027): belanja stok & langganan hanya dicatat di tabnya
    // sendiri. Bunga KUR dicatat otomatis dari Angsuran KUR. Hanya tampil kalau
    // catatan yang sedang diubah memang memakainya.
    const punyaTab = (k) => k.nama === KATEGORI_LANGGANAN || akunBawaan(k) === AKUN_STOK
    const urut = urutkanKategori(daftarKategori.filter((k) => f.kategori === k.nama || (k.nama !== KATEGORI_BUNGA_KUR && !punyaTab(k))))
    const cocok = urut.filter((k) => !q || `${k.nama} ${k.grup}`.toLowerCase().includes(q))
    const cocokSub = q ? urut.flatMap((k) => (k.sub || []).filter((s) => s.toLowerCase().includes(q)).map((s) => [k, s])) : []
    const perGrup = {}
    cocok.forEach((k) => { (perGrup[k.grup] ||= []).push(k) })
    return (
      <Lembar judul="Pilih kategori" onTutup={onTutup} onKembali={() => { setCari(''); setLangkah('') }}>
        <input type="search" value={cari} onChange={(e) => setCari(e.target.value)} placeholder="Cari, misal: dextone" aria-label="Cari kategori"
          className="shrink-0 h-11 px-3.5 rounded-xl bg-gray-100 outline-none" />
        <div className="mt-2 h-[60dvh] overflow-y-auto overscroll-contain">
          {cocokSub.map(([k, s]) => (
            <button key={`${k.id}|${s}`} type="button" onClick={() => pilih(k, s)} className="w-full px-3 py-2 rounded-lg text-left active:bg-gray-100">
              <span className="block text-sm text-gray-800">{s}</span><span className="block text-xs text-gray-400">{k.nama}</span>
            </button>
          ))}
          {Object.keys(perGrup).map((g) => (
            <div key={g} className="mt-2">
              <p className="px-1 py-1 text-xs font-medium text-gray-500">{g}</p>
              {perGrup[g].map((k) => (
                <button key={k.id} type="button" onClick={() => pilih(k)}
                  className={`w-full px-3 py-2.5 rounded-lg flex items-center gap-3 text-left text-sm active:bg-gray-100 ${k.nama === f.kategori ? 'bg-blue-50 text-blue-600 font-medium' : 'text-gray-800'}`}>
                  <span className="flex-1 min-w-0 truncate">{k.nama}</span>
                  {k.sub?.length > 0 && <Ikon d="M7.5 5l5 5-5 5" className="w-3.5 h-3.5 shrink-0 text-gray-300" />}
                </button>
              ))}
            </div>
          ))}
          {cocok.length + cocokSub.length === 0 && <p className="py-10 text-center text-sm text-gray-400">Kategori tidak ditemukan.</p>}
          <p data-satu-pintu className="px-1 pt-4 pb-2 text-[13px] text-gray-400">Sparepart dicatat di tab Stok, langganan di tab Langganan.</p>
        </div>
      </Lembar>
    )
  }

  return (
    <>
    <Lembar judul={awal.id ? 'Ubah Biaya' : 'Biaya Baru'} onTutup={() => !sibuk && onTutup()}>
      <div className="overflow-y-auto">
        {!tokoSendiri && tokoIsi.length > 1 && <div role="radiogroup" aria-label="Toko" className="mb-3 flex gap-1.5">
          {tokoIsi.map((k) => (
            <button key={k} type="button" role="radio" aria-checked={f.kodeToko === k} onClick={() => ubah({ kodeToko: k })}
              className={`flex-1 h-10 rounded-xl text-sm ${f.kodeToko === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>
              {namaToko(k)}
            </button>
          ))}
        </div>}
        <label className="flex items-baseline gap-2 border-b border-gray-200 pb-1.5 focus-within:border-blue-500">
          <span className="text-gray-400">Rp</span>
          <input type="text" inputMode="numeric" aria-label="Jumlah" placeholder="0" value={angka(f.jumlah) ? angka(f.jumlah).toLocaleString('id-ID') : ''}
            onChange={(e) => ubah({ jumlah: angka(e.target.value) })}
            className="flex-1 min-w-0 bg-transparent outline-none text-[22px]! font-semibold tabular-nums text-gray-900" />
        </label>
        {!tokoSendiri && !awal.nonTunai && !dariSaldo && <div role="radiogroup" aria-label="Dibayar dari" className="mt-3 flex flex-wrap gap-1.5">
          <span className="w-full text-[13px] text-gray-500">Dibayar dari</span>
          {Object.entries(DIBAYAR).map(([k, label]) => (
            <button key={k} type="button" role="radio" aria-checked={dibayar === k} onClick={() => ubah({ dibayar: k })}
              className={`flex-1 h-9 rounded-full text-[13px] ${dibayar === k ? 'bg-blue-600 text-white font-medium' : 'bg-gray-100 text-gray-600'}`}>{label}</button>
          ))}
        </div>}
        <div className="mt-2 divide-y divide-gray-100">
          <button type="button" onClick={() => setLangkah('kategori')} aria-label="Kategori" className="w-full h-12 flex items-center gap-3 text-left">
            <span className="shrink-0 w-24 text-sm text-gray-500">Kategori</span>
            <span className={`flex-1 min-w-0 truncate text-right text-sm ${f.kategori ? 'text-gray-900' : 'text-blue-600'}`}>{f.kategori || 'Pilih'}</span>
            <Ikon d="M7.5 5l5 5-5 5" className="w-3.5 h-3.5 shrink-0 text-gray-300" />
          </button>
          {katIni && !stok && (
            <button type="button" onClick={() => setLangkah('sub')} aria-label="Sub kategori" className="w-full h-12 flex items-center gap-3 text-left">
              <span className="shrink-0 w-24 text-sm text-gray-500">Sub kategori</span>
              <span className={`flex-1 min-w-0 truncate text-right text-sm ${f.sub ? 'text-gray-900' : 'text-gray-400'}`}>{f.sub || 'Opsional'}</span>
              <Ikon d="M7.5 5l5 5-5 5" className="w-3.5 h-3.5 shrink-0 text-gray-300" />
            </button>
          )}
          {f.kategori && !tokoSendiri && (
            <label className="h-12 flex items-center gap-3">
              <span className="shrink-0 w-24 text-sm text-gray-500">Akun</span>
              <span className="relative flex-1 min-w-0 flex items-center justify-end gap-3">
                <select aria-label="Akun" value={f.akun || akunBawaan(f)} onChange={(e) => ubah({ akun: e.target.value })}
                  className="appearance-none min-w-0 max-w-full bg-transparent outline-none truncate text-right text-sm! text-gray-900">
                  <optgroup label="Beban">{AKUN_BEBAN.map((a) => <option key={a} value={a}>{labelAkun(a)}</option>)}</optgroup>
                  <optgroup label="Bukan beban">{AKUN_BUKAN_BEBAN.map((a) => <option key={a} value={a}>{a}</option>)}</optgroup>
                </select>
                <Ikon d="M5 8l5 5 5-5" className="pointer-events-none w-3.5 h-3.5 shrink-0 text-gray-300" />
              </span>
            </label>
          )}
          {stok && <>
            <button type="button" aria-label="Nama barang" onClick={() => setPilihNama(true)} className="w-full min-h-12 py-2 flex items-center gap-3 text-left">
              <span className="shrink-0 w-24 text-sm text-gray-500">Nama barang</span>
              <span className={`flex-1 min-w-0 break-words text-right text-sm ${f.stokNama ? 'text-gray-900' : 'text-blue-600'}`}>{f.stokNama || 'Pilih'}</span>
              <Ikon d="M7.5 5l5 5-5 5" className="w-3.5 h-3.5 shrink-0 text-gray-300" />
            </button>
            <button type="button" aria-label="Beli di" onClick={() => setPilihToko(true)} className="w-full h-12 flex items-center gap-3 text-left">
              <span className="shrink-0 w-24 text-sm text-gray-500">Beli di</span>
              <span className={`flex-1 min-w-0 truncate text-right text-sm ${f.beliDi ? 'text-gray-900' : 'text-blue-600'}`}>{f.beliDi || 'Pilih'}</span>
              <Ikon d="M7.5 5l5 5-5 5" className="w-3.5 h-3.5 shrink-0 text-gray-300" />
            </button>
            <label className="h-12 flex items-center gap-3">
              <span className="shrink-0 w-24 text-sm text-gray-500">Jumlah barang</span>
              <input type="text" aria-label="Jumlah barang" placeholder="0" value={f.stokQty || ''} inputMode="numeric" onChange={(e) => ubah({ stokQty: angka(e.target.value) })}
                className="flex-1 min-w-0 bg-transparent outline-none text-right text-sm! text-gray-900" />
            </label>
          </>}
          <label className="h-12 flex items-center gap-3">
            <span className="shrink-0 w-24 text-sm text-gray-500">Tanggal</span>
            <input type="date" aria-label="Tanggal" value={f.tanggal} min={`${tokoSendiri ? MULAI_OPERASIONAL : BULAN_AWAL}-01`} max={tanggalWIB()} onChange={(e) => ubah({ tanggal: e.target.value })}
              className="ml-auto min-w-0 bg-transparent outline-none text-sm! text-gray-900" />
          </label>
          <label className="h-12 flex items-center gap-3">
            <span className="shrink-0 w-24 text-sm text-gray-500">Keterangan</span>
            <input type="text" aria-label="Keterangan" placeholder="Opsional" value={f.keterangan} onChange={(e) => ubah({ keterangan: e.target.value })}
              className="flex-1 min-w-0 bg-transparent outline-none text-right text-sm! text-gray-900" />
          </label>
        </div>
        {kur && <p className="mt-2 px-3 py-2 rounded-lg bg-gray-50 text-[13px] text-gray-500">Angsuran ke-{kur.ke} dari 36, otomatis dipisah: pokok {formatRp(kur.pokok)}, bunga {formatRp(kur.bunga)}.</p>}
        {awal.perluCek && <p className="mt-2 px-3 py-2 rounded-lg bg-amber-50 text-[13px] text-amber-800">Perlu dilengkapi: {awal.perluCek}</p>}
        <div className="mt-3 flex gap-2">
          {awal.id && (
            <button type="button" onClick={hapus} disabled={sibuk} className="h-12 px-5 rounded-xl text-sm font-medium text-red-600 bg-red-50 active:bg-red-100">Hapus</button>
          )}
          <button type="button" onClick={simpan} disabled={!bisa}
            className="flex-1 h-12 rounded-xl text-sm font-semibold bg-blue-600 text-white active:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-400">
            {sibuk ? 'Menyimpan…' : 'Simpan'}
          </button>
        </div>
      </div>
    </Lembar>
    {pilihNama && <PilihUnit untuk="stok" onPilih={(x) => ubah({ stokNama: x.nama, sub: x.part, barang: { stokJenis: x.jenisUnit, stokUniversal: x.universal } })} onTutup={() => setPilihNama(false)} />}
    {pilihToko && <PilihTokoSparepart judul="Beli di mana?" onPilih={(x) => ubah({ beliDi: x })} onTutup={() => setPilihToko(false)} />}
    </>
  )
}

export default function OperasionalHp({ daftarBiaya, daftarKategori, daftarToko, toko: pilihanToko, setToko, bulan, setBulan, onKelolaKategori, tokoSendiri }) {
  const tokoAda = useMemo(() => tokoDiPeriode(daftarToko.map((t) => t.kode), bulan), [daftarToko, bulan])
  const toko = tokoSendiri ? pilihanToko : tokoBerlaku(pilihanToko, tokoAda, 'Semua')
  const bulanAwal = tokoSendiri ? MULAI_OPERASIONAL : BULAN_AWAL
  const [grup, setGrup] = useState(SEMUA)
  const [terbuka, setTerbuka] = useState(() => new Set())
  const [pilihBulan, setPilihBulan] = useState(false)
  const [lembar, setLembar] = useState(null)
  const slotSubjudul = useSyncExternalStore(tanpaLangganan, ambilSlotSubjudul, () => null)
  const bulanIni = bulanWIB()
  const tutupSemua = () => setTerbuka(new Set())
  const gantiBulan = (b) => { setBulan(b); setGrup(SEMUA); tutupSemua(); setPilihBulan(false) }

  // Tombol "+" di bar atas.
  useEffect(() => {
    const buka = () => setLembar({
      kodeToko: toko === 'Semua' ? '' : toko, frekuensi: '', grup: '', kategori: '', sub: '', jumlah: '', keterangan: '', tanggal: tanggalWIB(),
    })
    window.addEventListener('erp:operasional-baru', buka)
    return () => window.removeEventListener('erp:operasional-baru', buka)
  }, [toko])

  const biaya = useMemo(() => (daftarBiaya || []).filter((b) =>
    b.kodeToko !== 'PUSAT' && (toko === 'Semua' || b.kodeToko === toko) && b.tanggal?.startsWith(bulan)), [daftarBiaya, toko, bulan])
  // Jatah bulanan langganan dihitung seperti biaya biasa, kecuali di bulan
  // pembayarannya: di sana sudah termasuk dalam catatan bayarnya. Total atas, per
  // akun, dan per hari semuanya memakai `hitung` supaya angkanya selalu cocok.
  const { akun, hitung, termasuk } = useMemo(() => {
    const dibayarIni = new Set(biaya.filter((b) => b.akun === AKUN_DIMUKA && b.langgananKode).map((b) => b.langgananKode))
    const termasuk = (b) => !!b.amortisasi && dibayarIni.has(b.langgananKode)
    const hitung = (b) => satukan(b.amortisasi && !termasuk(b) ? { ...b, jumlah: b.amortisasi, amortisasi: 0 } : b)
    return { akun: ringkasAkun(biaya.map(hitung)), hitung, termasuk }
  }, [biaya])
  const total = akun.totalBeban + akun.totalBukan
  const perGrup = tokoSendiri ? [] : [...akun.beban, ...akun.bukan]
  const perluCek = tokoSendiri ? [] : biaya.filter((b) => b.perluCek)
  // Akun yang dipilih bisa hilang (mis. catatan terakhirnya dihapus) -> kembali ke semua.
  const grupAktif = perGrup.some(([g]) => g === grup) || (grup === PERLU_CEK && perluCek.length) ? grup : SEMUA
  const isi = grupAktif === SEMUA ? biaya.filter((b) => !termasuk(b)) : grupAktif === PERLU_CEK ? perluCek : biaya.filter((b) => bagianAkun(hitung(b)).some(([a]) => a === grupAktif))
  const nilai = (b) => (perGrup.some(([g]) => g === grupAktif) ? bagianAkun(hitung(b)).reduce((s, [a, n]) => s + (a === grupAktif ? n : 0), 0) : hitung(b).jumlah || 0)
  const kelompok = Object.entries(isi.reduce((m, b) => { (m[b.tanggal] ||= []).push(b); return m }, {}))
    .sort((a, b) => b[0].localeCompare(a[0]))
    // Dalam satu hari: urut waktu pencatatannya, dari yang pertama.
    .map(([tgl, baris]) => ({ tgl, baris: [...baris].sort((a, b) => (a.dicatat || '').localeCompare(b.dicatat || '')), total: baris.reduce((s, b) => s + nilai(b), 0) }))
  const ket = (b) => (tokoSendiri ? [jamDicatat(b), (b.sub || b.stokNama) && b.kategori, keteranganBiaya(b)].filter(Boolean).join(' · ') : [jamDicatat(b), b.stokNama ? '' : b.sub && b.kategori, toko === 'Semua' && b.kodeToko, labelBayar(b), b.olehToko && 'dicatat toko', keteranganBiaya(b)].filter(Boolean).join(' · '))
  const adaTerbuka = kelompok.some((k) => terbuka.has(k.tgl))
  const alih = (tgl) => setTerbuka((p) => { const n = new Set(p); if (n.has(tgl)) n.delete(tgl); else n.add(tgl); return n })

  // Belanja stok: pemakaiannya hanya ada di catatan aslinya (lib/operasionalBulanan.js).
  const bukaCatatan = async (b) => {
    try {
      const isi = b.akun === AKUN_STOK ? await muatCatatan(b.id) : b
      if (isi) setLembar({ ...isi, keterangan: isi.keterangan || '' })
      else alert('Catatan ini sudah dihapus.')
    } catch { alert('Catatannya gagal dimuat. Periksa koneksi, lalu coba lagi.') }
  }
  const barisRingkas = (kunci, label, nilai) => {
    const aktif = grupAktif === kunci
    return (
      <button key={kunci || 'total'} type="button" aria-pressed={aktif} onClick={() => { setGrup(kunci); tutupSemua() }}
        className={`w-full px-3.5 py-2 flex items-center justify-between gap-3 text-left text-sm ${kunci === SEMUA && perGrup.length ? 'border-b border-gray-100' : ''} ${aktif ? 'bg-blue-50/70' : 'active:bg-gray-50'}`}>
        <span className={`min-w-0 truncate ${aktif ? 'text-blue-600 font-medium' : 'text-gray-500'}`}>{label}</span>
        <span className={`shrink-0 tabular-nums ${kunci === SEMUA ? 'font-semibold' : 'font-medium'} ${aktif ? 'text-blue-600' : 'text-gray-900'}`}>{daftarBiaya ? formatRp(nilai) : '…'}</span>
      </button>
    )
  }
  const judulRingkas = (label, nilai) => (
    <p className="px-3.5 pt-2.5 pb-0.5 flex items-center justify-between text-xs text-gray-400">
      <span>{label}</span><span className="tabular-nums">{formatRp(nilai)}</span>
    </p>
  )
  const panah = 'w-10 h-10 grid place-items-center rounded-full text-gray-500 active:bg-gray-100 disabled:opacity-25'

  const tahunList = []
  for (let y = Number(bulanIni.slice(0, 4)); y >= Number(bulanAwal.slice(0, 4)); y--) tahunList.push(y)

  return (
    <div className={tokoSendiri ? 'px-3 py-3 md:p-8 md:max-w-2xl md:mx-auto' : 'md:hidden px-3 py-3'}>
      {tokoSendiri && (
        <div className="hidden md:flex items-center mb-5">
          <h1 className="flex-1 text-2xl font-bold text-gray-900">Operasional</h1>
          <button type="button" onClick={() => window.dispatchEvent(new Event('erp:operasional-baru'))} className="h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-medium">+ Biaya Baru</button>
        </div>
      )}
      {!tokoSendiri && slotSubjudul && tokoAda.length > 1 && createPortal(
        <span className="md:hidden relative inline-flex items-center max-w-full">
          <select value={toko} onChange={(e) => { setToko(e.target.value); setGrup(SEMUA); tutupSemua() }} aria-label="Filter toko"
            className="subjudul-hp appearance-none [field-sizing:content] max-w-full bg-transparent pr-4 font-normal text-blue-100 outline-none truncate">
            <option value="Semua" className="text-gray-800">Semua Toko</option>
            {tokoAda.map((k) => <option key={k} value={k} className="text-gray-800">{namaToko(k)}</option>)}
          </select>
          <Ikon d="M5 8l5 5 5-5" className="pointer-events-none absolute right-0 w-3 h-3 text-blue-100" />
        </span>,
        slotSubjudul,
      )}

      <div className="bg-white rounded-xl overflow-hidden">
        <div className="pl-3.5 pr-1.5 pt-1 flex items-center justify-between">
          <button type="button" aria-haspopup="dialog" aria-label={`Pilih bulan, sekarang ${labelBulan(bulan)}`} onClick={() => setPilihBulan(true)}
            className="h-10 -ml-2 px-2 rounded-lg inline-flex items-center gap-1 text-[15px] font-semibold text-gray-900 active:bg-gray-100">
            {labelBulan(bulan)}
            <Ikon d="M5 8l5 5 5-5" className="w-3.5 h-3.5 text-gray-400" />
          </button>
          <div className="flex items-center">
            <button type="button" aria-label="Bulan sebelumnya" disabled={bulan <= bulanAwal} onClick={() => gantiBulan(geserBulan(bulan, -1))} className={panah}><Ikon d="M12.5 5l-5 5 5 5" className="w-4 h-4" /></button>
            <button type="button" aria-label="Bulan berikutnya" disabled={bulan >= bulanIni} onClick={() => gantiBulan(geserBulan(bulan, 1))} className={panah}><Ikon d="M7.5 5l5 5-5 5" className="w-4 h-4" /></button>
          </div>
        </div>
        {barisRingkas(SEMUA, 'Total Pengeluaran', total)}
        {!tokoSendiri && akun.bukan.length > 0 && akun.beban.length > 0 && judulRingkas('Beban', akun.totalBeban)}
        {!tokoSendiri && akun.beban.map(([g, n]) => barisRingkas(g, g, n))}
        {!tokoSendiri && akun.bukan.length > 0 && judulRingkas('Bukan beban', akun.totalBukan)}
        {!tokoSendiri && akun.bukan.map(([g, n]) => barisRingkas(g, g, n))}
      </div>
      {perluCek.length > 0 && (
        <button type="button" aria-pressed={grupAktif === PERLU_CEK} onClick={() => { setGrup(grupAktif === PERLU_CEK ? SEMUA : PERLU_CEK); tutupSemua() }}
          className={`mt-2 w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between text-[13px] text-amber-800 ${grupAktif === PERLU_CEK ? 'bg-amber-100 font-medium' : 'bg-amber-50 active:bg-amber-100'}`}>
          <span>Perlu dilengkapi</span><span>{perluCek.length} catatan</span>
        </button>
      )}

      {daftarBiaya && isi.length === 0 ? (
        <p className="py-10 text-sm text-gray-400 text-center">Belum ada biaya di {labelBulan(bulan)}.<br />Ketuk {tokoSendiri ? <><span className="md:hidden">+ di kanan atas</span><span className="hidden md:inline">+ Biaya Baru</span></> : '+ di kanan atas'} untuk mencatat.</p>
      ) : isi.length > 0 && (
        <>
          <div className="mt-4 mb-1.5 px-1 flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-xs text-gray-400">{grupAktif === PERLU_CEK ? 'Perlu dilengkapi' : grupAktif || 'Semua pengeluaran'} · {isi.length} catatan</span>
            <button type="button" onClick={() => (adaTerbuka ? tutupSemua() : setTerbuka(new Set(kelompok.map((k) => k.tgl))))}
              className="shrink-0 text-xs font-medium text-blue-600 active:opacity-60">{adaTerbuka ? 'Tutup semua' : 'Buka semua'}</button>
          </div>
          <div className="bg-white rounded-xl overflow-hidden divide-y divide-gray-100" aria-label="Rincian biaya">
            {kelompok.map((k) => {
              const buka = terbuka.has(k.tgl)
              return (
                <section key={k.tgl}>
                  <button type="button" onClick={() => alih(k.tgl)} aria-expanded={buka}
                    className="w-full pl-3.5 pr-3 py-2.5 flex items-center gap-2 text-left active:bg-gray-50">
                    <span className="flex-1 min-w-0 truncate text-sm text-gray-800">{labelTanggal(k.tgl)}<span className="text-gray-400"> · {k.baris.length}</span></span>
                    <span className="shrink-0 text-sm font-medium tabular-nums text-gray-900">{formatRp(k.total)}</span>
                    <Ikon d="M7.5 5l5 5-5 5" className={`w-4 h-4 shrink-0 text-gray-300 transition-transform ${buka ? 'rotate-90' : ''}`} />
                  </button>
                  {buka && (
                    <ul className="bg-gray-50 py-1">
                      {k.baris.map((b) => (
                        <li key={b.id}>
                          <button type="button" onClick={() => (b.langgananKode ? alert('Catatan langganan. Mengubahnya lewat tab Langganan.') : b.returDari || b.tukarDari ? alert('Catatan retur / hangus. Mengubahnya lewat halaman Stok.') : bukaCatatan(b))}
                            className="w-full pl-9 pr-9 py-1.5 flex items-center justify-between gap-3 text-left active:bg-gray-100">
                            <span className="min-w-0">
                              <span className="block text-[13px] text-gray-600 truncate">{judulBiaya(b)}</span>
                              {ket(b) && (
                                <span className="block text-xs text-gray-400 truncate">
                                  {ket(b)}
                                </span>
                              )}
                            </span>
                            <span className="shrink-0 text-[13px] tabular-nums text-gray-600">{formatRp(nilai(b) || b.rugi || b.amortisasi || 0)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
        </>
      )}

      {!tokoSendiri && <button type="button" onClick={onKelolaKategori} className="block mx-auto mt-4 px-3 py-2 text-xs text-gray-400 active:text-gray-600">Kelola kategori</button>}

      {pilihBulan && (
        <Lembar judul="Pilih bulan" onTutup={() => setPilihBulan(false)}>
          <div className="overflow-y-auto">
            {tahunList.map((y) => (
              <div key={y} className="mb-3">
                <p className="px-1 mb-1 text-xs font-medium text-gray-400">{y}</p>
                <div className="grid grid-cols-4 gap-1.5">
                  {NAMA_BULAN.map((nm, i) => {
                    const b = `${y}-${String(i + 1).padStart(2, '0')}`
                    const aktif = b === bulan
                    return (
                      <button key={b} type="button" disabled={b > bulanIni || b < bulanAwal} aria-pressed={aktif} aria-label={labelBulan(b)} onClick={() => gantiBulan(b)}
                        className={`h-10 rounded-xl text-sm ${aktif ? 'bg-blue-600 text-white font-medium' : 'text-gray-700 active:bg-gray-100 disabled:text-gray-300'}`}>{nm}</button>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        </Lembar>
      )}
      {lembar && (
        <LembarBiaya awal={lembar} tokoSendiri={tokoSendiri} daftarToko={daftarToko} daftarKategori={daftarKategori} onTutup={() => setLembar(null)}
          onTersimpan={(d) => {
            // Tampilkan catatan yang baru disimpan: pindah ke bulan / toko-nya, buka tanggalnya.
            setLembar(null); setBulan(d.tanggal.slice(0, 7)); setGrup(SEMUA)
            if (toko !== 'Semua' && toko !== d.kodeToko) setToko(d.kodeToko)
            setTerbuka(new Set([d.tanggal]))
          }} />
      )}
    </div>
  )
}
