// Kelengkapan unit: dipilih dari daftar (tanpa mengetik), disimpan sebagai teks
// "Charger, Tas" seperti sebelumnya supaya tampilan & data lama tetap cocok.
export const UNIT_SAJA = 'Unit saja'

const DAFTAR = {
  hp: [UNIT_SAJA, 'Casing', '1 SIM', '2 SIM', 'Memory card', 'Charger', 'Kabel data', 'Dus'],
  tablet: [UNIT_SAJA, 'Casing', 'SIM card', 'Memory card', 'Charger', 'Kabel data', 'Stylus', 'Dus'],
  laptop: [UNIT_SAJA, 'Charger', 'Tas', 'Mouse', 'Dus'],
  komputer: [UNIT_SAJA, 'Kabel power', 'Monitor', 'Keyboard', 'Mouse', 'Dus'],
  lain: [UNIT_SAJA, 'Charger', 'Kabel', 'Tas', 'Dus'],
}
// Pilihan yang saling meniadakan (memilih satu membatalkan yang lain).
export const KELOMPOK_TUNGGAL = [['1 SIM', '2 SIM']]

export function opsiKelengkapan(jenisUnit = '') {
  const j = jenisUnit.toLowerCase()
  if (j.startsWith('hp')) return DAFTAR.hp
  if (j.includes('tablet')) return DAFTAR.tablet
  if (j.includes('laptop') || j.includes('macbook')) return DAFTAR.laptop
  if (j.includes('komputer')) return DAFTAR.komputer
  return DAFTAR.lain
}

// Kata-kata di isian lama -> pilihan baku.
const SINONIM = [
  [/^(?:(?:unit|hp|laptop|leptop|tablet|pc)\s*)+(?:saja|aja)$|^(?:saja|aja)$/, UNIT_SAJA],
  [/sof?t?\s*case|casing|kesing|^case$|silikon|silicon/, 'Casing'],
  [/\b2\s*sim|sim\s*card\s*2|simcard\s*2|sim\s*2\b|dua\s*sim|dual\s*sim/, '2 SIM'],
  [/\b1\s*sim|sim\s*1\b|satu\s*sim/, '1 SIM'],
  [/sim\s*card|simcard|^sim\b|kartu sim/, 'SIM card'],
  [/micro\s*sd|sd\s*card|memory|memori|mmc|^sd$/, 'Memory card'],
  [/kabel\s*data|kabel\s*usb/, 'Kabel data'],
  [/kabel\s*power/, 'Kabel power'],
  [/^c?h?arger|^cas$|^chas$|^ces$|carger|charger|adaptor|adapter/, 'Charger'],
  [/^tas\b|ransel|sleeve/, 'Tas'],
  [/mouse/, 'Mouse'],
  [/stylus|s\s*pen|pensil/, 'Stylus'],
  [/monitor|lcd monitor/, 'Monitor'],
  [/keyboard/, 'Keyboard'],
  [/^dus$|^dos$|kardus|box|kotak/, 'Dus'],
  [/^kabel$/, 'Kabel'],
]
// Kata yang hanya menyebut unitnya sendiri (tidak perlu disimpan sebagai "lainnya").
const HANYA_UNIT = /^(?:unit|hp|laptop|leptop|tablet|pc|komputer|unit hp|unit laptop)$/

// "laptop, cas + tas" -> { dipilih: ['Charger', 'Tas'], lain: '' }
export function bacaKelengkapan(teks, jenisUnit) {
  const opsi = opsiKelengkapan(jenisUnit)
  const dipilih = new Set(), lain = []
  const bagian = String(teks || '').split(/[,+/&\n]|\bdan\b/i).map((b) => b.trim().replace(/^[-.\s]+|[-.\s]+$/g, '')).filter(Boolean)
  for (const asli of bagian) {
    // "hp aja tanpa sim card" -> unit saja (yang setelah "tanpa" diabaikan)
    let b = asli.toLowerCase().replace(/\s+/g, ' ')
    const tanpa = b.indexOf('tanpa ')
    if (tanpa >= 0) b = b.slice(0, tanpa).trim()
    if (!b) continue
    // "unit hp casing" -> buang kata unit di depan
    const inti = b.replace(/^(?:unit hp|unit laptop|unit|hp|laptop|leptop)\s+(?!saja|aja)/, '')
    const cocok = SINONIM.find(([pola]) => pola.test(inti) || pola.test(b))
    // HP tidak punya pilihan "SIM card": anggap 1 SIM; tablet sebaliknya.
    let hasil = cocok?.[1]
    if (hasil === 'SIM card' && !opsi.includes(hasil) && opsi.includes('1 SIM')) hasil = '1 SIM'
    if ((hasil === '1 SIM' || hasil === '2 SIM') && !opsi.includes(hasil) && opsi.includes('SIM card')) hasil = 'SIM card'
    if (hasil && opsi.includes(hasil)) dipilih.add(hasil)
    else if (hasil) lain.push(hasil)
    else if (!HANYA_UNIT.test(b)) lain.push(asli)
  }
  if (dipilih.has(UNIT_SAJA) && (dipilih.size > 1 || lain.length)) dipilih.delete(UNIT_SAJA)
  if (dipilih.has('1 SIM') && dipilih.has('2 SIM')) dipilih.delete('1 SIM')
  return { dipilih: opsi.filter((o) => dipilih.has(o)), lain: lain.join(', ') }
}

export function tulisKelengkapan(dipilih, lain = '') {
  return [...dipilih, ...String(lain).split(',').map((s) => s.trim()).filter(Boolean)].join(', ')
}
