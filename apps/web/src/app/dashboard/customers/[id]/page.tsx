'use client'

import { ExternalLink, FileText, Loader2, Pencil, Plus, Repeat, Trash2, Wallet } from 'lucide-react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { useState } from 'react'
import { toast } from 'sonner'
import { CURRENCIES } from '@/components/features/create/CreateInvoiceDialog'
import { useCreate } from '@/components/features/create/CreateProvider'
import { Field, FormGrid, SimpleSelect } from '@/components/shared/form'
import { CopyableId, DetailLayout, EmptyState, formatDate, formatDateTime, formatMoney, InvoiceStatus, Money, PageHeader, Property, PropertyList, Section, StatusBadge } from '@/components/shared/page'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { api } from '@/lib/trpc'

const unix = (value: number | null | undefined) => (value ? new Date(value * 1000) : null)

const BalanceDialog = ({ open, onOpenChange, customerId }: { open: boolean; onOpenChange: (open: boolean) => void; customerId: string }) => {
  const utils = api.useUtils()
  const [direction, setDirection] = useState<'credit' | 'debit'>('credit')
  const [amount, setAmount] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [description, setDescription] = useState('')
  const adjust = api.customers.adjustBalance.useMutation({
    onSuccess: async () => {
      await utils.customers.get.invalidate({ id: customerId })
      toast.success('Balance updated')
      onOpenChange(false)
      setAmount('')
      setDescription('')
    },
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Adjust balance</DialogTitle>
          <DialogDescription>The prepaid balance pays future invoices and subscription renewals automatically.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Type">
            <SimpleSelect value={direction} onChange={value => setDirection(value as typeof direction)} options={[{ value: 'credit', label: 'Credit (add funds)' }, { value: 'debit', label: 'Debit (remove funds)' }]} />
          </Field>
          <FormGrid>
            <Field label="Amount">
              <Input inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value.replace(',', '.'))} />
            </Field>
            <Field label="Currency">
              <SimpleSelect value={currency} onChange={setCurrency} options={CURRENCIES.map(code => ({ value: code, label: code }))} />
            </Field>
          </FormGrid>
          <Field label="Description" optional>
            <Input value={description} onChange={event => setDescription(event.target.value)} placeholder="Goodwill credit" />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => adjust.mutate({ id: customerId, currency, amount: direction === 'debit' ? `-${amount}` : amount, description: description || undefined })} disabled={!amount || adjust.isPending}>
            {adjust.isPending && <Loader2 className="animate-spin" />}Apply
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

const EditDialog = ({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (open: boolean) => void; customer: { id: string; name: string | null; email: string | null; phone: string | null } }) => {
  const utils = api.useUtils()
  const [name, setName] = useState(customer.name ?? '')
  const [email, setEmail] = useState(customer.email ?? '')
  const [phone, setPhone] = useState(customer.phone ?? '')
  const update = api.customers.update.useMutation({ onSuccess: async () => (await utils.customers.invalidate(), toast.success('Customer updated'), onOpenChange(false)) })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Edit customer</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <Field label="Name">
            <Input value={name} onChange={event => setName(event.target.value)} />
          </Field>
          <Field label="Email">
            <Input value={email} onChange={event => setEmail(event.target.value)} />
          </Field>
          <Field label="Phone">
            <Input value={phone} onChange={event => setPhone(event.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => update.mutate({ id: customer.id, name, email, phone })} disabled={update.isPending}>
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>()
  const router = useRouter()
  const create = useCreate()
  const detail = api.customers.get.useQuery({ id })
  const [balanceOpen, setBalanceOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const portal = api.customers.portalLink.useMutation({
    onSuccess: async result => {
      await navigator.clipboard.writeText(result.url).catch(() => undefined)
      toast.success('Portal link copied', { description: 'Valid for 24 hours. Share it with your customer.' })
    },
  })
  const remove = api.customers.delete.useMutation({ onSuccess: () => (toast.success('Customer deleted'), router.push('/dashboard/customers')) })
  if (detail.isLoading) return <Skeleton className="h-60 w-full" />
  if (!detail.data) return <EmptyState title="Customer not found" />
  const { customer, invoices, subscriptions, balanceTransactions } = detail.data
  const balances = Object.entries(customer.balances ?? {})
  return (
    <>
      <PageHeader
        breadcrumb={{ label: 'Customers', href: '/dashboard/customers' }}
        title={customer.name || customer.email || customer.id}
        description={customer.name ? customer.email : undefined}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditOpen(true)}>
              <Pencil /> Edit
            </Button>
            <Button variant="outline" onClick={() => portal.mutate({ id })} disabled={portal.isPending}>
              <ExternalLink /> Portal link
            </Button>
            <Button variant="outline" onClick={() => create.open('subscription', { customerId: id })}>
              <Repeat /> Subscribe
            </Button>
            <Button onClick={() => create.open('invoice', { customerId: id, customerEmail: customer.email ?? undefined })}>
              <Plus /> Payment request
            </Button>
          </>
        }
      />
      <DetailLayout
        aside={
          <PropertyList>
            <Property label="Customer ID">
              <CopyableId value={customer.id} />
            </Property>
            <Property label="Email">{customer.email ?? '—'}</Property>
            <Property label="Phone">{customer.phone ?? '—'}</Property>
            <Property label="Created">{formatDateTime(unix(customer.created))}</Property>
            <Property label="Danger zone">
              <Button variant="ghost" className="-ml-2 text-destructive" onClick={() => confirm('Delete this customer?') && remove.mutate({ id })}>
                <Trash2 /> Delete customer
              </Button>
            </Property>
          </PropertyList>
        }
      >
        <Section title="Prepaid balance" size="md" description="Customers top up from their portal; renewals and invoices are charged from it first." actions={<Button variant="outline" size="sm" onClick={() => setBalanceOpen(true)}><Wallet /> Adjust</Button>}>
          <div className="flex flex-wrap gap-2">
            {balances.length ? (
              balances.map(([code, amount]) => (
                <div key={code} className="rounded-lg bg-surface-subdued px-4 py-3">
                  <div className="text-caption text-subdued">{code}</div>
                  <div className="text-heading font-bold tabular-nums text-ink">{formatMoney(amount, code)}</div>
                </div>
              ))
            ) : (
              <div className="text-body text-subdued">No balance yet.</div>
            )}
          </div>
        </Section>
        <Section title="Subscriptions" size="md">
          {subscriptions.length ? (
            <Table>
              <TableBody>
                {subscriptions.map(subscription => (
                  <TableRow key={subscription.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/subscriptions/${subscription.id}`)}>
                    <TableCell className="font-semibold">
                      <Money amount={subscription.unit_amount} currency={subscription.currency} /> <span className="font-normal text-subdued">/ {subscription.interval}</span>
                    </TableCell>
                    <TableCell>
                      <StatusBadge kind="subscription" status={subscription.status} />
                    </TableCell>
                    <TableCell className="text-right text-secondary-text">Renews {formatDate(unix(subscription.current_period_end))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-body text-subdued">No subscription.</div>
          )}
        </Section>
        <Section title="Payments" size="md">
          {invoices.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Date</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map(invoice => (
                  <TableRow key={invoice.id} className="cursor-pointer" onClick={() => router.push(`/dashboard/payments/${invoice.id}`)}>
                    <TableCell>
                      <Money amount={invoice.amount} currency={invoice.currency} />
                    </TableCell>
                    <TableCell>
                      <InvoiceStatus status={invoice.status} exception={invoice.exception} />
                    </TableCell>
                    <TableCell className="max-w-[260px] truncate text-copy">{invoice.description ?? invoice.number}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDate(unix(invoice.created))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <EmptyState icon={<FileText />} title="No payments yet" />
          )}
        </Section>
        <Section title="Balance history" size="md">
          {balanceTransactions.length ? (
            <Table>
              <TableBody>
                {balanceTransactions.map(entry => (
                  <TableRow key={entry.id}>
                    <TableCell className={Number(entry.amount) >= 0 ? 'font-semibold text-status-success-fg' : 'font-semibold text-ink'}>
                      {Number(entry.amount) >= 0 ? '+' : ''}
                      {formatMoney(entry.amount, entry.currency)}
                    </TableCell>
                    <TableCell className="text-copy">{entry.description ?? entry.type}</TableCell>
                    <TableCell className="text-right tabular-nums text-subdued">→ {formatMoney(entry.ending_balance, entry.currency)}</TableCell>
                    <TableCell className="text-right text-secondary-text">{formatDate(unix(entry.created))}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-body text-subdued">No movement.</div>
          )}
        </Section>
      </DetailLayout>
      <BalanceDialog open={balanceOpen} onOpenChange={setBalanceOpen} customerId={id} />
      <EditDialog open={editOpen} onOpenChange={setEditOpen} customer={customer} />
      {invoices.length > 0 && <Link href={`/dashboard/payments?customer=${id}`} className="hidden" />}
    </>
  )
}
