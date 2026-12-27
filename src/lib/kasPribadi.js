// Selisih Kas Terkini (Pribadi Owner): uang tercatat dibanding uang seharusnya.
//
// Uang seharusnya = uang di catatan kas sebelumnya + Sumber Uang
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
// Catatan kas pertama tidak punya pembanding -> tidak punya selisih.

const angka = (n) => Number(n) || 0
const tanggalDari = (iso) => new Date(new Date(iso).getTime() + 7 * 3600e3).toISOString().slice(0, 10)

// Waktu kejadian sebuah catatan Konsumsi / Sumber Uang (ms). Catatan lama tanpa
// jam: pakai waktu dicatat bila harinya sama, selain itu jam 12 siang.
export const waktuCatatan = (b) => {
  if (b.jam) return Date.parse(`${b.tanggal}T${b.jam}:00+07:00`)
  if (b.dicatatPada && tanggalDari(b.dicatatPada) === b.tanggal) return Date.parse(b.dicatatPada)
  return Date.parse(`${b.tanggal}T12:00:00+07:00`)
}
export const jamCatatan = (b) => new Date(waktuCatatan(b) + 7 * 3600e3).toISOString().slice(11, 16)

export const jumlahCash = (r) => r.totalTunai ?? Object.entries(r.pecahan || {}).reduce((s, [k, q]) => s + angka(k.split('_')[1]) * angka(q), 0)

// -> { [idKas]: { sebelum, masuk, keluar, bayarHutang, hutangLebih, seharusnya, tercatat, selisih, sejak } | null }
export function hitungSelisih(daftarKas, konsumsi, sumber) {
  const kas = [...daftarKas].sort((a, b) => a.dicatatPada.localeCompare(b.dicatatPada))
  const uangKeluar = konsumsi.map((b) => ({ ...b, t: waktuCatatan(b) }))
  const uangMasuk = sumber.map((b) => ({ ...b, t: waktuCatatan(b) }))
  const hasil = {}
  let rek = {}, hut = {}, cash = 0, sejak = null
  kas.forEach((r) => {
    const t = Date.parse(r.dicatatPada)
    const rekBaru = { ...rek, ...(r.rekening || {}) }
    const hutBaru = { ...hut }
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
      const sebelum = cash + Object.values(rek).reduce((s, n) => s + n, 0)
      const tercatat = jumlahCash(r) + Object.keys(rek).reduce((s, n) => s + rekBaru[n], 0)
      const seharusnya = sebelum + masuk - keluar - bayarHutang
      hasil[r.id] = { sejak: new Date(sejak).toISOString(), sebelum, masuk, keluar, bayarHutang, hutangLebih, seharusnya, tercatat, selisih: tercatat - seharusnya - hutangLebih }
    }
    rek = rekBaru; hut = hutBaru; cash = jumlahCash(r); sejak = t
  })
  return hasil
}
