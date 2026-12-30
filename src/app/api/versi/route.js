// Versi aplikasi yang sedang dipasang; ditanyakan berkala oleh PemuatVersi.
// Statis: dibuat sekali saat build, tidak membebani server maupun Firestore.
export const dynamic = 'force-static'
export const GET = () => Response.json({ versi: process.env.NEXT_PUBLIC_VERSI || '' })
