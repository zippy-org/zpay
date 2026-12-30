# Architecture ZPay

ZPay est un processeur de paiement crypto **auto-hébergé, non-custodial, 0 % de commission**, avec l'expérience marchand de Stripe. Ce document décrit les choix back-end issus de l'audit (`research/AUDIT.md`).

## 1. Vue d'ensemble

```
                    ┌──────────────────────────── VPS (Docker Compose) ───────────────────────────┐
 Client ──HTTPS──▶  │ Caddy (TLS auto) ──▶ apps/web (Next.js 15)                                    │
                    │                       ├─ Dashboard marchand (tRPC, session)                  │
                    │                       ├─ Checkout hébergé /pay /c /l /portal /refund         │
                    │                       ├─ API publique REST /api/v1 (clés sk_/pk_)            │
                    │                       └─ Docs OpenAPI /docs                                  │
                    │                                   │                                          │
                    │                          packages/core (domaine)  ◀── packages/db (Prisma)  │
                    │                                   │                         │                │
                    │ apps/worker ──────────────────────┘                   PostgreSQL 16          │
                    │   ├─ watchers de chaînes (adaptateurs)  ──▶ RPC/indexeurs (publics ou vos nœuds)
                    │   ├─ moteur d'invoices (expiration, monitoring, états)                       │
                    │   ├─ taux de change (agrégation multi-sources)                               │
                    │   ├─ outbox webhooks + emails (retries persistants)                          │
                    │   └─ scheduler abonnements / dunning / sweeps                                │
                    └──────────────────────────────────────────────────────────────────────────────┘
```

- **Monorepo pnpm** : `packages/db`, `packages/core`, `packages/contracts`, `apps/web`, `apps/worker`.
- **Une seule source de vérité métier** : `packages/core`. L'API REST, le tRPC du dashboard et le worker appellent les mêmes services → pas de divergence front/back.
- **Postgres = file de travail** : outbox webhooks/emails, verrous (`pg_try_advisory_lock`), curseurs de chaînes. Pas de Redis requis. Plusieurs workers peuvent tourner (verrous par tâche).

## 2. Montants
- Montants **fiat** : chaînes décimales (`"49.99"`) dans l'API, `numeric(20,8)` en base.
- Montants **crypto** : unités atomiques (`numeric(78,0)`) en base ; l'API expose `amount` (décimal) et `amount_atomic` (entier en chaîne). Calculs en `BigInt`, jamais en flottant.

## 3. Stratégies de réception (toutes non-custodiales)
| Stratégie | Chaînes | Principe |
|---|---|---|
| `xpub` | BTC, LTC, DOGE, BCH, DASH, ZEC-t, EVM, Tron | Adresse unique dérivée `…/0/i` d'une clé publique étendue. Dérivation *lazy* (à la sélection), recyclage des adresses jamais créditées. |
| `smartsweep` | 8 chaînes EVM | Adresse **CREATE2 contrefactuelle** (clone ERC-1167) liée au *collector* (cold wallet) via le sel → personne ne peut détourner les fonds. `sweep()` est sans permission : le marchand peut balayer depuis son propre wallet (bouton dashboard) ou via un hot wallet de gas optionnel. |
| `memo` | Solana (Solana Pay `reference`), TON (comment), XRP (destination tag), Stellar (memo) | Une adresse marchand + un identifiant par invoice. Aucun sweep. |
| `node` | Lightning (LND, CLN, LNbits), Monero (wallet-rpc view-only) | Le nœud du marchand émet la requête (BOLT11 / sous-adresse). |

Le « montant unique » (Bitcart) est volontairement **exclu** : il casse les paiements depuis exchange et les paiements partiels.

## 4. Détection
| Famille | Backend | Méthode |
|---|---|---|
| UTXO | Esplora (mempool.space, electrs), Blockbook (Trezor), bitcoind RPC | Polling des adresses surveillées, confirmations = tip − hauteur + 1, réorg = tx disparue |
| EVM | JSON-RPC | Tokens : `eth_getLogs(Transfer, to ∈ adresses)` par plages ; natif : soldes via **Multicall3** + résolution de la tx dans les blocs récents ; réorg : re-vérification du reçu |
| Tron | TronGrid / java-tron HTTP | `/v1/accounts/{a}/transactions[/trc20]` (non confirmées + `only_confirmed`) |
| Solana | RPC | `getSignaturesForAddress(reference)` + `getTransaction` (diff pre/post balances, SPL par mint) |
| TON | toncenter v3 | transactions entrantes + jetton transfers, match sur le commentaire |
| XRP | rippled JSON-RPC | `account_tx`, match `DestinationTag`, **`delivered_amount` uniquement** (anti partial-payment) |
| Stellar | Horizon | `/accounts/{id}/payments`, match memo |
| Monero | monero-wallet-rpc | `get_transfers` sur les sous-adresses |
| Lightning | LND/CLN/LNbits | état de l'invoice (settled) |

Chaque adaptateur implémente `ChainAdapter` (`packages/core/src/chains/types.ts`) : `deriveAddress`, `createPaymentRequest`, `scan(watchList)`, `health()`. En **mode test**, les mêmes adaptateurs pointent vers les testnets et le **simulateur** injecte des paiements sans blockchain.

## 5. Cycle de vie d'une invoice
```
open ──paiement détecté──▶ processing ──confirmations atteintes & montant ≥ dû×(1−tolérance)──▶ paid
  │                           │
  │ expiration                └─ tx réorganisée / double-dépense ──▶ invalid
  ▼
expired ──paiement pendant la fenêtre de monitoring──▶ paid (exception = paid_late)
open ──annulation──▶ canceled
```
Exceptions : `underpaid` (partiel, complétable sur la même adresse), `overpaid` (excédent crédité au solde client selon la politique du store), `paid_late`, `marked` (marquage manuel).
Le **devis** (`PaymentOption`) verrouille le taux pendant `rate_lock_minutes` ; à expiration le checkout re-cote le **reste dû** sur la même adresse.

## 6. Abonnements
Prix récurrent → `Subscription` (`trialing | active | past_due | canceled | unpaid | paused | incomplete`). Le scheduler crée l'invoice de renouvellement `renewal_lead_days` avant l'échéance ; **s'il y a assez de solde prépayé client dans la devise, il est débité automatiquement** (vrai renouvellement sans action) ; sinon l'invoice est envoyée par email, rappels J-3/J-1/J+1, période de grâce (`grace_days`) puis `past_due → canceled`. Portail client : recharge du solde, annulation, factures.

## 7. Webhooks
- Événements `evt_*` persistés (`Event`), une `WebhookDelivery` par endpoint abonné.
- En-tête `ZPay-Signature: t=<unix>,v1=<hex(HMAC_SHA256(secret, "<t>.<body>"))>` — vérifiable avec le même code que Stripe.
- Backoff : 1 min, 5 min, 30 min, 2 h, 5 h, 10 h, 10 h … (≈ 3 jours, 12 tentatives) ; endpoint désactivé après 5 jours d'échecs continus ; redelivery manuelle ; événement de test.
- Anti-SSRF : refus des IP privées/loopback/link-local sauf `WEBHOOK_ALLOW_PRIVATE=1`.

## 8. Sécurité
- Aucun secret de dépense par défaut. Hot wallet de gas optionnel chiffré **AES-256-GCM** avec `ZPAY_MASTER_KEY` (32 octets). Secrets webhooks, macaroons LND, clés API LNbits également chiffrés.
- Clés API : seul le SHA-256 est stocké ; préfixe affiché ; scopes ; révocation.
- Sessions : jeton aléatoire 256 bits (hash en base), cookie `HttpOnly; SameSite=Lax; Secure`, 2FA TOTP, limitation des tentatives.
- Générateur de wallet **dans le navigateur** (BIP39) : la seed ne quitte jamais le navigateur, seule l'xpub est envoyée.

## 9. Déploiement
`docker compose up -d` : `postgres`, `web`, `worker`, `caddy`. Variables dans `.env` (voir `.env.example`). Mise à jour : `./scripts/zpay.sh update` ; sauvegarde : `./scripts/zpay.sh backup`.
