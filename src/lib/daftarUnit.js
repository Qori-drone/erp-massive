// Daftar unit & sparepart supaya tinggal dipilih, tidak diketik (permintaan owner,
// 31 Des 2026: "rawan salah ketik"). Dipakai di transaksi dan stok.
//   Unit      : kategori (jenis unit) -> merk -> seri
//   Sparepart : kategori -> tipe pekerjaan -> sparepart -> universal / spesifik
// Pilihan sparepart mengikuti sub kategori di Master Kategori ("Ganti LCD" -> LCD).
// Yang belum ada ditambahkan dari aplikasi, tersimpan di satu dokumen
// `pengaturan/tipeUnit` { daftar: ['HP Android|Oppo|A5s', '*HP Android|Merk',
// '#HP|Mesin|IC NFC', '=SSD|NVMe 2TB', '@Toko sparepart'] }.
import { db } from '@/lib/firebase'
import { arrayUnion, collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore'

const pisah = (t) => t.split(',').map((x) => x.trim()).filter(Boolean)

const susun = (isi) => Object.fromEntries(Object.entries(isi).map(([m, t]) => [m, pisah(t)]))

const HP = susun({
  Oppo: 'A1K,A3,A3s,A3x,A5,A5 2020,A5 2025,A5i,A5s,A7,A9,A9 2020,A11K,A12,A15,A15s,A16,A16e,A16K,A17,A17K,A18,A31,A33,A35,A37,A38,A39,A40,A52,A53,A54,A55,A55s,A57,A57 2022,A58,A60,A71,A74,A76,A77,A77s,A78,A79,A80,A83,A92,A95,A96,A98,F1s,F3,F5,F7,F7 Youth,F9,F11,F11 Pro,K3,Reno,Reno 2,Reno 2F,Reno 3,Reno 3 Pro,Reno 4,Reno 4F,Reno 5,Reno 5F,Reno 6,Reno 7,Reno 7Z,Reno 8,Reno 8T,Reno 8Z,Reno 10,Reno 11,Reno 11F,Reno 12,Reno 12F,Reno 13,Reno 13F,Reno 14,Reno 14F',
  Vivo: 'S1,S1 Pro,V5,V5s,V7,V7 Plus,V9,V11,V11i,V11 Pro,V15,V15 Pro,V17 Pro,V19,V20,V20 SE,V21,V21e,V23,V23e,V25,V25e,V25 Pro,V27,V27e,V29,V29e,V30,V30e,V40,V40 Lite,V50,V50 Lite,V60,Y01,Y02,Y02s,Y02t,Y03,Y03t,Y04,Y11,Y12,Y12i,Y12s,Y15,Y15s,Y16,Y17,Y17s,Y18,Y19,Y19s,Y20,Y20i,Y20s,Y21,Y21s,Y21t,Y22,Y22s,Y27,Y27s,Y28,Y29,Y30,Y30i,Y33s,Y33t,Y35,Y36,Y50,Y51,Y53,Y53s,Y55,Y65,Y67,Y69,Y71,Y75,Y81,Y81i,Y83,Y85,Y91,Y91C,Y93,Y95,Y100,Y200,Y300,Z1 Pro',
  Samsung: 'A01,A01 Core,A02,A02s,A03,A03 Core,A03s,A04,A04e,A04s,A05,A05s,A06,A07,A10,A10s,A11,A12,A13,A14,A15,A16,A17,A20,A20s,A21s,A22,A22 5G,A23,A24,A25,A26,A30,A30s,A31,A32,A32 5G,A33,A34,A35,A36,A50,A50s,A51,A52,A52s,A53,A54,A55,A56,A5 2016,A5 2017,A6,A6 Plus,A7 2017,A7 2018,A70,A71,A72,A73,A8,A8 Plus,J1,J1 Ace,J2,J2 Core,J2 Prime,J2 Pro,J3,J3 Pro,J4,J4 Plus,J5,J5 Prime,J5 Pro,J6,J6 Plus,J7,J7 2016,J7 Core,J7 Prime,J7 Pro,J8,M02,M10,M11,M12,M14,M15,M20,M21,M22,M23,M30,M30s,M31,M32,M33,M51,Note 5,Note 8,Note 9,Note 10,Note 10 Lite,Note 10 Plus,Note 20,Note 20 Ultra,S7,S7 Edge,S8,S8 Plus,S9,S9 Plus,S10,S10e,S10 Plus,S10 Lite,S20,S20 FE,S20 Plus,S20 Ultra,S21,S21 FE,S21 Plus,S21 Ultra,S22,S22 Plus,S22 Ultra,S23,S23 FE,S23 Plus,S23 Ultra,S24,S24 FE,S24 Plus,S24 Ultra,S25,S25 Plus,S25 Ultra',
  Redmi: '3,3S,4A,4X,5,5A,5 Plus,6,6A,7,7A,8,8A,8A Pro,9,9A,9C,9T,10,10A,10C,12,12C,13,13C,14C,15,15C,A1,A2,A3,A3x,A5,S2,Note 3,Note 4,Note 4X,Note 5,Note 5A,Note 6 Pro,Note 7,Note 8,Note 8 Pro,Note 9,Note 9 Pro,Note 9S,Note 10,Note 10 5G,Note 10 Pro,Note 10S,Note 11,Note 11 Pro,Note 11S,Note 12,Note 12 Pro,Note 12 Pro Plus,Note 13,Note 13 Pro,Note 13 Pro Plus,Note 14,Note 14 Pro,Note 14 Pro Plus,Note 15,Note 15 Pro',
  Xiaomi: 'Mi A1,Mi A2,Mi A2 Lite,Mi A3,Mi 4i,Mi 8,Mi 8 Lite,Mi 9 SE,Mi 9T,Mi 10,Mi 10T,Mi 10T Pro,Mi 11,Mi 11 Lite,Mi 11T,Mi 11T Pro,Mi 12,Mi 12 Lite,Mi 12T,Mi 13,Mi 13T,Mi 14,Mi 14T,Mi 15,Mi Max',
  Poco: 'C3,C31,C40,C55,C61,C65,C71,C75,F1,F2 Pro,F3,F4,F4 GT,F5,F6,F7,M2 Pro,M3,M3 Pro,M4,M4 Pro,M5,M5s,M6,M6 Pro,M7,X3,X3 GT,X3 NFC,X3 Pro,X4 Pro,X5,X5 Pro,X6,X6 Pro,X7,X7 Pro',
  Realme: '2,2 Pro,3,3 Pro,5,5i,5s,5 Pro,6,6i,6 Pro,7,7i,7 Pro,8,8i,8 5G,8 Pro,9,9i,9 Pro,9 Pro Plus,10,10 Pro,10 Pro Plus,11,11 Pro,11 Pro Plus,12,12 Plus,12 Pro,13,13 Plus,14,14T,C1,C2,C3,C11,C11 2021,C12,C15,C17,C20,C21,C21Y,C25,C25s,C25Y,C30,C30s,C31,C33,C35,C51,C53,C55,C60,C61,C63,C65,C67,C71,C75,C75x,GT Master,GT Neo 3,GT Neo 5,Narzo,Narzo 20,Narzo 20 Pro,Narzo 30A,Narzo 50,Narzo 50A,Narzo 50i,Narzo 50i Prime,Note 50,Note 60,Note 60x,U1,X,XT',
  Infinix: 'GT 10 Pro,GT 20 Pro,GT 30 Pro,Hot 6 Pro,Hot 7,Hot 8,Hot 9,Hot 9 Play,Hot 10,Hot 10 Play,Hot 10s,Hot 11,Hot 11 Play,Hot 11s,Hot 11s NFC,Hot 12,Hot 12i,Hot 12 Play,Hot 20,Hot 20i,Hot 20s,Hot 30,Hot 30i,Hot 30 Play,Hot 40,Hot 40i,Hot 40 Pro,Hot 50,Hot 50i,Hot 50 Pro,Hot 50 Pro Plus,Hot 60,Hot 60i,Hot 60 Pro,Hot 60 Pro Plus,Note 5,Note 7,Note 7 Lite,Note 8,Note 10,Note 10 Pro,Note 11,Note 11 Pro,Note 11s,Note 12,Note 12 2023,Note 30,Note 30i,Note 30 Pro,Note 40,Note 40s,Note 40 Pro,Note 50,Note 50s,Note 50x,Note 50 Pro,Smart 4,Smart 4C,Smart 5,Smart 6,Smart 6 HD,Smart 6 Plus,Smart 7,Smart 8,Smart 8 Pro,Smart 9,Smart 10,Smart 10 Plus,Zero 8,Zero 20,Zero 30,Zero 40',
  Tecno: 'Camon 18,Camon 19,Camon 20,Camon 20 Pro,Camon 30,Camon 40,Pop 5,Pop 7,Pop 8,Pop 9,Pova,Pova 2,Pova 3,Pova 4,Pova 5,Pova 5 Pro,Pova 6,Pova 7,Spark 6 Go,Spark 7,Spark 8C,Spark 10,Spark 10C,Spark 10 Pro,Spark 20,Spark 20C,Spark 20 Pro,Spark 30,Spark 30C,Spark 30 Pro,Spark 40,Spark 40 Pro,Spark Go 1,Spark Go 2,Spark Go 2023,Spark Go 2024',
  Itel: 'A05s,A27,A48,A49,A50,A60s,A70,A80,A90,P40,P55,P55 5G,P65,RS4,S23,S23 Plus,S24,Vision 1 Pro,Vision 3,Vision 3 Plus',
  iQOO: 'Neo 7,Neo 9,Z5,Z7,Z7x,Z9,Z9x,Z10,Z10x',
  Huawei: 'Nova 2i,Nova 3i,Nova 5T,P30,P30 Lite,Y5 2018,Y5 2019,Y6 2018,Y6 Pro 2019,Y6p,Y7 Prime 2018,Y7 Pro 2019,Y7p,Y9 2019,Y9 Prime 2019',
  Asus: 'Zenfone 3,Zenfone 3 Max,Zenfone 4 Selfie,Zenfone 5,Zenfone Live L1,Zenfone Max M1,Zenfone Max M2,Zenfone Max Pro M1,Zenfone Max Pro M2,ROG Phone 2,ROG Phone 3,ROG Phone 5,ROG Phone 6',
  Advan: 'G5,G9,NasaPro',
  Evercross: '',
  Nokia: '',
  Sony: 'Xperia 1,Xperia XZ2',
})

const LAPTOP = susun({
  Asus: 'A407M,A407U,A409F,A409M,A409U,A412D,A412F,A413E,A416F,A416J,A416M,A43S,A442U,A450C,A451L,A455L,A456U,A509F,A516J,A1400E,A1404V,A1404Z,E203M,E203N,E402,E402Y,E410K,E410M,ExpertBook B5402F,ExpertBook P1411C,G414J,K401U,K403F,K42F,K45V,K46C,M409D,M415D,M508V,N43S,N46J,P2430U,ROG G512L,ROG GL553V,TP300L,TUF FX505D,TUF Gaming A15,TUF Gaming F15,UX411U,VivoBook 14X,VivoBook Flip 14,VivoBook Go 14,VivoBook Pro 14,X200M,X201E,X407M,X412F,X415,X425L,X44A,X441B,X441M,X441N,X441S,X441U,X450C,X451C,X452E,X453M,X454Y,X455L,X509F,X533M,X550Z',
  Acer: 'Aspire 3 A314-22,Aspire 3 A314-32,Aspire 3 A314-35,Aspire 5 A514,Aspire 5 A515,Aspire 7 A715,Aspire 4739,Aspire 4752,Aspire E1-431,Aspire E1-471,Aspire E5-421,Aspire E5-475,Aspire E5-575,Aspire ES1-111,Aspire ES1-132,Aspire ES1-432,Aspire Lite 14,Aspire One 722,Aspire One 756,Aspire V5-122,Aspire V5-132,Aspire Z1402,Chromebook C720,Nitro 5 AN515,Nitro V15,Predator Helios Neo 16,Swift 1,Swift 3,Swift 5,TravelMate P214,TravelMate T243',
  Lenovo: 'B40-30,B40-70,B40-80,E10-30,G40-30,G40-45,G40-70,G40-80,G400,G400s,G460,G480,IdeaPad 1,IdeaPad 100,IdeaPad 110,IdeaPad 120,IdeaPad 130,IdeaPad 3,IdeaPad 300,IdeaPad 310,IdeaPad 320,IdeaPad 330,IdeaPad 5,IdeaPad Flex 3,IdeaPad Flex 5,IdeaPad Gaming 3,IdeaPad S145,IdeaPad S340,IdeaPad Slim 1,IdeaPad Slim 3,IdeaPad Slim 5,Legion 5,LOQ 15,ThinkPad E14,ThinkPad E440,ThinkPad E550,ThinkPad E585,ThinkPad L13,ThinkPad L14,ThinkPad L390,ThinkPad T14,ThinkPad T420,ThinkPad T430,ThinkPad T440,ThinkPad T450,ThinkPad T460,ThinkPad T460s,ThinkPad T470,ThinkPad T470s,ThinkPad T480,ThinkPad T480s,ThinkPad T490,ThinkPad W530,ThinkPad X13,ThinkPad X220,ThinkPad X230,ThinkPad X240,ThinkPad X250,ThinkPad X260,ThinkPad X270,ThinkPad X280,ThinkPad X390,ThinkPad Yoga 12,V110,V130,V14,V15,Yoga 11E,Yoga 520,Yoga 7',
  HP: '14-AC,14-AF,14-AM,14-AN,14-BS,14-BW,14-CK,14-CM,14-DQ,14-G102AU,14s-CF,14s-DK,14s-DQ,14s-FQ,15-DB,240 G5,240 G7,240 G8,245 G7,250 G8,430,1000,EliteBook 820 G3,EliteBook 840 G3,EliteBook 840 G5,EliteBook 745 G6,Envy,Pavilion 14,Pavilion Gaming 15,ProBook 430 G3,ProBook 440 G5,ProBook 6450B,Victus 15',
  Dell: 'Alienware 15 R4,Chromebook 3180,Inspiron 3421,Inspiron 3458,Inspiron 3462,Inspiron 3467,Inspiron 3480,Inspiron 3493,Inspiron 5437,Latitude 3310,Latitude 5285,Latitude 5290,Latitude 5480,Latitude 5490,Latitude 7210,Latitude 7280,Latitude 7390,Latitude 7480,Latitude 7490,Latitude E5450,Latitude E6400,Latitude E7450,Vostro 3400',
  Toshiba: 'Dynabook R734,Satellite C640,Satellite C800,Satellite L40-A,Satellite L45-B,Satellite L510,Satellite L635,Satellite L645,Satellite L740,Satellite L745,Satellite P755,Tecra Z50-A,X20W-E',
  Axioo: 'Hype 5,MyBook 11G,MyBook 14E,MyBook 14F,MyBook 14H,MyBook Hype 1,MyBook Pro,Pongo 725,SlimBook 14',
  Advan: '1701,Soulmate,WorkPlus,WorkPro',
  MSI: 'GF63,Katana,Modern 14,Modern 15,Thin 15',
  Infinix: 'InBook X1,InBook X2',
  Zyrex: 'Chromebook M432,Kintamani,Sky 232',
  Microsoft: 'Surface Pro 6,Surface Pro 7',
})

const TABLET = susun({
  Samsung: 'Tab A 8.0,Tab A7,Tab A7 Lite,Tab A8,Tab A9,Tab A9 Plus,Tab A11,Tab S2,Tab S6,Tab S6 Lite,Tab S7,Tab S7 FE,Tab S8,Tab S9,Tab S9 FE,Tab S10',
  iPad: '2,3,4,Gen 5,Gen 6,Gen 7,Gen 8,Gen 9,Gen 10,Gen 11,Air,Air 2,Air 3,Air 4,Air 5,Mini 1,Mini 2,Mini 3,Mini 4,Mini 5,Mini 6,Pro 9.7,Pro 10.5,Pro 11,Pro 12.9',
  Xiaomi: 'Pad 5,Pad 6,Pad 7',
  Redmi: 'Pad,Pad 2,Pad Pro,Pad SE',
  Lenovo: 'Tab M8,Tab M9,Tab M10,Tab P11',
  Huawei: 'MatePad 11,MatePad SE,MatePad T8,MatePad T10',
  Oppo: 'Pad Air,Pad Neo,Pad SE',
  Realme: 'Pad,Pad Mini',
  Infinix: 'XPad',
  Advan: 'Tab A8,Tab VX',
  Evercross: 'AT7F,AT8B',
  Itel: 'Pad One',
  Dell: 'Latitude 5290,Latitude 7210',
  Smartfren: 'WM8',
})
const KOMPUTER = susun({ 'PC Rakitan': '', 'All in One': '', 'Mini PC': '', Monitor: '', HP: '', Dell: '', Lenovo: '', Asus: '', Acer: '', iMac: '' })
const LAIN = susun({ 'Charger Laptop': '', 'Charger HP': '', Smartwatch: '', Speaker: '', Keyboard: '', Mouse: '', Flashdisk: '', 'Hardisk Eksternal': '', 'Konsol Game': '', Remot: '', Printer: '', Kipas: '' })

export const JENIS_UNIT = ['HP Android', 'HP iPhone', 'Tablet', 'Laptop Biasa', 'Laptop Flagship', 'Macbook', 'Komputer', 'Lain-lain']
// Tanpa Software: yang dibutuhkan bukan barang, tapi langganan (lib/langganan.js).
export const TIPE_PEKERJAAN = ['Interface', 'Mesin', 'Lain-lain']
const UNIT = { 'HP Android': HP, 'HP iPhone': susun({ iPhone: '5,5s,6,6s,6 Plus,6s Plus,7,7 Plus,8,8 Plus,SE,SE 2020,SE 2022,X,XR,XS,XS Max,11,11 Pro,11 Pro Max,12,12 Mini,12 Pro,12 Pro Max,13,13 Mini,13 Pro,13 Pro Max,14,14 Plus,14 Pro,14 Pro Max,15,15 Plus,15 Pro,15 Pro Max,16,16e,16 Plus,16 Pro,16 Pro Max,17,17 Pro,17 Pro Max' }), Tablet: TABLET, Laptop: LAPTOP, Macbook: susun({ MacBook: 'Air A1466,Air A1932,Air A2179,Air A2337,Air A2681,Pro A1278,Pro A1502,Pro A1706,Pro A1708,Pro A1989,Pro A2159,Pro A2289,Pro A2338,Pro A2442' }), Komputer: KOMPUTER, 'Lain-lain': LAIN }
// Laptop Biasa & Flagship memakai daftar merk yang sama.
const kelompok = (jenis) => (jenis?.startsWith('Laptop') ? 'Laptop' : UNIT[jenis] ? jenis : 'Lain-lain')
// Sparepart yang sama berlaku untuk sekeluarga unit.
export const keluarga = (jenis) => (/^(HP|Tablet)/.test(jenis || '') ? 'HP' : /^(Laptop|Macbook|Komputer)/.test(jenis || '') ? 'Laptop' : 'Lain-lain')

const IC = ['IC Cas', 'IC Power', 'IC Audio']
const SPAREPART = {
  HP: { Interface: ['Kamera Belakang', 'Kamera Depan', 'Fingerprint'], Mesin: [...IC, 'IC Lampu', 'IC Sinyal', 'IC eMMC', 'Soket LCD', 'Soket Baterai', 'Dioda', 'Elco', 'Kapasitor', 'Resistor'] },
  Laptop: { Interface: ['Speaker', 'Fleksibel LCD', 'Touchpad', 'Casing'], Mesin: [...IC, 'IC BIOS', 'Mosfet', 'Soket DC', 'Soket USB', 'Soket RAM', 'Elco', 'Kapasitor', 'Resistor'] },
  'Lain-lain': { Interface: ['Konektor Cas', 'Baterai', 'Speaker'], Mesin: [] },
}
// Ukuran barang universal (boleh dikosongkan).
const UKURAN = {
  'Konektor Cas': ['Type-C', 'Micro', 'Lightning'],
  Keytune: ['Kaki 2', 'Kaki 4'],
  Charger: ['Type-C 45W', 'Type-C 65W', 'Type-C 100W'],
  SSD: ['SATA 128GB', 'SATA 256GB', 'SATA 512GB', 'SATA 1TB', 'NVMe 128GB', 'NVMe 256GB', 'NVMe 512GB', 'NVMe 1TB'],
  RAM: ['DDR3 2GB', 'DDR3 4GB', 'DDR3L 4GB', 'DDR3L 8GB', 'DDR4 4GB', 'DDR4 8GB', 'DDR4 16GB', 'DDR5 8GB', 'DDR5 16GB'],
}
const LCD_LAPTOP = ['11.6 slim 30 pin', '14 slim 30 pin', '14 slim 40 pin', '14 tebal 40 pin', '15.6 slim 30 pin', '15.6 slim 40 pin']

// "Ganti LCD Saja" -> "LCD", "Upgrade SSD" -> "SSD", "Full Cleaning + Repasta" ->
// "Pasta". Kosong = pekerjaan itu tidak butuh barang.
export function namaSparepart(subKategori) {
  const s = String(subKategori || '').replace(/\s+/g, ' ').trim()
  if (/^jasa/i.test(s)) return ''
  if (/repasta/i.test(s)) return 'Pasta'
  const m = /^(ganti|upgrade|tambah|beli) (.+)$/i.exec(s)
  if (!m) return ''
  return m[2].replace(/\s*\+\s*(copy truetone|kalibrasi bh)/i, '').replace(/ (saja|utama|di mesin.*)$/i, '').replace(/^ram$/i, 'RAM')
    .replace(/flexsible/i, 'Fleksibel').replace(/\s*\/\s*/g, ' ').replace(/\s*\+\s*/g, ' Dengan ').trim()
}

const refTambahan = () => doc(db, 'pengaturan', 'tipeUnit')
let tambahan = null // sekali baca selama aplikasi terbuka
const perJenis = {}
export async function muatTambahan() {
  if (!tambahan) { const d = await getDoc(refTambahan()); tambahan = (d.exists() && d.data().daftar) || [] }
  return tambahan
}
async function muatSub(jenis) {
  if (!perJenis[jenis]) perJenis[jenis] = (await getDocs(query(collection(db, 'kategoriEksekusi'), where('jenisUnit', '==', jenis)))).docs.map((d) => d.data())
  return perJenis[jenis]
}
const unik = (daftar) => { const ada = new Set(); return daftar.filter((x) => { const k = samakan(x); if (!k || ada.has(k)) return false; ada.add(k); return true }) }
const ambil = (tambah, kunci) => tambah.filter((t) => t.startsWith(kunci)).map((t) => t.slice(kunci.length))

export async function sparepartDari(jenis, pekerjaan, tambah) {
  const sub = (await muatSub(jenis)).filter((k) => k.kategori === pekerjaan).map((k) => namaSparepart(k.subKategori))
  return unik([...sub, ...(SPAREPART[keluarga(jenis)][pekerjaan] || []), ...ambil(tambah, kunciSparepart(jenis, pekerjaan))]).sort((a, b) => a.localeCompare(b, 'id'))
}
export const kunciSparepart = (jenis, pekerjaan) => `#${keluarga(jenis)}|${pekerjaan}|`
export const kunciMerk = (jenis) => `*${kelompok(jenis)}|`
export const kunciSeri = (jenis, merk) => `${kelompok(jenis)}|${merk}|`
export const kunciUkuran = (part) => `=${part}|`
// Tempat belanja sparepart (beliDi & retur nyaldo).
export const KUNCI_TOKO_SPAREPART = '@'
export const tokoSparepartDari = (tambah) => unik(ambil(tambah, KUNCI_TOKO_SPAREPART)).sort((a, b) => a.localeCompare(b, 'id'))
// Dikelompokkan menurut daerah = kata terakhir namanya ("Apac Mranggen").
export const DAERAH_TOKO = ['Mranggen', 'Gajah', 'Sriwijaya']
export const pisahDaerah = (nama) => {
  const d = DAERAH_TOKO.find((x) => nama.toLowerCase().endsWith(` ${x.toLowerCase()}`))
  return d ? { daerah: d, pendek: nama.slice(0, -d.length - 1).trim() } : { daerah: 'Lainnya', pendek: nama }
}
export const merkDari = (jenis, tambah) => unik([...Object.keys(UNIT[kelompok(jenis)]), ...ambil(tambah, kunciMerk(jenis))])
export const seriDari = (jenis, merk, tambah) => unik([...(UNIT[kelompok(jenis)][merk] || []), ...ambil(tambah, kunciSeri(jenis, merk))])
  .sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
export const ukuranDari = (jenis, part, tambah) => unik([...(part === 'LCD' && keluarga(jenis) === 'Laptop' ? LCD_LAPTOP : UKURAN[part] || []), ...ambil(tambah, kunciUkuran(part))])

// "a5s" -> "A5s", "note 9" -> "Note 9"
export const rapikan = (t) => t.trim().replace(/[|/,]/g, ' ').replace(/\s+/g, ' ').replace(/(^|\s)([a-z])/g, (_, a, b) => a + b.toUpperCase())
export function samakan(t) { return t.toLowerCase().replace(/[^a-z0-9+]/g, '') }

export async function tambahPilihan(kunci, nama) {
  const isi = kunci + nama
  await setDoc(refTambahan(), { daftar: arrayUnion(isi) }, { merge: true })
  tambahan = [...(tambahan || []), isi]
  return tambahan
}

// Seri dengan "Note", "Hot", dll ditulis belakangan supaya "Redmi 9A/Note 9" tidak
// terbaca "Note 9A". -> "LCD Oppo A5s/A7 keterangan"
export function susunNama({ part, universal, ukuran, untuk, keterangan }) {
  const seri = (t) => (/^(note|hot|smart|spark|narzo)\b/i.test(t) ? 1 : 0)
  const bagian = [...new Set(untuk.map((u) => u.merk))].map((m) => {
    const tipe = untuk.filter((u) => u.merk === m).map((u) => u.seri).sort((a, b) => seri(a) - seri(b) || a.localeCompare(b, 'id', { numeric: true }))
    return `${m} ${tipe.join('/')}`
  })
  return [part, universal ? ukuran || 'Universal' : bagian.join('/'), String(keterangan || '').trim() && `(${String(keterangan).trim()})`].filter(Boolean).join(' ')
}
