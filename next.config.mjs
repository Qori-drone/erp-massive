/** @type {import('next').NextConfig} */
const nextConfig = {
  // Penanda versi yang sedang dipasang (kode commit di Vercel; kosong saat
  // dijalankan lokal). Dipakai PemuatVersi untuk tahu ada versi baru.
  env: { NEXT_PUBLIC_VERSI: process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || '' },
};

export default nextConfig;
