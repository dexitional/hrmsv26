import { useEffect, useRef, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { PdfViewer } from '#/components/admin/pdf-viewer'
import { errorMessage } from '#/lib/api-client'

// Opens a relative's medical pass (85 × 55 mm card) in the PDF popup, where it
// can be printed or downloaded. The PDF is fetched first so a problem (no
// relative code, not recorded as alive, signed out) shows as a message rather
// than an error page inside the popup.
export function MedicalPassButton({ relativeId, name }: { relativeId: number; name?: string }) {
  const [busy, setBusy] = useState(false)
  const [url, setUrl] = useState<string | null>(null)
  const pending = useRef(false)
  const endpoint = `/api/portal/relatives/${relativeId}/medical-pass.pdf`

  // Free the PDF once the popup closes (or the row goes away).
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url])

  async function open() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const response = await fetch(endpoint, { credentials: 'include', cache: 'no-store' })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error ?? 'Could not create the medical pass. Please try again.')
      }
      if (!response.headers.get('content-type')?.includes('application/pdf'))
        throw new Error('Could not create the medical pass. Please sign in and try again.')
      setUrl(URL.createObjectURL(await response.blob()))
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <Button size="sm" variant="outline" disabled={busy} onClick={() => void open()} title="View, print or download · 85 × 55 mm card">
        {busy ? <Loader2 className="animate-spin" /> : <Printer />}
        {busy ? 'Preparing…' : 'Medical pass'}
      </Button>
      <PdfViewer
        url={url}
        title={name ? `Medical pass · ${name}` : 'Medical pass'}
        downloadUrl={`${endpoint}?download=1`}
        onClose={() => setUrl(null)}
      />
    </>
  )
}
