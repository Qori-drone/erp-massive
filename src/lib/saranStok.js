// Saran sparepart dari stok sesuai unit dan sub kategori pekerjaan (permintaan
// owner, 31 Des 2026): Oppo A5s + "Ganti LCD" -> LCD Oppo A5s yang ada di stok.
// Hanya saran; barang tetap dipilih toko. Mencocokkan teks, tidak membaca database.

import { keluarga, namaSparepart, samakan } from '@/lib/daftarUnit'

// [nama, pola, umum]. umum: barang yang bisa dipakai banyak tipe, jadi boleh
// disarankan walau namanya tidak menyebut tipe unit.
const BAGIAN = [
  ['cmos', /cmos/, true],
  ['pasta', /pasta|thermal/, true],
  ['ssd', /\bssd|nvme/, true],
  ['ram', /\bram\b|sodimm|ddr\d/, true],
  ['kabel power', /kabel power/, true],
  ['psu', /\bpsu\b|power supply/, true],
  ['kaca kamera', /kaca kamera|lensa kamera/],
  ['konektor cas', /kone[kt]+or (cas|charger|usb)|koncas|con ?cas|board bawah|board usb|papan cas|magsafe/, true],
  ['fleksibel', /fle[kx]s/],
  ['tombol', /tombol|keytune|switch|power on ?off/, true],
  ['charger', /charger|adaptor|adapter/, true],
  ['lcd', /\blcd|oled|incell|touchscreen|layar|\bmonitor/],
  ['baterai', /bat+(e?rai|re\b|rei|ery)/],
  ['keyboard', /keyboard/],
  ['speaker', /speaker|buzzer/, true],
  ['mic', /\bmic\b|mikrofon/, true],
  ['kamera', /kamera/],
  ['kipas', /kipas|\bfan\b/],
  ['engsel', /engsel/],
  ['simtray', /sim ?tray/],
  ['backdoor', /back ?(door|glass|cover)|tutup belakang/],
  ['housing', /housing|casing|kesing/],
  ['frame', /frame|bazz?el/],
  ['antigores', /tamp?er|temper|anti ?gores/],
  ['trackpad', /track ?pad|touch ?pad/],
  ['motherboard', /motherboard|mainboard/],
  ['mouse', /mouse/, true],
  ['enclosure', /enclosure/, true],
  ['vga', /\bvga\b/],
  ['soket', /soket/, true],
  ['ic', /\bic\b/, true],
  ['komponen', /komponen|dioda|\belco|kapasitor|resistor/, true],
]
// Yang lebih khusus menang: "Baterai CMOS" bukan baterai, "Kaca Kamera" bukan kamera.
const KALAH = { cmos: ['baterai'], 'kaca kamera': ['kamera'], 'konektor cas': ['charger', 'soket'], fleksibel: ['tombol'] }

const MEREK = ['oppo', 'vivo', 'realme', 'redmi', 'xiaomi', 'poco', 'iqoo', 'samsung', 'infinix', 'tecno', 'itel', 'iphone', 'evercross', 'advan', 'smartfren', 'nokia', 'huawei', 'honor', 'acer', 'asus', 'lenovo', 'dell', 'hp', 'toshiba', 'msi', 'axioo', 'zyrex', 'microsoft', 'macbook', 'ipad', 'sony', 'fujitsu', 'avita', 'infinity']
const SAMA = { realmi: 'realme', arcer: 'acer', apple: 'iphone', samsul: 'samsung' }
const VARIAN = ['pro', 'plus', 'max', 'ultra', 'mini', 'lite', 'prime', 'play', 'se', 'fe', 'neo', 'core', 'youth', 'ace', 'edge', 'gt', 'hd', 'tab']
const SERI = ['note', 'hot', 'smart', 'spark', 'narzo']

const rapi = (t) => String(t || '').toLowerCase()
  .replace(/\+(?=\s|$|\/|,)/g, ' plus ').replace(/xs ?max/g, 'xs max').replace(/\bi phone/g, 'iphone')
  .replace(/[^a-z0-9/,&|]+/g, ' ').replace(/\b([a-z]) (\d+[a-z]?)\b/g, '$1$2').trim()
const kata = (t) => rapi(t).split(/[^a-z0-9]+/).filter(Boolean).map((k) => SAMA[k] || k)
const tahun = (isi) => isi.filter((k) => /^20[12]\d$/.test(k)).join()
const punya = (daftar, isi) => daftar.filter((k) => isi.includes(k)).join()

export function bagianDari(teks) {
  const t = rapi(teks)
  const kena = BAGIAN.filter(([, pola]) => pola.test(t)).map(([nama]) => nama)
  const kalah = kena.flatMap((n) => KALAH[n] || [])
  return kena.filter((n) => !kalah.includes(n))
}

// Barang ini memang untuk tipe unit tersebut?
export function cocokUnit(merk, namaBarang) {
  const u = kata(merk), b = kata(namaBarang)
  const merekU = MEREK.filter((m) => u.includes(m)), merekB = MEREK.filter((m) => b.includes(m))
  if (merekU.length && merekB.length && !merekU.some((m) => merekB.includes(m))) return false
  const model = u.filter((k) => !MEREK.includes(k))
  const kode = model.filter((k) => /\d/.test(k) && /[a-z]/.test(k) && !/^([2-5]g|\d+(gb|tb|inch))$/.test(k))
  const angka = model.filter((k) => /^\d+$/.test(k) && !/^20[12]\d$/.test(k))
  const wajib = kode.length ? [] : angka.length ? model.slice(0, model.indexOf(angka[angka.length - 1]) + 1) : model.slice(0, 1)
  if (!kode.length && !wajib.length) return false
  const kunci = wajib[wajib.length - 1]
  if (!wajib.every((k) => VARIAN.includes(k) || b.includes(k))) return false
  // Merek & seri yang tidak ditulis ulang mengikuti tipe sebelumnya ("Note 9/9 Pro").
  let merekS = '', seriS = ''
  // "LCD Redmi Note 9/9 Pro": tiap tipe yang dipisah garis miring dinilai sendiri.
  return rapi(namaBarang).split(/[/,&|]/).map(kata).some((s) => {
    const m = MEREK.filter((x) => s.includes(x))
    if (m.length) { merekS = m; seriS = '' }
    seriS = punya(SERI, s) || seriS
    if (merekU.length && merekS.length && !merekU.some((x) => merekS.includes(x))) return false
    // "Oppo Reno" bukan "Reno 5".
    if (!kode.length && !angka.length && s.some((k) => /\d/.test(k) && !/^20[12]\d$/.test(k))) return false
    return (kode.length ? kode.some((k) => s.includes(k)) : s.includes(kunci)) && seriS === punya(SERI, u) && punya(VARIAN, u) === punya(VARIAN, s) && tahun(u) === tahun(s)
  })
}

const LAPTOP = ['acer', 'asus', 'lenovo', 'hp', 'dell', 'toshiba', 'msi', 'axioo', 'advan', 'zyrex', 'fujitsu']
const cocokHp = (merk) => /zenfone|rog phone|\btab\b/i.test(merk || '')

// Keterangan tambahan ditulis dalam kurung dan tidak ikut dicocokkan.
const teksBarang = (b) => `${b.sub || ''} ${b.stokNama || b.keterangan || ''}`.replace(/\([^)]*\)/g, ' ')

// "LCD" cocok dengan "LCD Dengan Frame", "IC" dengan "IC Cas"; "Speaker Atas" tidak
// dengan "Speaker Bawah".
const nilaiPart = (cari, part) => {
  const a = cari.toLowerCase(), b = (part || '').toLowerCase()
  if (samakan(a) === samakan(b)) return 2
  if (/cmos/.test(a + b)) return 0
  if (a.startsWith(`${b} `) || b.startsWith(`${a} `)) return 1
  return /komponen/.test(a) && /komponen|dioda|elco|kapasitor|resistor|mosfet/.test(b) ? 1 : 0
}

// -> { saran: [barang], cari: 'LCD Oppo A5s' | '' }. cari terisi kalau pekerjaan ini
// memang butuh barang.
export function saranStok({ merk, jenisUnit, subKategori, rincian, daftar }) {
  const sub = subKategori || ''
  if (!sub || /^(jasa|lepas|lem |pembersihan|pengecekan|setel)/i.test(sub)) return { saran: [], cari: '' }
  const dariSub = bagianDari(sub)
  const part = namaSparepart(sub)
  const perlu = dariSub.length ? dariSub : bagianDari(rincian)
  const umum = BAGIAN.filter(([n, , u]) => u && perlu.includes(n)).map(([n]) => n)
  const merekU = MEREK.filter((m) => kata(merk).includes(m))
  const nilai = (b) => {
    if (b.stokJenis) { // dipilih lewat PilihUnit: sparepart & universal/spesifiknya jelas
      const kena = part ? nilaiPart(part, b.sub) : !perlu.length ? (b.stokUniversal ? 0 : 1) : bagianDari(b.sub).some((n) => perlu.includes(n)) ? 1 : 0
      if (!kena) return 0
      if (!b.stokUniversal) return cocokUnit(merk, teksBarang(b)) ? 2 + kena : 0
      const k = [keluarga(jenisUnit), keluarga(b.stokJenis)]
      return !jenisUnit || k[0] === k[1] || k.includes('Lain-lain') ? kena : 0
    }
    const teks = teksBarang(b), punyaBagian = bagianDari(teks)
    const unit = cocokUnit(merk, teks)
    if (!perlu.length) return unit ? 2 : 0
    if (!perlu.some((n) => punyaBagian.includes(n))) return 0
    if (unit) return 2
    // Panel LCD laptop dibedakan ukuran & pin, bukan tipe unit.
    if (perlu.includes('lcd') && /\d+ pin/.test(rapi(teks)) && merekU.some((m) => LAPTOP.includes(m)) && !cocokHp(merk)) return 1
    if (!umum.some((n) => punyaBagian.includes(n))) return 0
    if (umum.some((n) => ['ssd', 'ram', 'cmos', 'pasta', 'psu', 'kabel power', 'mouse', 'enclosure'].includes(n))) return 1
    const isi = kata(teks), merekB = MEREK.filter((m) => isi.includes(m))
    if (!merekB.length) return 1
    return merekB.some((m) => merekU.includes(m)) && (umum.includes('charger') || !isi.some((k) => /\d/.test(k))) ? 1 : 0
  }
  const saran = daftar.map((b) => [b, nilai(b)]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([b]) => b)
    return { saran, cari: part ? `${part}${umum.length ? '' : ` ${merk || ''}`}`.trim() : '' }
}
