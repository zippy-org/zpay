/** Inline replicas of the icons and wallet marks used by Shopify checkout. */

type IconProps = { className?: string }

export const BagIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="21"
    height="24"
    viewBox="0 0 21 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M1.6 10.2c0-1.7 1.3-3 3-3h11.8c1.7 0 3 1.3 3 3v8.6c0 2-1.6 3.6-3.6 3.6H5.2c-2 0-3.6-1.6-3.6-3.6z" />
    <path d="M6.3 10.4V5.6a4.2 4.2 0 0 1 8.4 0v4.8" />
    <path d="M6.3 10.4c.8 1.5 2.4 2.4 4.2 2.4s3.4-.9 4.2-2.4" />
  </svg>
)

export const HelpIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="9" cy="9" r="7.6" />
    <path d="M6.9 7.1a2.15 2.15 0 0 1 4.2.55c0 1.45-2.1 1.75-2.1 3" />
    <circle cx="9" cy="12.95" r=".55" fill="currentColor" stroke="none" />
  </svg>
)

export const SearchIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="7.9" cy="7.9" r="5.6" />
    <path d="m12 12 4 4" />
  </svg>
)

export const LockIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="3.6" y="7.6" width="10.8" height="8" rx="2" />
    <path d="M5.9 7.6V5.7a3.1 3.1 0 0 1 6.2 0v1.9" />
  </svg>
)

export const ChevronDownIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="14"
    height="14"
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m3.5 5.25 3.5 3.5 3.5-3.5" />
  </svg>
)

export const PhoneIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="18"
    height="18"
    viewBox="0 0 18 18"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.3"
    aria-hidden="true"
  >
    <rect x="4.6" y="2" width="8.8" height="14" rx="2" />
    <path d="M7.9 13.4h2.2" strokeLinecap="round" />
  </svg>
)

export const TagIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="14"
    height="14"
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.2"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M1.75 2.6v3.5c0 .3.1.55.3.75l5.3 5.3c.4.4 1 .4 1.4 0l3.15-3.15c.4-.4.4-1 0-1.4l-5.3-5.3a1.05 1.05 0 0 0-.75-.3H2.6a.85.85 0 0 0-.85.85Z" />
    <circle cx="4.4" cy="4.4" r=".8" fill="currentColor" stroke="none" />
  </svg>
)

export const CheckIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="14"
    height="14"
    viewBox="0 0 14 14"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="m3.2 7.3 2.5 2.5 5.1-5.6" />
  </svg>
)

export const CheckCircleIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="46"
    height="46"
    viewBox="0 0 46 46"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <circle cx="23" cy="23" r="21.5" />
    <path d="m14.5 23.5 6 6 11-12.5" />
  </svg>
)

export const ImagePlaceholderIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="28"
    height="28"
    viewBox="0 0 28 28"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.4"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <rect x="4" y="5.5" width="20" height="17" rx="2.5" />
    <circle cx="10" cy="11" r="1.8" />
    <path d="m4.5 20 6-6 4.5 4.5 3-3 5.5 5.5" />
  </svg>
)

/* ---------- Express wallet marks ---------- */

export const ShopWordmark = ({ className }: IconProps) => (
  <svg
    className={className}
    width="48"
    height="20"
    viewBox="0 0 62 26"
    fill="none"
    stroke="currentColor"
    strokeWidth="3.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-label="Shop Pay"
    role="img"
  >
    <path d="M11.2 9.3c-.9-1.2-2.4-1.9-4.2-1.9-2.3 0-3.9 1.2-3.9 2.9 0 4 8.6 2.2 8.6 6.4 0 1.9-1.8 3.2-4.4 3.2-2 0-3.7-.8-4.6-2.1" />
    <path d="M15.6 2.2v17.6" />
    <path d="M15.6 12.3c0-2.9 1.9-4.9 4.4-4.9s4.2 1.9 4.2 4.8v7.6" />
    <circle cx="34.4" cy="13.6" r="6.2" />
    <path d="M44.4 7.6v16.2" />
    <circle cx="50.6" cy="13.6" r="6.2" />
  </svg>
)

export const PayPalWordmark = ({
  className,
  width = 74,
}: IconProps & { width?: number }) => (
  <svg
    className={className}
    width={width}
    height={(width * 22) / 74}
    viewBox="0 0 74 22"
    aria-label="PayPal"
    role="img"
  >
    <text
      x="0"
      y="17"
      fontFamily="Verdana, 'DejaVu Sans', Geneva, sans-serif"
      fontStyle="italic"
      fontWeight="700"
      fontSize="19.5"
      letterSpacing="-0.6"
    >
      <tspan fill="#253b80">Pay</tspan>
      <tspan fill="#179bd7">Pal</tspan>
    </text>
  </svg>
)

export const GoogleGIcon = ({ className }: IconProps) => (
  <svg
    className={className}
    width="20"
    height="20"
    viewBox="0 0 18 18"
    aria-hidden="true"
  >
    <path
      d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
      fill="#4285F4"
    />
    <path
      d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.83.86-3.04.86-2.35 0-4.33-1.58-5.04-3.71H.96v2.33A9 9 0 0 0 9 18z"
      fill="#34A853"
    />
    <path
      d="M3.96 10.71A5.41 5.41 0 0 1 3.68 9c0-.59.1-1.17.28-1.71V4.96H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.04l3-2.33z"
      fill="#FBBC05"
    />
    <path
      d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58A8.65 8.65 0 0 0 9 0 9 9 0 0 0 .96 4.96l3 2.33C4.67 5.16 6.65 3.58 9 3.58z"
      fill="#EA4335"
    />
  </svg>
)

export const AppleLogo = ({ className }: IconProps) => (
  <svg
    className={className}
    width="17"
    height="20"
    viewBox="0 0 17 20"
    fill="currentColor"
    aria-hidden="true"
  >
    <path d="M14.1 10.6c0-2.6 2.1-3.8 2.2-3.9-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9-.8 0-2-.9-3.4-.9C3.6 4.7 2 5.7 1.1 7.3c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.5 1.3-.1 1.8-.8 3.3-.8s2 .8 3.4.8c1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9 0 0-2.7-1-2.7-4zM11.5 3c.7-.9 1.2-2 1.1-3.2-1 0-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.1 1.1.1 2.3-.6 3-1.5z" />
  </svg>
)

/* ---------- Card network badges (38x24, as shown by Shopify) ---------- */

type BadgeProps = { className?: string }

const badgeProps = {
  width: 38,
  height: 24,
  viewBox: '0 0 24 16',
  preserveAspectRatio: 'none',
  role: 'img',
} as const

export const VisaBadge = ({ className }: BadgeProps) => (
  <svg className={className} {...badgeProps} aria-label="Visa">
    <rect width="24" height="16" rx="1.9" fill="#1434cb" />
    <path
      fill="#fff"
      d="M2.79 5.91A6.4 6.4 0 0 0 1 5.24l.03-.13h2.74c.37.02.67.13.77.52l.6 2.84.18.85 1.66-4.21h1.8L6.1 11.28H4.3zm7.31 5.37H8.4l1.06-6.17h1.7zm6.17-6.02-.23 1.33-.16-.06a3.13 3.13 0 0 0-1.27-.24c-.67 0-.97.27-.98.53 0 .29.36.48.96.76.98.44 1.43.98 1.43 1.68-.02 1.28-1.18 2.1-2.97 2.1-.76 0-1.5-.15-1.9-.32l.24-1.39.23.1c.55.23.91.33 1.6.33.48 0 1-.19 1.01-.6 0-.27-.22-.47-.88-.77-.64-.3-1.5-.79-1.49-1.68.01-1.2 1.19-2.04 2.87-2.04.66 0 1.19.14 1.53.27zm2.26 3.84h1.41l-.39-1.79-.12-.53c-.08.23-.23.6-.22.6l-.68 1.72zm2.1-3.99L22 11.28h-1.58l-.2-.92h-2.18l-.36.92H15.9l2.53-5.66c.17-.4.48-.51.89-.51z"
    />
  </svg>
)

export const MastercardBadge = ({ className }: BadgeProps) => (
  <svg className={className} {...badgeProps} aria-label="Mastercard">
    <rect width="24" height="16" rx="1.9" fill="#252525" />
    <ellipse cx="9.3" cy="8" rx="4.4" ry="4.9" fill="#eb001b" />
    <ellipse cx="14.7" cy="8" rx="4.4" ry="4.9" fill="#f79e1b" />
    <path
      d="M12 4.13c1.07.9 1.76 2.3 1.76 3.87S13.07 10.97 12 11.87c-1.07-.9-1.76-2.3-1.76-3.87S10.93 5.03 12 4.13z"
      fill="#ff5f00"
    />
  </svg>
)

export const AmexBadge = ({ className }: BadgeProps) => (
  <svg className={className} {...badgeProps} aria-label="American Express">
    <rect width="24" height="16" rx="1.9" fill="#016fd0" />
    <path
      d="m13.76 13.39V7.69l10.15.01v1.58l-1.17 1.25 1.17 1.26v1.6h-1.87l-1-1.1-.98 1.1z"
      fill="#fff"
    />
    <path
      d="M14.44 12.77V8.32h3.77v1.02h-2.55v.7h2.49v1h-2.49v.69h2.55v1.04z"
      fill="#016fd0"
    />
    <path
      d="m18.2 12.77 2.08-2.23-2.08-2.22h1.61l1.28 1.41 1.28-1.41h1.54v.03l-2.04 2.19 2.04 2.16v.07h-1.56l-1.3-1.43-1.28 1.43z"
      fill="#016fd0"
    />
    <path
      d="M14.24 2.63h2.44l.86 1.95V2.63h3.02l.52 1.46.52-1.46h2.31v5.7H11.72z"
      fill="#fff"
    />
    <g fill="#016fd0">
      <path d="m14.7 3.25-1.97 4.45h1.35l.37-.89h2.02l.37.89h1.39L16.27 3.25zm.17 2.56.59-1.42.6 1.42z" />
      <path d="M18.21 7.7V3.25l1.9.01.98 2.73.99-2.74h1.83V7.7l-1.18.01V4.65l-1.11 3.04h-1.08l-1.13-3.05V7.7z" />
    </g>
  </svg>
)
