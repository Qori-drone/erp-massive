// Rincian per transaksi di rekapMargin (permintaan owner, 29 Des 2026):
//   jenisUnit, lalu per teknisi: teknisi1, kategori1, marginTeknisi1,
//   teknisi2, kategori2, marginTeknisi2, dst.
//
// - Nama teknisi ditulis nama lengkap sesuai Master Karyawan ("Teknisi Afif",
//   "Afif" -> "Ma'ruf Afif"). Yang tidak ada di master ditulis apa adanya.
// - Owner (Qori, Hanna) digabung jadi satu: "Qori/Hanna/Dilempar".
// - Kategori = kategori umum (Interface / Mesin / Software); kosong = Lain-lain.
// - Modal ditanggung teknisi yang mengerjakan. Uang yang diterima dibagi
//   menurut besar biaya deal, jadi diskon & bonus ikut terbagi dan jumlah
//   margin semua teknisi SELALU sama dengan margin transaksinya.
// - Pengecualian: pengerjaan yang punya `tanggungDiskon` (data lama dari sheet)
//   menanggung sendiri diskon sebesar itu, tidak dibagi ke teknisi lain.
// - teknisi1 = yang biaya pengerjaannya paling besar.
//
// Fungsi murni (tanpa Firestore) supaya bisa diuji & dipakai mengisi data lama.

export const TEKNISI_KOSONG = 'Belum diisi'
export const TEKNISI_OWNER = 'Qori/Hanna/Dilempar'
const angka = (x) => Number(x) || 0
const rapi = (s) => String(s || '').replace(/\s+/g, ' ').trim()
const SEBUTAN = ['teknisi', 'helper', 'cs', 'owner']

export const namaLengkapTeknisi = (label, karyawan) => {
  const asli = rapi(label)
  if (!asli) return TEKNISI_KOSONG
  const kecil = asli.toLowerCase()
  const kata = kecil.split(' ')
  const tanpaSebutan = SEBUTAN.includes(kata[0]) ? kata.slice(1).join(' ') : kecil
  const cocok = (karyawan || []).find((k) => {
    const nama = rapi(k.nama).toLowerCase()
    const panggilan = rapi(k.namaPanggilan).toLowerCase()
    return nama === kecil || (panggilan && (panggilan === tanpaSebutan
      || `${rapi(k.jabatan).toLowerCase()} ${panggilan}` === kecil))
      // Sebutan sebelum nama / jabatannya diganti (lib/staf.js).
      || (k.namaLama || []).some((n) => [kecil, tanpaSebutan].includes(rapi(n).toLowerCase()))
  })
  if (!cocok) return asli
  return rapi(cocok.jabatan).toLowerCase() === 'owner' ? TEKNISI_OWNER : rapi(cocok.nama)
}

const namaKategori = (k) => {
  const s = rapi(k)
  return !s ? 'Lain-lain' : s === 'Intreface' ? 'Interface' : s
}

export const rincianMargin = (trx, pekerjaan, karyawan) => {
  const per = new Map()
  ;(pekerjaan || []).forEach((p) => {
    const nama = namaLengkapTeknisi(p.teknisi, karyawan)
    const t = per.get(nama) || { nama, biaya: 0, modal: 0, kategori: new Set() }
    t.biaya += angka(p.biayaDeal) - angka(p.tanggungDiskon)
    t.modal += angka(p.modalTF) + angka(p.modalCash) + angka(p.modalStok)
    t.kategori.add(namaKategori(p.kategori))
    per.set(nama, t)
  })
  if (!per.size) per.set(TEKNISI_KOSONG, { nama: TEKNISI_KOSONG, biaya: 0, modal: 0, kategori: new Set(['Lain-lain']) })
  const daftar = [...per.values()].sort((a, b) => b.biaya - a.biaya || a.nama.localeCompare(b.nama))
  const uang = angka(trx?.bayarCash) + angka(trx?.nominalTF)
  const totalBiaya = daftar.reduce((s, t) => s + t.biaya, 0)
  const bagian = daftar.map((t) => Math.round(uang * (totalBiaya ? t.biaya / totalBiaya : 1 / daftar.length)))
  // Sisa pembulatan ke teknisi pertama.
  bagian[0] += uang - bagian.reduce((s, x) => s + x, 0)
  const hasil = { jenisUnit: rapi(trx?.jenisUnit) || 'Lain-lain' }
  daftar.forEach((t, i) => {
    hasil[`teknisi${i + 1}`] = t.nama
    hasil[`kategori${i + 1}`] = [...t.kategori].sort().join(', ')
    hasil[`marginTeknisi${i + 1}`] = bagian[i] - t.modal
  })
  return hasil
}
