import {
  ArrowLeftRight,
  BadgePercent,
  Banknote,
  Coins,
  Home,
  Link2,
  Package,
  Palette,
  Repeat,
  Settings,
  ShieldCheck,
  SquareTerminal,
  Undo2,
  User,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export type NavigationEntry = { label: string; href: string; icon: LucideIcon; exact?: boolean; badge?: string }

export const PRIMARY_NAVIGATION: NavigationEntry[] = [
  { label: 'Home', href: '/dashboard', icon: Home, exact: true },
  { label: 'Balances', href: '/dashboard/balances', icon: Coins },
  { label: 'Payments', href: '/dashboard/payments', icon: ArrowLeftRight },
  { label: 'Customers', href: '/dashboard/customers', icon: User },
  { label: 'Product catalog', href: '/dashboard/products', icon: Package },
]

export const PRODUCT_NAVIGATION: NavigationEntry[] = [
  { label: 'Payment links', href: '/dashboard/payment-links', icon: Link2 },
  { label: 'Subscriptions', href: '/dashboard/subscriptions', icon: Repeat },
  { label: 'Coupons', href: '/dashboard/coupons', icon: BadgePercent },
  { label: 'Refunds', href: '/dashboard/refunds', icon: Undo2 },
  { label: 'Payouts', href: '/dashboard/payouts', icon: Banknote },
]

export const SETUP_NAVIGATION: NavigationEntry[] = [
  { label: 'Wallets', href: '/dashboard/wallets', icon: Wallet },
  { label: 'Checkout design', href: '/dashboard/branding', icon: Palette },
  { label: 'Developers', href: '/dashboard/developers', icon: SquareTerminal },
  { label: 'Settings', href: '/dashboard/settings', icon: Settings },
]

export const ADMIN_NAVIGATION: NavigationEntry[] = [{ label: 'Server admin', href: '/dashboard/admin', icon: ShieldCheck }]

export const isNavigationActive = (pathname: string, entry: Pick<NavigationEntry, 'href' | 'exact'>) =>
  entry.exact ? pathname === entry.href : pathname === entry.href || pathname.startsWith(`${entry.href}/`)
