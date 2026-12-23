'use client'
import { useEffect, useRef, useState } from 'react'
import {
  NOTA_CSS, bangunHtmlNota, siapkanPesanNotaWA, grayscaleLogoEl, muatHtml2Canvas, cetakGambarViaIframe,
} from '@/lib/notaPDF'

// Popup nota gabungan: gambar nota (sementara, hilang saat popup ditutup),
// kalimat WA + link WA (nomer customer) yang bisa dicopy masing-masing, dan
// tombol cetak (1 halaman, ukuran kertas thermal 80mm — sama seperti sebelumnya).
export default function NotaModal({ trx, pekerjaan, toko, onTutup, judulHp }) {
  const notaRef = useRef(null)
  const canvasRef = useRef(null)
  const [gambarUrl, setGambarUrl] = useState(null)
  const [status, setStatus] = useState('memuat') // memuat | siap | gagal
  const [labelCopyLink, setLabelCopyLink] = useState('')
  // HP: langkah 1 (chat pelanggan dibuka lewat nomornya) sudah diketuk?
  const [chatDibuka, setChatDibuka] = useState(false)

  const { pesan, link, noHpPelanggan } = siapkanPesanNotaWA(trx, toko)

  useEffect(() => {
    let batal = false
    const proses = async () => {
      try {
        const html2canvas = await muatHtml2Canvas()
        const imgs = notaRef.current.querySelectorAll('img')
        await Promise.all(Array.from(imgs).map((img) => img.complete
          ? Promise.resolve()
          : new Promise((res) => { img.onload = res; img.onerror = res })))
        const logoEl = notaRef.current.querySelector('.logo img')
        await grayscaleLogoEl(logoEl)
        const canvas = await html2canvas(notaRef.current, {
          scale: 4, useCORS: true, backgroundColor: '#ffffff', logging: false,
        })
        if (batal) return
        canvasRef.current = canvas
        setGambarUrl(canvas.toDataURL('image/png'))
        setStatus('siap')
      } catch (e) {
        if (!batal) setStatus('gagal')
      }
    }
    proses()
    // Gambar nota hanya hidup selama popup ini terbuka — begitu di-unmount
    // (popup ditutup), semua state termasuk canvas & data URL ikut hilang.
    return () => { batal = true }
  }, [])

  const salinGambar = () => {
    if (!canvasRef.current) return
    canvasRef.current.toBlob(async (blob) => {
      try {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
        alert('Gambar nota disalin ke clipboard.')
      } catch (e) {
        alert('Gagal menyalin gambar. Browser ini mungkin tidak mendukung copy gambar otomatis.')
      }
    }, 'image/png')
  }

  const salinLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setLabelCopyLink('Tersalin!')
      setTimeout(() => setLabelCopyLink(''), 1500)
    } catch (e) {
      alert('Gagal menyalin link.')
    }
  }

  // HP: bagikan gambar nota + pesan sekaligus lewat menu bagikan (WhatsApp
  // memakai pesannya sebagai keterangan gambar). Kalau HP/browser tidak
  // mendukung berbagi file: unduh gambarnya lalu buka chat WA pelanggan.
  const namaFile = `Nota-${trx.kodeService || 'service'}.png`
  const simpanGambar = () => {
    if (!gambarUrl) return
    const a = document.createElement('a')
    a.href = gambarUrl
    a.download = namaFile
    document.body.appendChild(a); a.click(); a.remove()
  }
  const bagikanNota = async () => {
    if (!canvasRef.current) return
    const blob = await new Promise((res) => canvasRef.current.toBlob(res, 'image/png'))
    const file = blob ? new File([blob], namaFile, { type: 'image/png' }) : null
    if (file && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], text: pesan }) } catch (e) { /* dibatalkan */ }
      return
    }
    simpanGambar()
    window.open(link, '_blank', 'noopener')
  }
  // HP, ada nomor WA: menu bagikan tidak bisa langsung menuju nomor tertentu
  // (pelanggan yang belum disimpan pun tidak muncul di pencarian). Jadi:
  // 1) buka chat pelanggan lewat nomornya (wa.me) dengan pesan terisi,
  // 2) kirim gambar nota lewat menu bagikan — chat pelanggan sekarang ada
  //    paling atas di daftar chat terbaru WhatsApp.
  const kirimGambarSaja = async () => {
    if (!canvasRef.current) return
    const blob = await new Promise((res) => canvasRef.current.toBlob(res, 'image/png'))
    const file = blob ? new File([blob], namaFile, { type: 'image/png' }) : null
    if (file && navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }) } catch (e) { /* dibatalkan */ }
      return
    }
    simpanGambar()
    alert('Gambar nota tersimpan di HP. Lampirkan dari galeri di chat pelanggan.')
  }

  return (
    <div className="fixed inset-0 bg-black bg-opacity-60 flex items-center justify-center z-50 p-4 max-md:z-[70]"
      onClick={onTutup}>
      <style>{NOTA_CSS}</style>
      <div className="bg-white rounded-lg shadow-xl w-full max-w-4xl h-[90vh] flex flex-col sm:flex-row overflow-hidden max-md:hidden"
        onClick={(e) => e.stopPropagation()}>
        {/* Gambar nota — tidak ada header di atasnya, dimaksimalkan penuh tinggi popup. */}
        <div className="flex-1 min-w-0 h-full overflow-y-auto bg-gray-50 p-3 flex justify-center items-start sm:border-r">
          {status === 'memuat' && (
            <div className="h-40 flex items-center justify-center text-xs text-gray-400">Menyiapkan gambar nota...</div>
          )}
          {status === 'gagal' && (
            <div className="h-24 flex items-center justify-center text-xs text-red-500">Gagal membuat gambar nota.</div>
          )}
          {gambarUrl && <img src={gambarUrl} alt="Nota" style={{ width: '420px', height: 'auto', maxWidth: '100%' }} />}
        </div>

        <div className="w-full sm:w-80 shrink-0 flex flex-col overflow-hidden">
          <div className="p-4 flex flex-col gap-5 overflow-y-auto flex-1">
            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between items-center">
                <label className="text-xs text-gray-500 block">Pesan WA ({noHpPelanggan || 'tanpa nomor — pilih kontak di WhatsApp'})</label>
                <button onClick={onTutup} className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
              </div>
              <div className="bg-green-50 border border-green-200 rounded p-2 text-xs text-gray-800 whitespace-pre-wrap leading-relaxed">
                {pesan}
              </div>
              <a href={link} target="_blank" rel="noopener noreferrer"
                className="block w-full text-center bg-green-500 text-white rounded px-3 py-1.5 text-xs font-medium hover:bg-green-600">
                📤 Menuju Link WA
              </a>
              <button onClick={salinLink}
                className="w-full bg-gray-100 text-gray-700 rounded px-3 py-1.5 text-xs font-medium hover:bg-gray-200">
                🔗 {labelCopyLink || 'Copy Link WA'}
              </button>
            </div>

            <div className="flex flex-col gap-1.5 pt-1 border-t">
              <button onClick={salinGambar} disabled={status !== 'siap'}
                className={`w-full rounded px-3 py-2 text-xs font-medium mt-4 ${
                  status === 'siap' ? 'bg-blue-600 text-white hover:bg-blue-700' : 'bg-gray-100 text-gray-300 cursor-not-allowed'
                }`}>
                📋 Copy Gambar Nota
              </button>

              <button onClick={() => gambarUrl && cetakGambarViaIframe(gambarUrl)} disabled={status !== 'siap'}
                className={`w-full rounded px-3 py-2 text-xs font-bold ${
                  status === 'siap' ? 'bg-slate-800 text-white hover:bg-slate-900' : 'bg-gray-100 text-gray-300 cursor-not-allowed'
                }`}>
                🖨 Print Nota
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* HP: lembar dari bawah — tombol kirim di atas, gambar nota di bawahnya. */}
      <div className="md:hidden fixed inset-x-0 bottom-0 max-h-[94dvh] bg-white text-gray-900 rounded-t-2xl shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}>
        <div className="shrink-0 flex items-start justify-between gap-2 px-4 pt-3 pb-2 border-b border-gray-100">
          <div className="min-w-0">
            <p className="text-[16px] font-semibold">{judulHp || '🧾 Nota Selesai'}</p>
            <p className="text-[12px] text-gray-500 truncate">{trx.kodeService} · {noHpPelanggan ? `WA ${trx.noHp}` : 'tanpa nomor WA'}</p>
          </div>
          <button onClick={onTutup} aria-label="Tutup" className="shrink-0 w-8 h-8 -mr-1 flex items-center justify-center text-gray-400 text-2xl leading-none">×</button>
        </div>
        <div className="shrink-0 px-4 pt-3 pb-2 flex flex-col gap-2">
          {noHpPelanggan ? (
            <>
              <a href={link} target="_blank" rel="noopener noreferrer" onClick={() => setChatDibuka(true)}
                className={`h-11 rounded-lg text-[15px] font-semibold flex items-center justify-center gap-2 ${chatDibuka
                  ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-green-600 text-white'}`}>
                <span className={`w-5 h-5 rounded-full text-[12px] flex items-center justify-center ${chatDibuka ? 'bg-green-600 text-white' : 'bg-white/25'}`}>{chatDibuka ? '✓' : '1'}</span>
                Kirim pesan ke {trx.noHp}
              </a>
              <button onClick={kirimGambarSaja} disabled={status !== 'siap'}
                className={`h-11 rounded-lg text-[15px] font-semibold flex items-center justify-center gap-2 disabled:bg-gray-100 disabled:text-gray-400 disabled:border-transparent ${chatDibuka
                  ? 'bg-green-600 text-white' : 'bg-white text-green-700 border border-green-300'}`}>
                <span className={`w-5 h-5 rounded-full text-[12px] flex items-center justify-center ${chatDibuka ? 'bg-white/25' : 'bg-green-100'}`}>2</span>
                {status === 'siap' ? 'Kirim gambar nota' : status === 'gagal' ? 'Gagal membuat gambar nota' : 'Menyiapkan nota…'}
              </button>
              <p className="text-[12px] text-gray-500 -mt-0.5">
                {chatDibuka
                  ? 'Pilih WhatsApp → chat pelanggan ada paling atas (chat terbaru).'
                  : 'Langkah 1 langsung membuka chat pelanggan. Tekan kirim di WhatsApp, lalu kembali ke sini.'}
              </p>
            </>
          ) : (
            <>
              <button onClick={bagikanNota} disabled={status !== 'siap'}
                className="h-11 rounded-lg bg-green-600 text-white text-[15px] font-semibold disabled:bg-gray-200 disabled:text-gray-400">
                {status === 'siap' ? '📤 Kirim Nota ke WhatsApp' : status === 'gagal' ? 'Gagal membuat gambar nota' : 'Menyiapkan nota…'}
              </button>
              <p className="text-[12px] text-gray-500 -mt-0.5">Tanpa nomor WA: pilih WhatsApp, lalu cari chat pelanggan.</p>
            </>
          )}
          <div className="grid grid-cols-2 gap-2">
            <button onClick={simpanGambar} disabled={status !== 'siap'}
              className="h-9 rounded-lg bg-gray-100 text-gray-700 text-[13px] font-medium disabled:text-gray-300">⬇️ Simpan</button>
            <button onClick={() => gambarUrl && cetakGambarViaIframe(gambarUrl)} disabled={status !== 'siap'}
              className="h-9 rounded-lg bg-gray-100 text-gray-700 text-[13px] font-medium disabled:text-gray-300">🖨 Print</button>
          </div>
          <details className="text-[12px]">
            <summary className="text-blue-600 cursor-pointer select-none">Lihat isi pesan WA</summary>
            <div className="mt-1.5 bg-green-50 border border-green-200 rounded p-2 text-gray-800 whitespace-pre-wrap leading-relaxed">{pesan}</div>
          </details>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto bg-gray-50 border-t border-gray-100 p-3 flex justify-center items-start">
          {status === 'memuat' && <div className="h-32 flex items-center justify-center text-xs text-gray-400">Menyiapkan gambar nota...</div>}
          {status === 'gagal' && <div className="h-24 flex items-center justify-center text-xs text-red-500">Gagal membuat gambar nota.</div>}
          {gambarUrl && <img src={gambarUrl} alt="Nota" style={{ width: '420px', height: 'auto', maxWidth: '100%' }} />}
        </div>
      </div>

      {/* Nota asli (bukan hasil capture) — dirender di luar layar, dipakai
          html2canvas untuk membuat gambar & dipakai langsung saat Cetak
          (lewat CSS @media print di NOTA_CSS, otomatis 1 halaman ukuran 80mm). */}
      <div
        id="nota-cetak-area"
        ref={notaRef}
        style={{ position: 'fixed', top: 0, left: '-9999px' }}
        dangerouslySetInnerHTML={{ __html: bangunHtmlNota(trx, pekerjaan, toko) }}
      />
    </div>
  )
}
