// Selisih Kas Terkini (Pribadi Owner): uang tercatat dibanding uang seharusnya.
//
// Uang seharusnya = uang di catatan kas sebelumnya + Pemasukan Pribadi
//   - Konsumsi yang dibayar Cash & TF/QRIS - hutang yang dibayar,
// untuk semua catatan yang waktunya di antara dua catatan kas itu.
//
// Hutang ikut diperiksa: Konsumsi yang dibayar Hutang menaikkan hutang, bukan
// mengurangi uang. Hutang tercatat lebih kecil dari seharusnya = sudah dibayar
// (uang berkurang). Lebih besar = ada belanja hutang yang belum dicatat, dan
// itu dihitung sebagai selisih.
//
// Rekening / hutang yang dikosongkan = tidak dicek, dianggap sesuai. Yang baru
// pertama kali diisi jadi patokan awal, tidak dihitung sebagai selisih.
// Deposito { bank, crypto, toko: { nama: nominal } } termasuk uang sendiri: uang
// yang pindah dari rekening ke deposito bukan selisih. Deposito selalu disimpan
// lengkap, jadi yang tidak ada di catatan = 0; catatan tanpa field `deposito`
// berarti belum memakai fitur ini (isian pertama jadi patokan awal).
// Catatan kas pertama tidak punya pembanding -> tidak punya selisih.

const angka = (n) => Number(n) || 0
const tanggalDari = (iso) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10)

// Waktu kejadian sebuah catatan Konsumsi / Pemasukan Pribadi (ms). Catatan lama tanpa
// jam: pakai waktu dicatat bila harinya sama, selain itu jam 12 siang.
export const waktuCatatan = (b) => {
  if (b.jam) return Date.parse(`${b.tanggal}T${b.jam}:00+07:00`)
  if (b.dicatatPada && tanggalDari(b.dicatatPada) === b.tanggal) return Date.parse(b.dicatatPada)
  return Date.parse(`${b.tanggal}T12:00:00+07:00`)
}
export const jamCatatan = (b) => new Date(waktuCatatan(b) + 7 * 3600e3).toISOString().slice(11, 16)

export const jumlahCash = (r) => r.totalTunai ?? Object.entries(r.pecahan || {}).reduce((s, [k, q]) => s + angka(k.split('_')[1]) * angka(q), 0)

// Saldo yang ditahan BRI dipotong dari pinjaman KUR, jadi milik toko: tetap dicatat,
// tapi tidak dihitung sebagai uang pribadi (owner, 1 Jan 2027).
export const DITAHAN_KUR = 'Saldo ditahan KUR'
export const jumlahDeposito = (d) => Object.values(d || {}).reduce((s, isi) => s + Object.entries(isi || {}).reduce((t, [nama, n]) => t + (nama === DITAHAN_KUR ? 0 : angka(n)), 0), 0)

// r.titipan [{ nama, nominal }]: uang orang lain yang ikut tersimpan di cash /
// rekening saat kas itu dicatat; diisi halaman Kas Terkini dari lib/titipan.js. Bukan milik sendiri, jadi dikurangkan, dan
// titipan yang bertambah / diambil bukan selisih.
export const jumlahTitipan = (r) => (r.titipan || []).reduce((s, x) => s + angka(x.nominal), 0)

// r.kur { sisa }: sisa pokok KUR, diisi halaman Kas Terkini (lib/kur.js). Hutang TOKO
// (pinjamannya dipakai toko dan diangsur toko), jadi hanya ditampilkan: tidak
// mengurangi kekayaan maupun uang liquid pribadi (keputusan owner, 1 Jan 2027).
//
// Uang liquid = cash + rekening (tanpa deposito). Aman dipakai = liquid − hutang − titipan.
export const hitungLiquid = (r) => {
  const cash = jumlahCash(r)
  const rekening = r.totalRekening ?? Object.values(r.rekening || {}).reduce((s, n) => s + angka(n), 0)
  const hutang = angka(r.totalTerpakai)
  const kur = angka(r.kur?.sisa)
  const titipan = jumlahTitipan(r)
  // Titipan minus (toko memakai uang owner) = piutang: menambah kekayaan, tapi
  // uangnya tidak di tangan, jadi tidak menambah uang liquid.
  const dipegang = (r.titipan || []).reduce((s, x) => s + Math.max(0, angka(x.nominal)), 0)
  return { cash, rekening, liquid: cash + rekening, hutang, kur, ditahanKur: angka(r.deposito?.bank?.[DITAHAN_KUR]), titipan, dipegang, aman: cash + rekening - hutang - dipegang }
}

// -> { [idKas]: { sebelum, masuk, keluar, bayarHutang, ubahTitipan, hutangLebih, seharusnya, tercatat, selisih, sejak } | null }
export function hitungSelisih(daftarKas, konsumsi, sumber) {
  const kas = [...daftarKas].sort((a, b) => a.dicatatPada.localeCompare(b.dicatatPada))
  const uangKeluar = konsumsi.map((b) => ({ ...b, t: waktuCatatan(b) }))
  const uangMasuk = sumber.map((b) => ({ ...b, t: waktuCatatan(b) }))
  const hasil = {}
  let rek = {}, hut = {}, cash = 0, depo = null, titip = 0, sejak = null
  kas.forEach((r) => {
    const t = Date.parse(r.dicatatPada)
    const rekBaru = { ...rek, ...(r.rekening || {}) }
    const hutBaru = { ...hut }
    const depoBaru = r.deposito ? jumlahDeposito(r.deposito) : depo
    const terpakai = Object.fromEntries(Object.entries(r.kredit || {}).filter(([, v]) => v.terpakai !== undefined).map(([n, v]) => [n, v.terpakai]))
    if (sejak === null) {
      hasil[r.id] = null
      Object.assign(hutBaru, terpakai)
    } else {
      const dalam = (b) => b.t > sejak && b.t <= t
      const jumlah = (l) => l.reduce((s, b) => s + angka(b.nominal), 0)
      const belanja = uangKeluar.filter(dalam)
      const masuk = jumlah(uangMasuk.filter(dalam))
      const keluar = jumlah(belanja.filter((b) => b.metode !== 'Hutang'))
      let bayarHutang = 0, hutangLebih = 0
      Object.keys(hut).forEach((n) => {
        const harus = hut[n] + jumlah(belanja.filter((b) => b.metode === 'Hutang' && b.hutang === n))
        const nyata = terpakai[n] ?? harus
        if (nyata < harus) bayarHutang += harus - nyata
        else hutangLebih += nyata - harus
        hutBaru[n] = nyata
      })
      Object.keys(terpakai).forEach((n) => { if (!(n in hut)) hutBaru[n] = terpakai[n] })
      const sebelum = cash + (depo ?? 0) + Object.values(rek).reduce((s, n) => s + n, 0)
      const tercatat = jumlahCash(r) + (depo === null ? 0 : depoBaru) + Object.keys(rek).reduce((s, n) => s + rekBaru[n], 0)
      const ubahTitipan = jumlahTitipan(r) - titip
      const seharusnya = sebelum + masuk - keluar - bayarHutang + ubahTitipan
      hasil[r.id] = { sejak: new Date(sejak).toISOString(), sebelum, masuk, keluar, bayarHutang, ubahTitipan, hutangLebih, seharusnya, tercatat, selisih: tercatat - seharusnya - hutangLebih }
    }
    rek = rekBaru; hut = hutBaru; cash = jumlahCash(r); depo = depoBaru; titip = jumlahTitipan(r); sejak = t
  })
  return hasil
}
