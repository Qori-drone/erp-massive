// Kelengkapan unit: dipilih dari daftar (tanpa mengetik), disimpan sebagai teks
// "Charger, Tas" seperti sebelumnya supaya tampilan & data lama tetap cocok.
export const UNIT_SAJA = 'Unit saja'

const DAFTAR = {
  hp: [UNIT_SAJA, 'Casing', 'SIM card', 'Memory card', 'Charger', 'Kabel data', 'Dus'],
  tablet: [UNIT_SAJA, 'Casing', 'SIM card', 'Memory card', 'Charger', 'Kabel data', 'Stylus', 'Dus'],
  laptop: [UNIT_SAJA, 'Charger', 'Tas', 'Mouse', 'Dus'],
  komputer: [UNIT_SAJA, 'Kabel power', 'Monitor', 'Keyboard', 'Mouse', 'Dus'],
  lain: [UNIT_SAJA, 'Charger', 'Kabel', 'Tas', 'Dus'],
}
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
    if (cocok && opsi.includes(cocok[1])) dipilih.add(cocok[1])
    else if (cocok && !opsi.includes(cocok[1])) lain.push(cocok[1])
    else if (!HANYA_UNIT.test(b)) lain.push(asli)
  }
  if (dipilih.has(UNIT_SAJA) && (dipilih.size > 1 || lain.length)) dipilih.delete(UNIT_SAJA)
  return { dipilih: opsi.filter((o) => dipilih.has(o)), lain: lain.join(', ') }
}

export function tulisKelengkapan(dipilih, lain = '') {
  return [...dipilih, ...String(lain).split(',').map((s) => s.trim()).filter(Boolean)].join(', ')
}
