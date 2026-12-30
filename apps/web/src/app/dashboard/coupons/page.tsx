'use client'

import { ChevronDown, Copy, Loader2, MoreHorizontal, Plus, TicketPercent, Trash2 } from 'lucide-react'
import { Fragment, useState } from 'react'
import { toast } from 'sonner'
import { useCreate } from '@/components/features/create/CreateProvider'
import { useConfirm } from '@/components/shared/ConfirmProvider'
import { Field, FormGrid } from '@/components/shared/form'
import { EmptyState, formatDate, formatMoney, fromUnix, PageHeader } from '@/components/shared/page'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Switch } from '@/components/ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import { api, type RouterOutputs } from '@/lib/trpc'

type Coupon = RouterOutputs['catalog']['coupons'][number]

const discountLabel = (coupon: Coupon) => (coupon.percent_off ? `${coupon.percent_off}% off` : coupon.amount_off ? `${formatMoney(coupon.amount_off, coupon.currency ?? 'USD')} off` : '—')
const durationLabel = (coupon: Coupon) => (coupon.duration === 'once' ? 'Once' : coupon.duration === 'forever' ? 'Forever' : `For ${coupon.duration_in_cycles} billing periods`)

const PromotionCodeDialog = ({ coupon, onOpenChange }: { coupon: Coupon | null; onOpenChange: (open: boolean) => void }) => {
  const utils = api.useUtils()
  const [code, setCode] = useState('')
  const [max, setMax] = useState('')
  const [expires, setExpires] = useState('')
  const [minimum, setMinimum] = useState('')
  const [firstTime, setFirstTime] = useState(false)
  const create = api.catalog.createPromotionCode.useMutation({
    onSuccess: async created => {
      await utils.catalog.coupons.invalidate()
      toast.success(`Code ${created.code} created`)
      onOpenChange(false)
      setCode('')
      setMax('')
      setExpires('')
      setMinimum('')
      setFirstTime(false)
    },
  })
  return (
    <Dialog open={Boolean(coupon)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>New promotion code</DialogTitle>
          <DialogDescription>{coupon ? `Customer-facing code for “${coupon.name}” (${discountLabel(coupon)}).` : ''}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Code" hint="Letters, digits, dashes. Case-insensitive at checkout.">
            <Input autoFocus value={code} onChange={event => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, ''))} placeholder="WELCOME10" />
          </Field>
          <FormGrid>
            <Field label="Max redemptions" optional>
              <Input inputMode="numeric" value={max} onChange={event => setMax(event.target.value.replace(/\D/g, ''))} placeholder="Unlimited" />
            </Field>
            <Field label="Expires on" optional>
              <Input type="date" value={expires} onChange={event => setExpires(event.target.value)} />
            </Field>
          </FormGrid>
          <Field label={`Minimum order amount${coupon?.currency ? ` (${coupon.currency})` : ''}`} optional>
            <Input inputMode="decimal" value={minimum} onChange={event => setMinimum(event.target.value.replace(',', '.'))} placeholder="0.00" />
          </Field>
          <label className="flex items-center gap-2 text-body text-ink">
            <Checkbox checked={firstTime} onCheckedChange={checked => setFirstTime(checked === true)} /> Only for customers who never paid before
          </label>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            disabled={code.length < 3 || create.isPending}
            onClick={() => coupon && create.mutate({ couponId: coupon.id, code, maxRedemptions: max ? Number(max) : null, expiresAt: expires ? new Date(`${expires}T23:59:59`) : null, minimumAmount: minimum || null, firstTimeOnly: firstTime })}
          >
            {create.isPending && <Loader2 className="animate-spin" />}
            Create code
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function CouponsPage() {
  const create = useCreate()
  const confirm = useConfirm()
  const utils = api.useUtils()
  const coupons = api.catalog.coupons.useQuery()
  const [expanded, setExpanded] = useState<string | null>(null)
  const [codeFor, setCodeFor] = useState<Coupon | null>(null)
  const refresh = () => utils.catalog.coupons.invalidate()
  const updateCoupon = api.catalog.updateCoupon.useMutation({ onSuccess: refresh })
  const deleteCoupon = api.catalog.deleteCoupon.useMutation({ onSuccess: async () => (await refresh(), toast.success('Coupon deleted')) })
  const updateCode = api.catalog.updatePromotionCode.useMutation({ onSuccess: refresh })

  return (
    <>
      <PageHeader title="Coupons" description="Discounts for checkouts, payment links and subscriptions. Share them with customers as promotion codes." actions={<Button onClick={() => create.open('coupon')}><Plus /> New coupon</Button>} />
      {coupons.isLoading ? (
        <Skeleton className="h-48 w-full" />
      ) : !coupons.data?.length ? (
        <EmptyState icon={<TicketPercent />} title="No coupons yet" description="Create a percentage or fixed discount, then give it a code like WELCOME10." action={<Button onClick={() => create.open('coupon')}><Plus /> Create a coupon</Button>} />
      ) : (
        <Table className="min-w-[760px]">
          <TableHeader>
            <TableRow>
              <TableHead className="w-8" />
              <TableHead>Coupon</TableHead>
              <TableHead>Discount</TableHead>
              <TableHead>Duration</TableHead>
              <TableHead className="text-right">Redemptions</TableHead>
              <TableHead>Valid</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {coupons.data.map(coupon => {
              const open = expanded === coupon.id
              return (
                <Fragment key={coupon.id}>
                  <TableRow className="cursor-pointer" onClick={() => setExpanded(open ? null : coupon.id)}>
                    <TableCell>
                      <ChevronDown className={cn('h-4 w-4 text-subdued transition-transform', !open && '-rotate-90')} />
                    </TableCell>
                    <TableCell>
                      <span className="block font-semibold text-ink">{coupon.name}</span>
                      <span className="block text-caption text-subdued">
                        {coupon.promotion_codes.length ? coupon.promotion_codes.map(code => code.code).join(', ') : 'No promotion code'}
                        {coupon.redeem_by ? ` · until ${formatDate(fromUnix(coupon.redeem_by))}` : ''}
                      </span>
                    </TableCell>
                    <TableCell className="font-semibold text-ink">{discountLabel(coupon)}</TableCell>
                    <TableCell className="text-copy">{durationLabel(coupon)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {coupon.times_redeemed}
                      {coupon.max_redemptions ? <span className="text-subdued"> / {coupon.max_redemptions}</span> : null}
                    </TableCell>
                    <TableCell onClick={event => event.stopPropagation()}>
                      <Switch checked={coupon.valid} onCheckedChange={valid => updateCoupon.mutate({ id: coupon.id, valid })} aria-label="Coupon valid" />
                    </TableCell>
                    <TableCell onClick={event => event.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label="Coupon actions">
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setCodeFor(coupon)}>
                            <Plus /> Add promotion code
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem className="text-destructive" onSelect={async () => (await confirm({ title: `Delete “${coupon.name}”?`, description: 'Its promotion codes stop working. Subscriptions already discounted keep their discount.', confirmLabel: 'Delete coupon', destructive: true })) && deleteCoupon.mutate({ id: coupon.id })}>
                            <Trash2 /> Delete coupon
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                  {open && (
                    <TableRow className="hover:bg-transparent">
                      <TableCell />
                      <TableCell colSpan={6} className="whitespace-normal pb-5">
                        <div className="rounded-lg bg-surface-subdued p-3">
                          <div className="mb-2 flex items-center justify-between">
                            <span className="text-body font-semibold text-ink">Promotion codes</span>
                            <Button variant="outline" size="sm" onClick={() => setCodeFor(coupon)}>
                              <Plus /> Add code
                            </Button>
                          </div>
                          {coupon.promotion_codes.length ? (
                            <div className="flex flex-col divide-y divide-border rounded-md bg-white shadow-[0_0_0_1px_var(--border)]">
                              {coupon.promotion_codes.map(code => (
                                <div key={code.id} className="flex flex-wrap items-center gap-3 px-3 py-2">
                                  <span className="font-ui-mono text-body font-semibold text-ink">{code.code}</span>
                                  <button type="button" aria-label="Copy code" className="rounded p-1 text-subdued hover:bg-surface-hover hover:text-ink" onClick={async () => (await navigator.clipboard.writeText(code.code), toast.success('Code copied'))}>
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                  <span className="flex flex-wrap gap-1.5">
                                    {code.first_time_transaction && <Badge variant="neutral">First order only</Badge>}
                                    {code.minimum_amount && <Badge variant="neutral">Min. {formatMoney(code.minimum_amount, coupon.currency ?? 'USD')}</Badge>}
                                    {code.expires_at && <Badge variant={code.expires_at * 1000 < Date.now() ? 'warning' : 'neutral'}>Expires {formatDate(fromUnix(code.expires_at))}</Badge>}
                                  </span>
                                  <span className="ml-auto text-caption tabular-nums text-secondary-text">
                                    {code.times_redeemed}
                                    {code.max_redemptions ? ` / ${code.max_redemptions}` : ''} used
                                  </span>
                                  <Switch checked={code.active} onCheckedChange={active => updateCode.mutate({ id: code.id, active })} aria-label="Code active" />
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className="text-caption text-subdued">Without a code, apply this coupon from a subscription.</p>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </Fragment>
              )
            })}
          </TableBody>
        </Table>
      )}
      <PromotionCodeDialog coupon={codeFor} onOpenChange={open => !open && setCodeFor(null)} />
    </>
  )
}
