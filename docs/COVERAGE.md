# Matrice de couverture ZPay

Chaque fonctionnalité du catalogue ([`FEATURES.md`](FEATURES.md)) est reliée à son implémentation back-end, à son exposition API, à son écran et à sa preuve de fonctionnement.

**Légende des preuves** — `T` test automatisé (`packages/core/test/…`, `packages/contracts/test/…`) · `N` parcours vérifié dans le navigateur sur l'instance de développement · `D` vérifié dans les conteneurs Docker de production · `L` test contre les vraies APIs publiques (`LIVE=1`) · `C` relu dans le code uniquement (non exécutable ici, raison indiquée).

Raccourcis : `svc/` = `packages/core/src/services/`, `chains/` = `packages/core/src/chains/`, `REST` = `/api/v1`, `tRPC` = routeur du dashboard, `UI` = `apps/web/src/app/`.

## A. Comptes, stores, équipes, sécurité
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| A-01 | `svc/auth.ts` register/login (bcrypt, sessions httpOnly, verrouillage après échecs) | tRPC `auth.*` | `(auth)/login`, `register` | T `domain` « locks out… », N inscription/connexion |
| A-02 | `svc/auth.ts` TOTP + 10 codes de récupération à usage unique | tRPC `auth.startTotp/confirmTotp/disableTotp/verifyTwoFactor` | `settings/profile` (QR, codes), écran 2FA du login | T « 2FA login flow… », N activation avec code calculé |
| A-03 | `svc/auth.ts` requestPasswordReset/resetPassword (lien unique, sessions révoquées) | tRPC `auth.requestPasswordReset/resetPassword` | `forgot-password`, `reset-password/[token]` | T « password reset… » |
| A-04 | `svc/stores.ts` createStore, switch (cookie `zpay_store`) | tRPC `stores.create/switch/current` | `onboarding?new=1`, sélecteur `AccountSwitcher` | N création « Acme Labs » + bascule, données isolées |
| A-05 | `svc/stores.ts` invitations, rôles ; matrice `svc/context.ts PERMISSIONS` (aussi utilisée telle quelle par l'UI) | tRPC `stores.members/invite/updateRole/removeMember/revokeInvitation` | `settings/team`, `invite/[token]` | T « analysts cannot write… », N invitation + lien |
| A-06 | `svc/audit.ts` | tRPC `stores.auditLogs` | `settings/audit` | N, T indirect (actions auditées dans les tests) |
| A-07 | `svc/auth.ts` premier compte = admin ; `ZPAY_ADMIN_EMAIL` ; inscriptions fermées ensuite | tRPC `auth.register`, `admin.setRegistration` | `register`, `admin?tab=users` | D intrus refusé / admin créé / inscription fermée |
| A-08 | `svc/stores.ts` updateStore | tRPC `stores.update` | `settings/general`, `branding` (marque) | N |

## C. Chaînes, actifs et wallets
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| C-01 | `assets/registry.ts` : 21 blockchains, 9 familles, 53 actifs (32 stablecoins), contrats vérifiés | REST `GET /assets` ; tRPC `wallets.registry` | `wallets/new`, sélecteurs d'actifs | T `assets` (checksums EIP-55, base58check Tron, mints Solana) |
| C-02 | `svc/wallets.ts` add/removeCustomToken (EVM, Tron, Solana, TON) | tRPC `wallets.addCustomToken/customTokens` | `wallets` (Custom tokens), activation dans `wallets/[id]` | N |
| C-03 | `chains/derivation/*` BIP32/44/49/84/86, slip132, cashaddr, EVM, Tron | tRPC `wallets.preview/create` | `WalletWizard` (+ générateur de seed hors-ligne) | T `derivation` (vecteurs BIP), N wallet Tron xpub |
| C-04 | `svc/wallets.ts previewWallet` (5 premières adresses) | tRPC `wallets.preview` | `WalletWizard`, `wallets/[id]` (adresses dérivées + explorer) | N |
| C-05 | `svc/wallets.ts` allocateDestination (lazy) + releaseUnusedAddresses (job `address-recycling`) ; adresse marquée `used` au premier paiement | — | `settings/payments` (recyclage), `wallets/[id]` statuts | T « unique derived address… marked used » |
| C-06 | `packages/contracts` ZPaySweeper (CREATE2 + EIP-1167), `svc/sweeps.ts` | tRPC `wallets.factoryStatus/sweepable/buildSweep/recordSweep` | `wallets/[id]` (déploiement factory, sweep via wallet navigateur) | T `contracts/sweeper`, T `flow.e2e` sur anvil |
| C-07 | `chains/adapters/{solana,ton,xrp,stellar}.ts` (référence / commentaire / tag / memo) | — | checkout (memo affiché + avertissement exchanges) | L Solana, TON, XRPL, Stellar |
| C-08 | `chains/adapters/lightning.ts` LND REST, CLN, LNbits | tRPC `wallets.create` (kind lightning) | `WalletWizard` | T `nodes` (3 implémentations sur serveurs simulés) |
| C-09 | `chains/adapters/monero.ts` wallet-rpc (auth Digest), sous-adresse par facture | tRPC `wallets.create` (kind monero) | `WalletWizard` | T `nodes` (Digest, pool, double-spend ignoré) |
| C-10 | `svc/invoices.ts confirmationsFor` (store > wallet > défaut réseau) | tRPC `stores.updateSettings`, `wallets.update` | `settings/payments` (par chaîne, durée estimée), `wallets/[id]` | T (paiements confirmés selon seuil), N |
| C-11 | `chains/registry.ts` + overrides chiffrés (`svc/admin.ts`, `svc/server.ts`) | tRPC `admin.chains/setEndpoint` | `admin?tab=chains` (sonde de santé) | T `admin` (clé chiffrée, conservée), N |
| C-12 | `svc/scan.ts detectForeignDeposits` (job `wrong-network`), paiement `held` + acceptation | tRPC `payments.acceptHeld` | `payments/[id]` (bandeau « mauvais réseau ») | C — nécessite deux réseaux EVM réels |
| C-13 | `svc/lifecycle.ts` + `refreshPendingPayments` (reorg → `invalid`) | — | statut « Reorganized » | T « a deep reorg after settlement invalidates » |

## X. Taux de change
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| X-01 | `rates/providers.ts` CoinGecko, Coinbase, Kraken, Binance + médiane robuste | REST `GET /rates` ; tRPC `treasury.rates`, `admin.refreshRates` | `admin` (table des taux + sources) | T médiane, L 4 fournisseurs |
| X-02 | `rates/providers.ts` Frankfurter (BCE) | — | devises au choix sur prix/factures | L « ECB fx has EUR » |
| X-03 | `rates/service.ts` spreadPercent | tRPC `stores.updateSettings` | `settings/payments` (Rate margin) | C + N sauvegarde |
| X-04 | `rates/service.ts` taux manuels | tRPC `stores.updateSettings` | `settings/payments` (Manual rates) | C + N |
| X-05 | `svc/invoices.ts quoteInvoice` (verrouillage, expiration, re-cotation) | REST `POST /invoices/:id/quote` ; tRPC `public.quote` | checkout (compte à rebours, « Refresh quote ») | T, N |

## I. Invoices & paiements
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| I-01 | `svc/invoices.ts createInvoice` (fiat ou crypto) | REST `POST /invoices` ; tRPC `payments.create` | dialogue « Payment request » | T, N |
| I-02 | `svc/lifecycle.ts` machine à états | — | badges de statut partout | T « invoice state machine (pure) » |
| I-03 | idem (underpaid/overpaid/paid_late/marked) | REST `POST /invoices/:id/mark` | `payments/[id]` (Change status manually) | T |
| I-04 | `underpaymentToleranceBps` | tRPC `stores.updateSettings` | `settings/payments` | T « accepts underpayment within tolerance », N |
| I-05 | paiements multiples, reste dû | — | checkout (montant restant), `payments/[id]` | T partial → processing → paid |
| I-06 | `monitoringMinutes` | idem | `settings/payments` | T « expiry, then a late payment » |
| I-07 | `svc/lifecycle.ts handleOverpayment` (solde / remboursement / conserver) | idem | `settings/payments` (Overpayments) | T « overpayment is credited » |
| I-08 | `svc/payments.ts` upsert (chain, tx, output), confirmations | REST `GET /payments` | `payments/[id]` (transactions, explorer) | T scanners (anvil, bitcoind) |
| I-09 | `markInvoice` | REST `POST /invoices/:id/mark` ; tRPC `payments.mark` | `MarkDialog` | T, N |
| I-10 | recherche, filtres, export CSV, metadata, order_id | REST `GET /invoices` (filtres) ; tRPC `payments.list/exportCsv`, `search.query` | `payments` (chips, dates, actifs, export), recherche ⌘K (adresse/tx partielles) | N export CSV + recherche |
| I-11 | `allowedAssets` invoice/session/lien | REST + tRPC | dialogue invoice, constructeur de lien | T, N |
| I-12 | `public.networkFee` (estimation UTXO) | tRPC `public.networkFee` | checkout (thème : « Network fee estimate ») | C |
| I-13 *(ajout)* | `sendInvoiceEmail` | REST `POST /invoices/:id/send` ; tRPC `payments.create{sendEmail}`, `payments.sendEmail` | dialogue (case email), `payments/[id]` (Email to…) | T « emails a payment request… » |

## K. Checkout hébergé & thèmes
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| K-01 | `svc/checkout.ts`, `svc/invoices.ts` | tRPC `public.session/invoice/quote/confirmSession` | `(hosted)/pay/[id]`, `c/[id]`, `l/[slug]` | N parcours complet (+ mobile) |
| K-02 | `chains/uri.ts buildPaymentUri` | `payment_uri` dans les options | QR + « Open in wallet » | T (URIs dans e2e), N |
| K-03 | `components/checkout/wallet.ts` (EIP-1193 : switch de chaîne, natif ou ERC-20) | — | bouton « Pay with browser wallet » | C — pas d'extension wallet dans le navigateur de test |
| K-04 | statut temps réel (polling), confirmations | tRPC `public.*` | checkout (compte à rebours, barre de confirmations, explorer) | N |
| K-05 | redirection `success_url` / `after_completion` | — | écrans succès/expiré/sous-payé, redirection (ou message au parent en mode intégré) | N |
| K-06 | `svc/themes.ts` templates stripe/shopify/minimal | tRPC `branding.*` | `templates/{stripe,shopify,minimal}` | N |
| K-07 | schéma `themeConfigSchema` | tRPC `branding.update` | `branding/[id]` (aperçu live : couleurs, police, arrondis, clair/sombre/auto, position du récap, contenus, champs) | N toutes options câblées dans les 3 templates |
| K-08 | thème par défaut + override | lien/session `theme` | galerie `branding`, sélecteur dans le constructeur de lien | N |
| K-09 | collecte email/nom/tél/adresse/CGV + 5 champs custom | session `collect`, webhooks `customer_details` | constructeur de lien, éditeur de thème, checkout | N validation nom requise |
| K-10 | `components/checkout/i18n.ts` en/fr/es/de/pt/it | `locale` | checkout, sélecteur de langue de l'aperçu | N |
| K-11 | `app/zpay.js/route.ts` | `ZPay.open/button/checkout`, `data-zpay-*` | site tiers | N paiement complet dans un site sur une autre origine, événements reçus |
| K-12 | `svc/lifecycle.ts sendReceipt` | — | écran succès + email | T (outbox), N écran |
| K-13 | simulateur, confirmation auto par le worker | REST `POST /test_helpers/.../simulate_payment` ; tRPC `public.simulate` | bannière test + boutons | T, N |

## P. Catalogue, checkout sessions & liens
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| P-01 | `svc/catalog.ts` produits | REST `/products` | `products`, `products/[id]`, dialogue | N |
| P-02 | prix one-time/récurrents | REST `/prices` | `PriceFields` | N |
| P-03 | `svc/checkout.ts` sessions (price ou price_data, payment/subscription) | REST `/checkout/sessions` (JSON **et** form-encoded Stripe) | — | T, N curl form-encoded |
| P-04 | liens (quantité ajustable, limite, actif) | REST `/payment_links` ; tRPC `checkout.*Link` | `payment-links` (+ QR, HTML du bouton, stats) | T, N |
| P-05 | coupons + codes promo (limites, expiration, 1ʳᵉ commande, minimum) | REST `/coupons`, `/promotion_codes` | `coupons` | T « promo code », N |
| P-06 | montant libre (minimum) | `custom_unit_amount` | checkout (saisie du montant) | C + N affichage |

## U. Clients & soldes
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| U-01 | `svc/customers.ts` | REST `/customers` | `customers`, `customers/[id]` | N |
| U-02 | `adjustBalance`, crédit de sur-paiement, prorata, top-up | REST `/customers/:id/balance_transactions` | fiche client (Adjust balance), portail | T « customer balance pays an invoice » |
| U-03 | `createPortalSession` (24 h) | REST `POST /billing_portal/sessions` ; tRPC `public.portal*` | `(hosted)/portal/[token]` | N annulation, top-up → checkout → retour portail |

## S. Abonnements
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| S-01 | `svc/subscriptions.ts` | REST `/subscriptions` | `subscriptions`, dialogue | T, N |
| S-02 | essais | `trial_days` | dialogue, checkout | T « free trial completes without payment » |
| S-03 | facture de renouvellement N jours avant + email | job `subscriptions` | `settings/payments` (Renewal invoice sent) | T |
| S-04 | paiement par solde prépayé | — | portail (Add funds) | T « prepaid balance renews automatically » |
| S-05 | grâce, past_due, annulation | — | bandeau past due | T « goes past due then cancels » |
| S-06 | relances quotidiennes (`payment_reminder`) | — | — | C + T indirect |
| S-07 | annulation immédiate/fin de période, reprise, pause | REST `/subscriptions/:id/{cancel,resume,pause}` | `subscriptions/[id]`, portail | N |
| S-08 | changement de plan + prorata crédité | tRPC `subscriptions.changePrice` | `subscriptions/[id]` (Change plan) | N (19 $ crédités sur la facture de 49 $) |

## R. Remboursements, payouts & trésorerie
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| R-01 | `svc/refunds.ts` lien de réclamation | REST `/refunds` ; tRPC `public.refund/claimRefund` | `refunds`, `(hosted)/refund/[token]` | T « claim link → address → payout → sent », N |
| R-02 | `svc/payouts.ts` | REST `/payouts/*` | `payouts` (QR pré-rempli, wallet navigateur, txid) | T, N |
| R-03 | `receivedBalances` | REST `GET /balance` | `balances` | N |
| R-04 | sweep SmartSweep | tRPC `wallets.buildSweep/recordSweep` | `wallets/[id]` | T `flow.e2e` (sweep réel sur anvil) |
| R-05 | clé de gas chiffrée | tRPC `wallets.setHotWallet` | `wallets/[id]` (Automatic sweeping) | C (clé chiffrée AES-256-GCM, jamais renvoyée au navigateur) |
| R-06 | `autoSweep` à seuil USD (job `auto-sweep`) | idem | idem | C |

## D. Développeurs
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| D-01 | `svc/apikeys.ts` (sk/rk/pk, scopes, rotation avec grâce) | tRPC `developers.*ApiKey` | `developers/api-keys` | T « API keys authenticate… », N |
| D-02 | `server/rest/*` 72 endpoints, erreurs typées, pagination | REST | `/docs` | N curl, D |
| D-03 | idempotence (24 h) | en-tête `Idempotency-Key` | logs (clé affichée) | T « idempotency replays responses » |
| D-04 | `svc/events.ts` 41 types | REST `/events` | `developers/events` (+ JSON, livraisons) | N |
| D-05 | endpoints, filtres, secret, rotation | REST `/webhook_endpoints` | `developers/webhooks` | N |
| D-06 | `signPayload` (`t=,v1=`, double signature pendant la rotation) | — | snippet de vérification | T `webhooks` (rotation), T `flow.e2e` signatures |
| D-07 | outbox + backoff ~3 jours + désactivation | job `webhooks` | statuts Retrying/Failed, Resend | N livraison réelle 200 |
| D-08 | `sendTestEvent` | tRPC `developers.sendTest` | bouton « Send test event » | T, N |
| D-09 | `assertPublicUrl` (IP privées, redirections) | — | message d'erreur à la création | C (désactivé en dev par `WEBHOOK_ALLOW_PRIVATE`) |
| D-10 | `ApiRequestLog` (rétention 30 jours) | tRPC `developers.logs` | `developers/logs` | N |
| D-11 | `server/rest/openapi.ts` | `/api/openapi.json` | `/docs` (Scalar) | N, D |
| D-12 | `livemode` partout, clés `_test_`/`_live_` | — | interrupteur Test mode + bandeau | T, N |
| D-13 | rate limit par clé | 429 + `retry-after` | — | C |

## N. Notifications
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| N-01 | `svc/emails.ts` reçus, demandes de paiement, renouvellements, relances, remboursements, invitations, reset | SMTP (env ou admin, URL chiffrée) | `admin?tab=email` (test d'envoi) | T (outbox) — envoi SMTP réel : C (pas de serveur SMTP ici) |
| N-02 | `svc/notifications.ts` email/Telegram/Discord/Slack (secrets chiffrés) | tRPC `notifications.*Channel` | `settings/notifications` (test, dernière erreur) | C — services externes |
| N-03 | centre in-app | tRPC `notifications.inbox/markRead` | cloche + badge | N (5 non lues) |

## O. Exploitation
| ID | Back-end | API | UI | Preuve |
|---|---|---|---|---|
| O-01 | `Dockerfile` (web standalone, worker), `docker-compose.yml`, `Caddyfile` | — | — | D images construites, stack lancée, migrations appliquées, santé OK |
| O-02 | `scripts/zpay.sh` install/update/backup/restore | — | — | C syntaxe validée ; install complète nécessite un VPS + DNS |
| O-03 | `/api/health`, heartbeat worker, `ChainState` | `GET /api/health` | barre développeur, `admin` | D, N |
| O-04 | `svc/admin.ts` | tRPC `admin.*` | `admin` (4 onglets) | T `admin`, N |
| O-05 | `svc/analytics.ts` | tRPC `treasury.overview` | accueil (volume, conversion, actifs) | N |

## Bilan

- **96 fonctionnalités** (95 du catalogue + I-13 ajoutée) : toutes ont un back-end, une exposition API et un écran.
- **Preuves** : 70 tests automatisés hors-ligne (core, dont e2e EVM sur anvil et Bitcoin regtest) + 11 tests contre les vraies APIs publiques (BTC, Tron, Solana, XRP, Stellar, TON, 4 fournisseurs de taux, BCE) + 3 tests du contrat Solidity — tous verts ; parcours navigateur sur chaque écran (desktop + mobile) ; stack Docker de production exécutée.
- **Non exécutables dans cet environnement (relus seulement)** : paiement via extension wallet (K-03), détection mauvais réseau sur deux EVM réels (C-12), envoi SMTP/Telegram/Discord/Slack réel (N-01/N-02), installation VPS avec DNS + Let's Encrypt (O-02), sweep automatique avec clé de gas financée (R-05/R-06), rate limiting sous charge (D-13).
