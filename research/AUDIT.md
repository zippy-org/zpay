# Audit 360° — processeurs de paiement crypto open source / self-hosted

> Date : 17 octobre 2026 · Auteur : équipe ZPay
> Dépôts clonés (shallow) dans `research/repos/` — **aucun code n'a été exécuté**, l'audit est statique (lecture du code, des schémas, des specs OpenAPI et des docs).

| Projet | Dépôts clonés | Langage | Licence | Dernier commit | Taille |
|---|---|---|---|---|---|
| **BTCPay Server** | `btcpayserver`, `NBXplorer`, `btcpayserver-docker` | C# / .NET 8, ASP.NET MVC + Razor, PostgreSQL | MIT | 16/10/2026 | ~159 k lignes C# |
| **Bitcart** | `bitcart`, `bitcart-admin`, `bitcart-store`, `bitcart-frontend`, `bitcart-docker`, `bitcart-sdk`, `bitcart-plugins`, `bitccl` | Python 3.12 (FastAPI, SQLAlchemy, démons Electrum), front React/Vite (nouveau) + Vue/Nuxt (legacy) | MIT | 16/10/2026 | ~31,5 k lignes Python |
| **SHKeeper** | `shkeeper.io`, `shkeeper-docs`, `btc-shkeeper`, `bitcoin-shkeeper` (vide), `evm-shkeeper`, `ethereum-shkeeper`, `tron-shkeeper`, `solana-shkeeper`, `ton-shkeeper`, `xrp-shkeeper`, `aml-shkeeper`, `helm-charts`, `kafka-to-ws` | Python (Flask, Celery), Jinja | **GPL-3.0** | 31/08/2026 | ~10 k lignes (core) + 1 micro-service par chaîne |
| **PayRam** | `payram-scripts`, `payram-mcp`, `PayRam-Crypto-Gateway` | Bash (installeur), TypeScript (serveur MCP) ; **le cœur est une image Docker fermée** | aucune licence publiée | — | n/a |
| **Fyx Crypto Payment Form** | `Xandqua/Fyx-Cryptocurrency-Form-…` | C# WinForms | « MIT » | 01/06/2026 (auto-commit) | 1,3 k lignes |

---

## 1. BTCPay Server — la référence de maturité

### Architecture
- Monolithe ASP.NET + **NBXplorer** (indexeur UTXO dédié qui suit des *derivation schemes* xpub) + bitcoind complet. Lightning via LND / CLN / Eclair / LNbits. Altcoins via plugins (Litecoin, Dogecoin, Dash, Groestlcoin, Monacoin, BGold, Liquid, + plugins communautaires Monero, Zcash…).
- Modèle « store » multi-utilisateurs avec rôles par store (`GreenfieldStoreRolesController`, `GreenfieldStoreUsersController`) et rôles serveur.
- API **Greenfield** très complète (≈30 contrôleurs : invoices, payment requests, pull payments, payouts, payout processors, apps PoS/crowdfund, rates, webhooks, reports, users, notifications, fichiers, Lightning…). Swagger maintenu à la main (`wwwroot/swagger/v1/*.json`).
- Système de plugins (DLL chargées à chaud) + `PluginHookService`.

### Points forts (à reprendre)
1. **Machine à états d'invoice éprouvée** : `New → Processing → Settled | Expired | Invalid` + statut d'exception `PaidPartial | PaidOver | PaidLate | Marked` (`InvoiceWatcher.cs`). Fenêtre de **monitoring** après expiration pour attraper les paiements tardifs (`MonitoringExpiration`).
2. **SpeedPolicy** (0/1/2/6 confirmations) et **PaymentTolerance** (% de sous-paiement accepté) configurables par store *et* par invoice.
3. **Lazy payment methods** : l'adresse n'est dérivée que lorsque le client choisit le moyen de paiement → pas de trous dans le *gap limit* du wallet.
4. **Watch-only xpub** : aucune clé privée sur le serveur pour encaisser. Vérification visuelle des premières adresses dérivées à l'import de l'xpub.
5. **Pull payments + payouts + payout processors** : remboursement par *lien de réclamation* (le client saisit lui-même son adresse), approbation, puis paiement manuel ou automatique (on-chain / LN). Excellent pour les refunds crypto.
6. **Subscriptions (plugin 2025-2026)** : *offerings*, *plans* (mensuel/trimestriel/annuel/à vie), **crédit prépayé** (le client alimente un solde, les renouvellements le débitent), période d'essai, **période de grâce**, rappels de paiement (`ReminderDate`), activation optimiste, **portail client** (`PortalSession`), migration de plan *soft/hard* avec prorata remboursé en crédit, *features*/entitlements.
7. **Rates** : ~25 fournisseurs (Kraken, Bitpay, Yadio…), **règles de taux scriptables** par store (`RateRules.cs`), suivi de taux additionnels.
8. Webhooks avec historique de livraisons + **redelivery** manuelle, filtre par type d'événement, SSRF protection (`SSRFProtectionExtensions.cs`).
9. Checkout v2 : sélection de langue, onglets de moyens de paiement, QR BIP21 unifié (on-chain + LN), reçu (`ReceiptOptions`), redirection auto.
10. Payment Requests (factures longues durée, payables en plusieurs fois), Point of Sale, Crowdfund, Pay Button, Forms builder, Reports CSV, labels de wallet, multisig, hardware wallets (Vault/HWI), PayJoin, NFC/Boltcards, i18n.
11. Compatibilité **API BitPay** → tous les plugins e-commerce historiques fonctionnent.

### Faiblesses
1. **Bitcoin/Lightning-first** : pas d'EVM natif, pas de Tron, pas de Solana, pas de stablecoins USDT/USDC (hors Liquid). C'est rédhibitoire pour 80 % du volume crypto commerce (USDT-TRC20 / USDC).
2. **Lourd à héberger** : bitcoind + NBXplorer + Postgres + LN ≈ 600 Go+ de disque en full node, 4 Go RAM mini.
3. **Retries webhooks en mémoire** (`WebhookSender.cs` : `Task.Delay` sur 10 s / 1 min / 10 min ×6) → perdus au redémarrage. Signature `BTCPay-Sig: sha256=…` **sans timestamp** → rejouable.
4. UI Razor datée, peu « Stripe-like » ; personnalisation du checkout limitée (CSS custom, logo, couleur).
5. Pas de vrai *mode test* isolé (seulement regtest + « cheat mode »).
6. Pas de produits/prix catalogue façon Stripe (seulement apps PoS).

---

## 2. Bitcart — le plus multi-crypto des OSS

### Architecture
- API **FastAPI** + worker + **un démon par coin** (fork d'Electrum pour BTC/LTC/BCH/GRS/XRG, démons maison pour ETH/BNB/MATIC/TRX + tokens ERC-20/BEP-20/TRC-20, XMR via monero-wallet-rpc). Les démons parlent JSON-RPC à l'API (`daemons/genericprocessor.py`).
- Redis pour pub/sub + WebSocket temps réel vers le checkout.
- Fronts : nouveau monorepo React (`bitcart-frontend/apps/checkout`) avec **système de templates de checkout** (`templates/spotlight`, `templates/accordion`) et **slots d'extension** (`runtime/slot.tsx`) pour plugins ; admin Nuxt legacy ; store e-commerce intégré.

### Points forts
1. **Couverture** : BTC, LTC, BCH (+ CashTokens), GRS, XRG, ETH, BNB, MATIC, TRX, XMR + n'importe quel token par contrat (`daemons/tokens/*.json`).
2. **Templates de checkout** réellement modulaires (slots, thèmes, preview `/preview/$templateId`), écrans `method-select → details → confirming → status`, bannière de connexion WS, notice de paiement partiel, frais recommandés, bouton wallet.
3. **Discounts / promo codes** liés aux produits, produits avec lien de téléchargement (digital goods), catégories, stock.
4. **Notifications multi-canal** via Apprise (Telegram, Discord, Slack, email… 80+ services).
5. **BitCCL** : petit langage de script pour automatiser le flux post-paiement. Plugins backend/admin/store.
6. Store settings riches : `expiration`, `transaction_speed`, `underpaid_percentage`, `include_network_fee`, `rate_rules`, `email_required`, `ask_address`, `randomize_wallet_selection`, mode sombre.
7. 2FA TOTP + **FIDO2/passkeys**, codes de récupération, tokens API à scopes.
8. Payouts + refunds (le client reçoit un lien pour donner son adresse).

### Faiblesses
1. **EVM/Tron = une seule adresse + montant unique** (`AMOUNTGEN_DIVISIBILITY`, `request_addresses`) : l'invoice est identifiée par des décimales aléatoires. Fragile : un client qui paie depuis un exchange (frais déduits, arrondi) n'est **pas reconnu** ; collisions possibles à fort volume ; impossible de payer en plusieurs fois.
2. **IPN non signé, sans retry** (`api/services/ipn_sender.py` : un seul POST, payload `{id, status}`, « TODO: IPN v2 »). Inacceptable pour du e-commerce sérieux.
3. État des invoices côté démon en mémoire + fichiers (`receive_requests`, `save_db`) → complexe à scaler/hautement disponible.
4. Pas de Solana, TON, XRP, Stellar, ni L2 EVM (Base, Arbitrum, Optimism).
5. Pas de subscriptions natives.
6. Démons Electrum = un conteneur par coin, maintenance de forks Electrum.

---

## 3. SHKeeper — orienté stablecoins, opérations de trésorerie

### Architecture
- Core Flask + Celery ; **un micro-service par chaîne** (`btc-shkeeper`, `evm-shkeeper` multi-EVM, `tron-shkeeper`, `solana-shkeeper`, `ton-shkeeper`, `xrp-shkeeper`, `aml-shkeeper`), déployés via **k3s + Helm** (`helm-charts`).
- Hot wallets gérés par SHKeeper : **une adresse « one-time » par invoice avec clé privée stockée** (chiffrée, `wallet_encryption.py` — la clé de déchiffrement est saisie au démarrage via l'UI/API).

### Points forts
1. Couverture stablecoins la plus large : USDT/USDC sur ERC-20, TRC-20, BEP-20, Polygon, Avalanche, Arbitrum, Optimism, TON ; PYUSD (ERC-20, Solana) ; DAI ; + BTC (on-chain + LN), LTC, DOGE, XMR, XRP, TRX, BNB, SOL, AVAX, FIRO, TON.
2. **Tolérance par wallet** `llimit=95 / ulimit=105` (%), **recalcul du taux** après N heures (`recalc`), statut `PARTIAL / OVERPAID`, **crédit du sur-paiement au solde** du client.
3. **Frais marchand sur le taux** : `FeeCalculationPolicy` (aucun / % / fixe / % avec minimum) → le marchand peut répercuter ses coûts.
4. **Trésorerie** : auto-payout vers cold wallet (`PayoutPolicy` manuel / planifié / seuil), **réserve** (montant ou %), **multipayout** (batch), *fee deposit account* pour le gas des tokens, **sweep des chaînes étrangères** (`sweep_foreign_chains` : récupère un USDT envoyé sur BSC à une adresse ETH — même adresse EVM sur toutes les chaînes).
5. **Tron : staking/délégation d'énergie** (`api/staking.py`) pour diviser le coût des sweeps TRC-20.
6. **Webhooks HMAC-SHA256 horodatés** (`X-Shkeeper-Signature` + `X-Shkeeper-Timestamp`, fenêtre 300 s, JSON compact trié) + table `Notification` avec compteur de retries ; callbacks par transaction non confirmée **et** confirmée ; le marchand doit répondre **HTTP 202**.
7. Module **AML** (screening des adresses sources), 2FA TOTP + backup codes, métriques Prometheus.

### Faiblesses
1. **Custodial de fait** : les clés privées des adresses de dépôt vivent sur le serveur → surface d'attaque majeure (un dump DB + la clé = fonds volés).
2. Infra lourde (k3s/Helm, 1 service + 1 nœud/RPC par chaîne). UI Jinja minimaliste, pas de checkout personnalisable, pas de produits/catalogue, pas de subscriptions.
3. Mono-tenant historique (`TENANCY.md` : « store 1 » codé en dur à plusieurs endroits).
4. **GPL-3** : réutiliser le code imposerait de publier ZPay sous GPL → on ne reprend **que les concepts**, aucune ligne de code.

---

## 4. PayRam — meilleur modèle EVM, mais cœur fermé

### Ce que montrent les dépôts publics
- `payram-scripts` = installeur Bash (Docker, Postgres, Let's Encrypt, `--testnet`, `--update`, `--reset`) ; l'application elle-même est une **image Docker propriétaire** (pas de licence OSS publiée).
- `payram-mcp` = serveur MCP TypeScript (outils `create_payment`, `generate_invoice`, analytics, payouts…) + skills ; specs `payram-external.yaml` et `payram-webhook.yaml`.

### Points forts (concepts à reprendre)
1. **SmartSweep** : les adresses de dépôt EVM/Tron sont des **adresses contractuelles déterministes CREATE2** issues d'une *factory* ; un contrat *fund-sweeper* draine les fonds vers le **cold wallet (« fund collector »)** — **aucune clé privée de dépôt sur le serveur**, seul un *hot wallet* de gas est nécessaire. C'est le meilleur compromis non-custodial + multi-tokens + adresse unique par paiement.
2. Statuts orientés remplissage : `OPEN, CANCELLED, FILLED, PARTIALLY_FILLED, OVER_FILLED`, montants en chaînes décimales, `filled_amount_in_usd`.
3. Webhook signé `X-Payram-Signature: sha256=…` + avertissement explicite « *the same event can be delivered more than once* » (idempotence côté marchand).
4. DX agentique : MCP server, onboarding headless, mode testnet, faucet, top-up wallet, widget.

### Faiblesses
- Non auditable (cœur fermé), dépendance éditeur, programme de referral intégré. Signature sans timestamp. API legacy dupliquée (`/api/payment` déprécié).

---

## 5. Fyx Crypto Payment Form — ⚠️ à écarter (risque de malware)

- 4 dépôts quasi identiques publiés par des comptes jetables (`Xandqua`, `Xendriuo`, `Xandrua`…).
- Workflow GitHub `cron: "* * * * *"` qui **auto-commit un fichier `LOG` chaque minute** pour paraître actif ; dossiers `.vs/` et `obj/` commités ; README multilingue qui invite à « *exit the rar* » et à cloner un dépôt tiers sans rapport (`SoonAdd/Addsoon.git`) → schéma typique des dépôts-appâts de malware sur GitHub.
- Le code réel est un jouet WinForms : une **clé privée Bitcoin en clair**, adresses legacy P2PKH, aucune API, aucun serveur.
- **Verdict : aucun intérêt technique, ne jamais exécuter ni télécharger les binaires/archives associés.** Le dépôt cloné est conservé uniquement comme preuve d'audit.

---

## 6. Matrice comparative

| Capacité | BTCPay | Bitcart | SHKeeper | PayRam | **ZPay (cible)** |
|---|---|---|---|---|---|
| Non-custodial (pas de clé de dépôt sur le serveur) | ✅ xpub | ✅ xpub (UTXO) / 🟡 adresse unique (EVM) | ❌ hot wallets | ✅ CREATE2 | ✅ xpub + CREATE2 + memo/reference |
| BTC on-chain / Lightning | ✅ / ✅ | ✅ / ✅ | ✅ / ✅ | ✅ / ❌ | ✅ / ✅ |
| LTC, DOGE, BCH, DASH… | 🟡 plugins | ✅ partiel | ✅ partiel | ❌ | ✅ via Blockbook/Esplora |
| EVM L1 + L2 (ETH, BSC, Polygon, Arbitrum, Optimism, Base, Avalanche…) | ❌ | 🟡 ETH/BNB/MATIC | ✅ | ✅ | ✅ 12+ chaînes |
| USDT/USDC multi-réseaux | ❌ | 🟡 | ✅ | ✅ | ✅ + tokens custom |
| Tron TRX/TRC-20 | ❌ | ✅ (montant unique) | ✅ | ✅ | ✅ adresse unique |
| Solana / SPL | ❌ | ❌ | ✅ | ❌ | ✅ (Solana Pay *reference*) |
| TON / Jettons | ❌ | ❌ | ✅ | ❌ | ✅ (memo) |
| XRP / Stellar | ❌ | ❌ | ✅ / ❌ | ❌ | ✅ / ✅ (destination tag / memo) |
| Monero | 🟡 plugin | ✅ | ✅ | ❌ | ✅ (sous-adresses view-only) |
| Paiements partiels / tolérance / tardifs | ✅ | ✅ | ✅ | ✅ | ✅ (les 3 combinés) |
| Webhooks signés + horodatés + retries persistants | 🟡 | ❌ | ✅ | 🟡 | ✅ (format Stripe `t=,v1=`) |
| Catalogue produits/prix façon Stripe | ❌ | 🟡 | ❌ | ❌ | ✅ |
| Checkout sessions / payment links | 🟡 | 🟡 | ❌ | ✅ | ✅ |
| Abonnements | ✅ (crédit, grâce, portail) | ❌ | ❌ | 🟡 | ✅ (+ prélèvement auto sur solde) |
| Coupons / codes promo | ❌ | ✅ | ❌ | ❌ | ✅ |
| Remboursements par lien de réclamation | ✅ | ✅ | ❌ | ❌ | ✅ |
| Payouts / trésorerie (sweep, auto-payout) | ✅ | ✅ | ✅✅ | ✅ | ✅ |
| Mode test isolé (clés `sk_test`, simulateur) | ❌ | ❌ | 🟡 démo testnet | 🟡 testnet | ✅ |
| Checkout thématisable (Stripe / Shopify / minimal) | 🟡 | ✅ | ❌ | 🟡 widget | ✅ éditeur visuel + preview live |
| Multi-store, équipes & rôles | ✅ | 🟡 | ❌ | 🟡 | ✅ |
| 2FA | ✅ | ✅ | ✅ | ? | ✅ TOTP |
| Hébergement léger (1 VPS 2 Go) | ❌ | 🟡 | ❌ (k3s) | ✅ | ✅ (Docker Compose : web + worker + Postgres + Caddy) |

---

## 7. Décisions pour ZPay (synthèse)

1. **Stack TypeScript de bout en bout** (Node 22, pnpm monorepo) : mêmes types/zod du back au front, même stack que Paymask (Next.js, Tailwind, shadcn/ui, Framer Motion). Évite le patchwork C#/Python/k3s.
2. **Un seul worker** (et non un conteneur par chaîne) avec des **adaptateurs de chaînes** branchés sur des RPC/indexeurs standard *auto-hébergeables* (bitcoind/Esplora/Blockbook, JSON-RPC EVM, java-tron HTTP, Solana RPC, toncenter, rippled, Horizon, monero-wallet-rpc, LND/CLN/LNbits). Le marchand choisit public ou son propre nœud.
3. **Quatre stratégies d'adresse, toutes non-custodiales** :
   - `xpub` → adresse unique dérivée (UTXO, EVM, Tron) — modèle BTCPay, dérivation *lazy* + recyclage des adresses jamais utilisées.
   - `smartsweep` → adresse CREATE2 contrefactuelle + forwarder (EVM) — modèle PayRam, fonds poussés vers le cold wallet, seul le gas est chaud.
   - `memo` / `reference` → une adresse marchand + identifiant de paiement (Solana Pay reference, TON comment, XRP destination tag, Stellar memo).
   - `node` → le nœud génère la requête (Lightning BOLT11, Monero sous-adresse).
   - (jamais de « montant unique » à la Bitcart).
4. **Machine à états BTCPay** + **tolérances SHKeeper** + **statuts de remplissage PayRam** ; fenêtre de monitoring, paiements partiels complétables, crédit du sur-paiement.
5. **Webhooks Stripe-compatibles** (`ZPay-Signature: t=…,v1=…`), outbox Postgres persistante, backoff exponentiel sur ~3 jours, redelivery, endpoint de test, protection SSRF, désactivation auto.
6. **Objets Stripe** : products, prices, customers, checkout sessions, payment links, invoices, subscriptions, coupons/promotion codes, refunds, payouts, events, webhook endpoints, API keys (`sk_live`/`sk_test`/`pk_`, scopes, idempotency keys).
7. **Abonnements** inspirés du plugin BTCPay : essai, grâce, rappels, portail client, **solde prépayé débité automatiquement** (vrai renouvellement sans action du client).
8. **Mode test** de première classe (testnets + simulateur de paiement + données séparées).
9. **Checkout thématisable** basé sur les clones Stripe / Shopify de Paymask, éditeur visuel avec preview live (`postMessage`), plusieurs thèmes par store, override par lien/session.
10. Trésorerie : soldes par actif, payouts manuels (marquage txid) ou automatiques (hot wallet chiffré AES-256-GCM, optionnel), frais marchand sur taux (SHKeeper), sweep SmartSweep.
