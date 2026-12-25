import { useEffect, useState } from 'react'
import { QrKitModal } from '@/features/admin/components/qr/QrKitModal'
import { toast } from '@/components/ui/toast'
import { api, errMsg } from '@/lib/api'
import type { Table } from '@/types/domain'

interface PrintableQrKitModalProps {
  open: boolean
  onClose: () => void
  brandName: string
  outletName: string
  slug: string
  upiVpa?: string
}

/**
 * Launch-kit entry point used by onboarding and platform ops: same QR cards as the owner console. The cards carry each table's secret
 * code, so they are made from the tables as saved on the server, never from a list of names.
 */
export function PrintableQrKitModal({ open, onClose, brandName, outletName, slug, upiVpa }: PrintableQrKitModalProps) {
  const [tables, setTables] = useState<Table[]>([])
  useEffect(() => {
    if (!open) return
    let alive = true
    api.tables.list(undefined, slug).then(
      (list) => {
        if (!alive) return
        setTables(list)
        if (list.length > 0) return
        toast.info('This outlet has no tables yet. Add them under Floor & Tables, then print the cards.')
        onClose()
      },
      (err) => {
        if (!alive) return
        toast.error(errMsg(err, 'Could not load the tables for the QR cards. Please try again.'))
        onClose()
      },
    )
    return () => { alive = false }
    // the callers pass a new onClose on every render: re-reading for that would loop
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slug])

  return (
    <QrKitModal
      open={open && tables.length > 0}
      onClose={onClose}
      outletName={outletName || brandName || 'Pangat'}
      outletSlug={slug}
      upiVpa={upiVpa}
      tables={tables.map((t) => ({ label: t.tableNumber, token: t.qrToken, section: /^OD/i.test(t.tableNumber) ? 'Outdoor' : 'Indoor' }))}
    />
  )
}
