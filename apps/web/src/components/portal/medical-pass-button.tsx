import { useRef, useState } from 'react'
import { Loader2, Printer } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '#/components/ui/button'
import { errorMessage } from '#/lib/api-client'

export function MedicalPassButton({ relativeId }: { relativeId: number }) {
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  async function download() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    try {
      const response = await fetch(`/api/portal/relatives/${relativeId}/medical-pass.pdf`, {
        credentials: 'include',
        cache: 'no-store',
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.error ?? 'Could not create the medical pass. Please try again.')
      }
      if (!response.headers.get('content-type')?.includes('application/pdf'))
        throw new Error('Could not create the medical pass. Please sign in and try again.')
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = `medical-pass-${relativeId}.pdf`
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 60000)
    } catch (error) {
      toast.error(errorMessage(error))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() => void download()}
      title="Download PDF · 85 × 55 mm business card"
    >
      {busy ? <Loader2 className="animate-spin" /> : <Printer />}
      {busy ? 'Preparing…' : 'Medical pass'}
    </Button>
  )
}
