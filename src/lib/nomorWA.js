// Nomor HP pelanggan boleh kosong (pelanggan tanpa nomor yang bisa dihubungi);
// kalau dikosongkan disimpan sebagai "-".
export const NOHP_KOSONG = '-'
export const rapikanNoHp = (noHp) => String(noHp || '').trim() || NOHP_KOSONG

// Nomor untuk link wa.me: 08xx -> 628xx (spasi/tanda hubung dibuang).
// Tanpa nomor ("", "-", "0") -> '' sehingga link menjadi https://wa.me/?text=...
// dan WhatsApp meminta pilih kontak sendiri.
export function nomorWA(noHp) {
  const d = String(noHp || '').replace(/\D/g, '')
  if (!d || /^0+$/.test(d)) return ''
  return d.startsWith('0') ? '62' + d.slice(1) : d
}
export const adaNomorHp = (noHp) => nomorWA(noHp) !== ''
