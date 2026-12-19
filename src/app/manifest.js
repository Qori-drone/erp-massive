// Manifest web app — supaya ERP bisa dipasang di layar utama HP ("Tambahkan
// ke layar utama" / "Install app" di Chrome) dan terbuka layar penuh seperti
// aplikasi biasa. Next.js otomatis menyajikannya di /manifest.webmanifest.
export default function manifest() {
  return {
    name: 'Massive Service ERP',
    short_name: 'Massive ERP',
    description: 'ERP Massive Service Indonesia — input & pantau transaksi servis.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#0f172a',
    theme_color: '#0f172a',
    lang: 'id',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
