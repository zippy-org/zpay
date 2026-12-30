# ZPay

**Processeur de paiement 100 % crypto, auto-hébergé, non-custodial**, avec l'expérience marchand d'un Stripe/Shopify : dashboard complet, checkout hébergé personnalisable, liens de paiement, abonnements, remboursements, API REST compatible Stripe, webhooks signés et widget à intégrer.

> Vos clés restent dans votre wallet : ZPay ne reçoit que des informations publiques (xpub, adresse collectrice, nœud en lecture seule). Les fonds arrivent directement chez vous.

## Ce que fait ZPay

| Domaine | Fonctionnalités |
|---|---|
| **Encaissement** | 21 blockchains : Bitcoin, Litecoin, Dogecoin, Bitcoin Cash, Dash, Zcash, 8 réseaux EVM (Ethereum, BNB Chain, Polygon, Arbitrum, Optimism, Base, Avalanche, Linea), Tron, Solana, TON, XRP, Stellar, Monero, Lightning — 53 actifs dont 32 stablecoins (USDT/USDC multi-réseaux), + tokens personnalisés |
| **Wallets** | xpub watch-only (adresse unique par paiement), SmartSweep EVM (contrats CREATE2 + sweep groupé, automatisable), adresse + mémo, Lightning (LND/CLN/LNbits), Monero (wallet-rpc view-only) |
| **Checkout** | 3 templates (Stripe, Shopify, carte minimale), éditeur visuel avec aperçu live, 6 langues, mode sombre, champs personnalisés, wallet navigateur en un clic (EVM), QR, verrouillage du taux, paiements partiels/tardifs |
| **Produits** | Catalogue, prix one-shot/récurrents/montant libre, liens de paiement avec QR, coupons & codes promo |
| **Abonnements** | Facturation récurrente, essais, prorata au changement de plan, solde prépayé, relances, période de grâce, portail client |
| **Après-vente** | Remboursements réclamés par le client (il choisit crypto et adresse), payouts avec approbation, envoi via wallet navigateur, preuve on-chain |
| **Développeurs** | API REST `/api/v1` (conventions Stripe, JSON ou form-encoded, idempotence, pagination), clés secret/restricted/publishable, webhooks HMAC avec retries 3 jours et rotation sans coupure, journal d'événements et de requêtes, OpenAPI + référence interactive, `zpay.js` |
| **Équipe & sécurité** | Multi-boutiques, 5 rôles, 2FA TOTP, sessions, journal d'audit, secrets chiffrés AES-256-GCM, protection SSRF, mode test complet avec simulateur |

Détail exhaustif : [`docs/FEATURES.md`](docs/FEATURES.md) · traçabilité back → API → UI → tests : [`docs/COVERAGE.md`](docs/COVERAGE.md) · architecture : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

## Identité visuelle

ZPay fait partie de la suite Zippy : logo, favicons, icônes PWA et polices viennent du kit de marque (`../brand-kit/apps/zpay`, `../brand-kit/fonts`), copiés tels quels dans `apps/web/public/brand`, `apps/web/public/fonts` et à la racine de `public/` (favicon, apple-touch-icon, manifest). Couleur ZPay `#8544FA` (boutons, liens, graphiques), police Plus Jakarta Sans, mono JetBrains Mono. Pour mettre à jour le logo, recopiez les fichiers du kit sans les redessiner.

## Installation sur un VPS (≈ 5 minutes)

Prérequis : un serveur Linux avec Docker + le plugin Compose, un nom de domaine dont l'enregistrement A pointe vers le serveur, ports 80/443 ouverts.

```bash
git clone https://github.com/your-org/zpay.git && cd zpay
./scripts/zpay.sh install
```

Le script génère `.env` (mot de passe Postgres, `ZPAY_MASTER_KEY`), construit les images, lance PostgreSQL, le worker (qui applique les migrations), le serveur web et Caddy (HTTPS Let's Encrypt automatique). Ouvrez ensuite `https://votre-domaine` et créez le compte avec l'**email administrateur** saisi à l'installation : il devient administrateur serveur et les inscriptions publiques se ferment.

| Commande | Effet |
|---|---|
| `./scripts/zpay.sh update` | sauvegarde, met à jour le code, reconstruit et redémarre |
| `./scripts/zpay.sh backup` | dump PostgreSQL + images dans `backups/` (14 conservés) |
| `./scripts/zpay.sh restore backups/zpay-….sql.gz` | restauration |
| `./scripts/zpay.sh status` / `logs [web\|worker]` | état et journaux |

**Sauvegardez `ZPAY_MASTER_KEY` hors du serveur** : il chiffre les secrets (webhooks, nœuds, SMTP, clés RPC). Une sauvegarde de base sans cette clé est inutilisable.

### Configuration

| Variable | Rôle |
|---|---|
| `ZPAY_PUBLIC_URL` | URL publique (liens de paiement, webhooks, emails) |
| `ZPAY_MASTER_KEY` | 32 octets hex/base64, obligatoire en production |
| `ZPAY_ADMIN_EMAIL` | seul cet email peut créer le premier compte |
| `SMTP_URL`, `SMTP_FROM` | emails (reçus, factures, invitations) — aussi configurable dans *Server admin → Email* |
| `TRONGRID_API_KEY` | recommandé pour Tron |
| `RPC_<CHAIN>_<NETWORK>` | forcer un endpoint (ex. `RPC_ETHEREUM_MAINNET`) — aussi dans *Server admin → Chains & RPC* |

Par défaut ZPay utilise des endpoints publics ; pour la confidentialité et la fiabilité, branchez vos propres nœuds/indexeurs dans *Server admin*.

## Intégrer ZPay

**Sans code** : créez un lien de paiement (*Payment links*), partagez l'URL ou le QR code.

**Bouton sur votre site** :

```html
<script src="https://pay.example.com/zpay.js" defer></script>
<button data-zpay-link="https://pay.example.com/l/abc123">Payer en crypto</button>
```

`ZPay.open(url, { onSuccess, onClose })`, `ZPay.button(el, options)` et `ZPay.checkout({ key: 'pk_live_…', price: 'price_…' })` sont aussi disponibles.

**API** (côté serveur) :

```bash
curl https://pay.example.com/api/v1/checkout/sessions \
  -u sk_live_…: \
  -d "line_items[0][price_data][currency]=eur" \
  -d "line_items[0][price_data][unit_amount]=49.00" \
  -d "line_items[0][price_data][product_data][name]=Pro" \
  -d "line_items[0][quantity]=1" \
  -d "success_url=https://example.com/merci"
```

Redirigez le client vers `url`, puis écoutez le webhook `checkout.session.completed` / `invoice.paid` (en-tête `ZPay-Signature`, même schéma que Stripe). Référence complète sur `/docs`, spécification sur `/api/openapi.json`.

## Développement

```bash
pnpm install
pnpm infra:dev                      # Postgres (5434), anvil (8545), bitcoind regtest
cp .env.example .env && pnpm db:push
pnpm dev                            # web (3000) + worker
pnpm test                           # tests core (unitaires, intégration, e2e EVM)
pnpm db:seed:demo                   # comptes de démo + ~4 mois d'historique (base locale uniquement)
```

**Comptes de démo** (`pnpm db:seed:demo`, mot de passe `DemoPass!2026`) : `demo@zpay.local` (propriétaire + admin serveur), `camille@zpay.local` (admin), `yanis@zpay.local` (développeur), `sarah@zpay.local` (analyste). Deux boutiques : *Atelier Nova* (EUR, e-commerce) et *Trading Academy* (USD, abonnements), avec paiements, abonnements, liens, coupons, remboursements, payouts, sweeps, webhooks, clés API et logs. Le seed est idempotent ; les wallets sont en lecture seule, dérivés de `DEMO_MNEMONIC` (dans `.dev-credentials.local`). Le mode test contient un wallet Tron Nile pour simuler un paiement en direct.

Monorepo pnpm : `packages/db` (Prisma), `packages/core` (domaine, chaînes, services), `packages/contracts` (SmartSweep Solidity), `apps/web` (Next.js 15 : dashboard, checkout, API REST + tRPC), `apps/worker` (scanners, webhooks, emails, abonnements, sweeps).

## Licence

À définir par le propriétaire du projet. Le code de SHKeeper (GPL) n'a pas été réutilisé : seuls des concepts publics ont inspiré certaines fonctionnalités (voir `research/AUDIT.md`).
