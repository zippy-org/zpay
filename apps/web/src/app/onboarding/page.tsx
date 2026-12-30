'use client'

import { Check, ExternalLink, Loader2, Sparkles } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { AuthCard, AuthShell } from '@/components/auth/AuthShell'
import { WalletWizard } from '@/components/features/wallets/WalletWizard'
import { Field, SimpleSelect } from '@/components/shared/form'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { api } from '@/lib/trpc'
import { cn } from '@/lib/utils'

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CHF', 'CAD', 'AUD', 'BRL', 'INR', 'JPY', 'MXN', 'SGD', 'AED', 'TRY', 'NGN', 'ZAR']
const STEPS = ['Your business', 'Receive crypto', 'Test it']

const Onboarding = () => {
  const router = useRouter()
  const isNewStore = useSearchParams().get('new') === '1'
  const utils = api.useUtils()
  const me = api.auth.me.useQuery()
  const [step, setStep] = useState(0)
  const [walletAdded, setWalletAdded] = useState(false)
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('USD')
  const [website, setWebsite] = useState('')
  const createStore = api.stores.create.useMutation({
    onSuccess: async () => {
      await utils.invalidate()
      setStep(1)
    },
  })
  const createInvoice = api.payments.create.useMutation()
  const complete = api.stores.completeOnboarding.useMutation()

  const tryPayment = async () => {
    const invoice = await createInvoice.mutateAsync({ amount: '25', currency, description: 'Test payment' })
    await complete.mutateAsync()
    window.open(`/pay/${invoice.id}`, '_blank', 'noopener')
    router.push(`/dashboard/payments/${invoice.id}`)
  }

  return (
    <AuthShell showTrustLine={step === 0} wide={step === 1}>
      <ol className="mb-5 flex items-center justify-center gap-2">
        {STEPS.map((label, index) => (
          <li key={label} className="flex items-center gap-2">
            <span className={cn('flex h-6 w-6 items-center justify-center rounded-full text-caption font-bold', index < step ? 'bg-status-success-fg text-white' : index === step ? 'bg-primary text-white' : 'bg-status-neutral-bg text-subdued')}>{index < step ? <Check className="h-3.5 w-3.5" /> : index + 1}</span>
            <span className={cn('hidden text-caption font-semibold sm:inline', index === step ? 'text-ink' : 'text-subdued')}>{label}</span>
            {index < STEPS.length - 1 && <span className="mx-1 h-px w-8 bg-border-strong" />}
          </li>
        ))}
      </ol>
      {step === 0 && (
        <AuthCard title={isNewStore || me.data?.stores.length ? 'Create a new store' : `Welcome${me.data?.user?.name ? `, ${me.data.user.name.split(' ')[0]}` : ''}`} description="A store groups your wallets, products, checkout design and API keys.">
          <form className="space-y-5" onSubmit={event => (event.preventDefault(), createStore.mutate({ name, defaultCurrency: currency, websiteUrl: website || undefined }))}>
            <Field label="Business name" hint="Shown on your checkout and emails.">
              <Input autoFocus value={name} onChange={event => setName(event.target.value)} className="h-9" />
            </Field>
            <Field label="Default currency" hint="Prices are set in this currency and converted to crypto at checkout.">
              <SimpleSelect value={currency} onChange={setCurrency} options={CURRENCIES.map(code => ({ value: code, label: code }))} className="h-9" />
            </Field>
            <Field label="Website" optional>
              <Input value={website} onChange={event => setWebsite(event.target.value)} placeholder="https://" className="h-9" />
            </Field>
            <Button type="submit" size="lg" className="h-10 w-full" disabled={!name || createStore.isPending}>
              {createStore.isPending && <Loader2 className="animate-spin" />}Continue
            </Button>
          </form>
        </AuthCard>
      )}
      {step === 1 && (
        <AuthCard title="Connect your first wallet" description="You are in test mode: use a testnet key or address, or generate a wallet. You can add live wallets later.">
          <WalletWizard livemode={false} compact onCreated={() => (setWalletAdded(true), setStep(2))} />
          <button type="button" className="mt-6 text-body text-subdued hover:text-ink" onClick={() => setStep(2)}>
            Skip for now
          </button>
        </AuthCard>
      )}
      {step === 2 && walletAdded && (
        <AuthCard title="You're ready to accept crypto" description="Create a test payment, open the hosted checkout and press “Simulate payment” to watch the whole flow — webhooks included.">
          <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-md bg-status-success-bg text-status-success-fg">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="flex flex-col gap-3">
            <Button size="lg" className="h-10 w-full" onClick={tryPayment} disabled={createInvoice.isPending}>
              {createInvoice.isPending ? <Loader2 className="animate-spin" /> : <ExternalLink />}Create a test payment
            </Button>
            <Button size="lg" variant="outline" className="h-10 w-full" onClick={async () => (await complete.mutateAsync(), router.push('/dashboard'))}>
              Go to the dashboard
            </Button>
          </div>
        </AuthCard>
      )}
      {step === 2 && !walletAdded && (
        <AuthCard title="Your store is ready" description="One thing left before customers can pay: connect a wallet. It only takes public information and you can do it from the dashboard at any time.">
          <div className="flex flex-col gap-3">
            <Button size="lg" className="h-10 w-full" onClick={() => setStep(1)}>
              Connect a wallet now
            </Button>
            <Button size="lg" variant="outline" className="h-10 w-full" onClick={async () => (await complete.mutateAsync(), router.push('/dashboard'))}>
              Explore the dashboard first
            </Button>
          </div>
        </AuthCard>
      )}
    </AuthShell>
  )
}

export default function OnboardingPage() {
  return (
    <Suspense>
      <Onboarding />
    </Suspense>
  )
}
