import { Badge } from '@/components/ui/badge'
import { type LucideIcon, AlertTriangle, Ban, Check, CircleAlert, Clock3, Hourglass, Loader2, Pause, RotateCcw, Send, ShieldAlert, Undo2, X } from 'lucide-react'

type Variant = 'success' | 'neutral' | 'destructive' | 'warning' | 'info'
type Meta = { label: string; variant: Variant; icon: LucideIcon }

const INVOICE: Record<string, Meta> = {
  open: { label: 'Awaiting payment', variant: 'neutral', icon: Clock3 },
  processing: { label: 'Confirming', variant: 'info', icon: Loader2 },
  paid: { label: 'Paid', variant: 'success', icon: Check },
  expired: { label: 'Expired', variant: 'neutral', icon: Hourglass },
  canceled: { label: 'Canceled', variant: 'neutral', icon: Ban },
  invalid: { label: 'Invalid', variant: 'destructive', icon: X },
}

const EXCEPTION: Record<string, Meta> = {
  underpaid: { label: 'Underpaid', variant: 'warning', icon: CircleAlert },
  overpaid: { label: 'Overpaid', variant: 'warning', icon: CircleAlert },
  paid_late: { label: 'Paid late', variant: 'warning', icon: Hourglass },
  marked: { label: 'Manually marked', variant: 'neutral', icon: ShieldAlert },
}

const PAYMENT: Record<string, Meta> = {
  pending: { label: 'Unconfirmed', variant: 'info', icon: Loader2 },
  confirmed: { label: 'Confirmed', variant: 'success', icon: Check },
  failed: { label: 'Dropped', variant: 'destructive', icon: X },
  reorged: { label: 'Reorganized', variant: 'destructive', icon: AlertTriangle },
  held: { label: 'Held · wrong network', variant: 'warning', icon: ShieldAlert },
}

const SUBSCRIPTION: Record<string, Meta> = {
  incomplete: { label: 'Incomplete', variant: 'neutral', icon: Clock3 },
  trialing: { label: 'Trialing', variant: 'info', icon: Hourglass },
  active: { label: 'Active', variant: 'success', icon: Check },
  past_due: { label: 'Past due', variant: 'warning', icon: CircleAlert },
  canceled: { label: 'Canceled', variant: 'neutral', icon: Ban },
  unpaid: { label: 'Unpaid', variant: 'destructive', icon: X },
  paused: { label: 'Paused', variant: 'neutral', icon: Pause },
}

const REFUND: Record<string, Meta> = {
  pending_claim: { label: 'Waiting for customer', variant: 'neutral', icon: Clock3 },
  claimed: { label: 'Ready to send', variant: 'warning', icon: Send },
  approved: { label: 'Approved', variant: 'info', icon: Check },
  sent: { label: 'Refunded', variant: 'success', icon: Undo2 },
  canceled: { label: 'Canceled', variant: 'neutral', icon: Ban },
  failed: { label: 'Failed', variant: 'destructive', icon: X },
}

const PAYOUT: Record<string, Meta> = {
  pending: { label: 'Needs approval', variant: 'warning', icon: Clock3 },
  approved: { label: 'Approved', variant: 'info', icon: Check },
  processing: { label: 'Processing', variant: 'info', icon: Loader2 },
  sent: { label: 'Sent', variant: 'success', icon: Send },
  confirmed: { label: 'Confirmed', variant: 'success', icon: Check },
  failed: { label: 'Failed', variant: 'destructive', icon: X },
  canceled: { label: 'Canceled', variant: 'neutral', icon: Ban },
}

const SESSION: Record<string, Meta> = {
  open: { label: 'Open', variant: 'neutral', icon: Clock3 },
  complete: { label: 'Complete', variant: 'success', icon: Check },
  expired: { label: 'Expired', variant: 'neutral', icon: Hourglass },
}

const WEBHOOK: Record<string, Meta> = {
  pending: { label: 'Retrying', variant: 'warning', icon: RotateCcw },
  succeeded: { label: 'Succeeded', variant: 'success', icon: Check },
  failed: { label: 'Failed', variant: 'destructive', icon: X },
  enabled: { label: 'Enabled', variant: 'success', icon: Check },
  disabled: { label: 'Disabled', variant: 'neutral', icon: Ban },
}

export const STATUS_META = { invoice: INVOICE, exception: EXCEPTION, payment: PAYMENT, subscription: SUBSCRIPTION, refund: REFUND, payout: PAYOUT, session: SESSION, webhook: WEBHOOK }
export type StatusKind = keyof typeof STATUS_META

export const StatusBadge: React.FC<{ kind: StatusKind; status: string; className?: string }> = ({ kind, status, className }) => {
  const meta = STATUS_META[kind][status] ?? { label: status.replace(/_/g, ' '), variant: 'neutral' as const, icon: Clock3 }
  const Icon = meta.icon
  return (
    <Badge variant={meta.variant} className={className}>
      {meta.label}
      <Icon strokeWidth={2.5} className={meta.icon === Loader2 ? 'animate-spin' : undefined} />
    </Badge>
  )
}

/** Invoice status + exception pill pair, used in lists and detail headers. */
export const InvoiceStatus: React.FC<{ status: string; exception?: string | null }> = ({ status, exception }) => (
  <span className="inline-flex items-center gap-1.5">
    <StatusBadge kind="invoice" status={status} />
    {exception && exception !== 'none' && <StatusBadge kind="exception" status={exception} />}
  </span>
)
