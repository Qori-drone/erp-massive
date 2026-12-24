// Manifest web app — supaya ERP bisa dipasang di layar utama HP ("Tambahkan
// ke layar utama" / "Install app" di Chrome) dan terbuka layar penuh seperti
// aplikasi biasa. Next.js otomatis menyajikannya di /manifest.webmanifest.
export default function manifest() {
  return {
    name: 'ERP Massive',
    short_name: 'ERP Massive',
    description: 'ERP Massive Service Indonesia — input & pantau transaksi servis.',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    // Layar pembuka saat aplikasi dibuka: latar terang + logo MASSIVE (ikon
    // 'any' yang transparan). Warna latar sama dengan LayarPembuka di layout.js.
    background_color: '#f5f9ff',
    theme_color: '#f5f9ff',
    lang: 'id',
    icons: [
      { src: '/icons/pembuka-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/pembuka-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/ikon-terang-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }
}
