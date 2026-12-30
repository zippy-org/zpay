# Catalogue des fonctionnalités ZPay

Chaque fonctionnalité porte un identifiant stable. La **matrice de couverture** (`docs/COVERAGE.md`) relie chaque identifiant à son module back-end, son endpoint API, son écran front-end et son test. Origine : `B` = BTCPay, `C` = Bitcart, `S` = SHKeeper, `P` = PayRam, `St` = Stripe/Shopify, `Z` = ajout ZPay.

## A. Comptes, stores, équipes, sécurité
| ID | Fonctionnalité | Origine |
|---|---|---|
| A-01 | Inscription / connexion email + mot de passe (bcrypt), sessions httpOnly | B C S |
| A-02 | 2FA TOTP + codes de récupération | B C S |
| A-03 | Réinitialisation du mot de passe par email | B C |
| A-04 | Multi-stores par utilisateur + sélecteur de store (account switcher) | B St |
| A-05 | Équipe : invitations, rôles `owner/admin/developer/analyst/support` | B St |
| A-06 | Journal d'audit (qui a fait quoi) | Z |
| A-07 | Premier utilisateur = administrateur serveur ; inscriptions ouvertes/fermées | B |
| A-08 | Paramètres store : nom, devise par défaut, fuseau, email de support, URL, descripteur | B C |

## C. Chaînes, actifs et wallets
| ID | Fonctionnalité | Origine |
|---|---|---|
| C-01 | Registre d'actifs : 21 blockchains (9 familles), 53 actifs dont 32 stablecoins, mainnet + testnet | C S |
| C-02 | Tokens personnalisés (ERC-20/BEP-20/TRC-20/SPL/Jetton) par contrat | C |
| C-03 | Wallet `xpub` watch-only (BTC/LTC/DOGE/BCH/DASH…, EVM, Tron) avec dérivation BIP32/44/49/84/86 | B C |
| C-04 | Vérification visuelle des 5 premières adresses dérivées à l'import | B |
| C-05 | Dérivation *lazy* + recyclage des adresses jamais utilisées (gap limit) | B Z |
| C-06 | Wallet `smartsweep` EVM : adresses CREATE2 contrefactuelles + forwarder vers cold wallet | P |
| C-07 | Wallet `memo/reference` : Solana Pay reference, TON comment, XRP destination tag, Stellar memo | Z |
| C-08 | Lightning : LND REST, Core Lightning (CLNRest), LNbits | B C S |
| C-09 | Monero : sous-adresse par invoice via monero-wallet-rpc (view-only) | C S |
| C-10 | Confirmations requises par chaîne/actif (SpeedPolicy) | B C S |
| C-11 | Endpoints RPC/indexeur configurables (public par défaut, nœud perso), état de santé par chaîne | B S |
| C-12 | Détection des dépôts sur mauvais réseau EVM (même adresse) | S |
| C-13 | Support des réorganisations (paiement invalidé si la tx disparaît) | B |

## X. Taux de change
| ID | Fonctionnalité | Origine |
|---|---|---|
| X-01 | Agrégation multi-sources (CoinGecko, Kraken, Binance, Coinbase) + médiane | B S |
| X-02 | FX fiat (BCE via Frankfurter) pour 30+ devises | Z |
| X-03 | Marge marchande sur le taux (%) | S B |
| X-04 | Taux manuel par actif | S |
| X-05 | Verrouillage du taux par devis + expiration + re-cotation | B C S |

## I. Invoices & paiements
| ID | Fonctionnalité | Origine |
|---|---|---|
| I-01 | Invoice en fiat (USD, EUR…) ou en crypto fixe | B C S |
| I-02 | Machine à états `open → processing → paid / expired / canceled / invalid` | B |
| I-03 | Exceptions `underpaid / overpaid / paid_late / marked` | B |
| I-04 | Tolérance de sous-paiement (%) | B C S |
| I-05 | Paiements partiels complétables (montant restant affiché) | B C S |
| I-06 | Fenêtre de monitoring après expiration (paiement tardif) | B |
| I-07 | Sur-paiement crédité au solde client ou remboursable | S |
| I-08 | Plusieurs transactions par invoice, suivi des confirmations | B C |
| I-09 | Marquage manuel payé / invalide (avec motif) | B |
| I-10 | Métadonnées, `order_id`, recherche, filtres, export CSV | B C St |
| I-11 | Restriction des actifs acceptés par invoice / session | B |
| I-12 | Frais réseau recommandés affichés (UTXO) | C |

## K. Checkout hébergé & thèmes
| ID | Fonctionnalité | Origine |
|---|---|---|
| K-01 | Page de paiement hébergée `/pay/:id` (sélection actif → réseau → QR/adresse) | B C |
| K-02 | URIs de paiement (BIP21, EIP-681, Solana Pay, TON, XRP, Stellar, Lightning, Monero) + QR | B C |
| K-03 | Payer avec le wallet du navigateur (EIP-1193 : MetaMask, Rabby, Coinbase…) | Z |
| K-04 | Compte à rebours, statut temps réel, confirmations, liens explorer | B C |
| K-05 | Écrans succès / expiré / sous-payé / invalide, redirection `success_url` | B C St |
| K-06 | Thèmes : templates **Stripe**, **Shopify**, **Minimal** (clones Paymask) | St Z |
| K-07 | Éditeur visuel de thèmes avec preview live (couleurs, logo, police, rayon, clair/sombre, champs) | C Z |
| K-08 | Plusieurs thèmes par store, thème par défaut, override par lien/session | Z |
| K-09 | Collecte email / nom / adresse / téléphone / champs custom, CGV obligatoires | B C St |
| K-10 | i18n checkout (en, fr, es, de, pt, it) | B C |
| K-11 | Widget embarquable (`zpay.js` : modal iframe + bouton) | B P |
| K-12 | Reçu de paiement (page + email) | B |
| K-13 | Mode test : bannière + bouton « simuler un paiement » | Z St |

## P. Catalogue, checkout sessions & liens
| ID | Fonctionnalité | Origine |
|---|---|---|
| P-01 | Produits (nom, description, images, métadonnées, archivage) | C St |
| P-02 | Prix one-time / récurrents (intervalle + nombre), plusieurs prix par produit | St |
| P-03 | Checkout Sessions API (line items, mode payment/subscription, URLs succès/annulation) | St |
| P-04 | Payment Links réutilisables (quantité ajustable, montant libre, limite d'utilisations, actif/inactif) | St P |
| P-05 | Coupons (% ou montant, durée once/repeating/forever) + codes promo (limites, expiration) | C St |
| P-06 | Montant libre / don (pay what you want avec minimum) | B |

## U. Clients & soldes
| ID | Fonctionnalité | Origine |
|---|---|---|
| U-01 | Clients (email, nom, métadonnées), historique paiements/abonnements | St |
| U-02 | Solde client par devise (crédit) : crédit manuel, sur-paiement, top-up | B S |
| U-03 | Portail client (abonnements, factures, recharge du solde, annulation) | B St |

## S. Abonnements
| ID | Fonctionnalité | Origine |
|---|---|---|
| S-01 | Abonnement depuis un prix récurrent (checkout ou API) | B St |
| S-02 | Essai gratuit (jours) | B St |
| S-03 | Génération auto de l'invoice de renouvellement N jours avant échéance + email | B |
| S-04 | **Prélèvement automatique sur le solde prépayé** au renouvellement | B Z |
| S-05 | Période de grâce, statut `past_due`, puis `canceled`/`unpaid` | B St |
| S-06 | Rappels de paiement (dunning) | B |
| S-07 | Annulation immédiate ou fin de période, reprise, pause | St |
| S-08 | Changement de plan (prorata crédité) | B St |

## R. Remboursements, payouts & trésorerie
| ID | Fonctionnalité | Origine |
|---|---|---|
| R-01 | Remboursement total/partiel → **lien de réclamation** (le client saisit son adresse) | B C |
| R-02 | Payouts : création, approbation, envoi, marquage txid, annulation | B S |
| R-03 | Soldes reçus par actif/réseau (tableau trésorerie) | S |
| R-04 | Sweep SmartSweep (flush des forwarders vers le cold wallet) | P |
| R-05 | Hot wallet de gas optionnel chiffré (AES-256-GCM, clé maître env) | S P |
| R-06 | Sweep automatique à seuil (USD) vers le cold wallet (SmartSweep + clé de gas) | S |

## D. Développeurs
| ID | Fonctionnalité | Origine |
|---|---|---|
| D-01 | Clés API secrètes `sk_live_/sk_test_` + publiables `pk_` + clés restreintes à scopes | St C |
| D-02 | API REST v1 Stripe-like (pagination curseur, erreurs typées, métadonnées) | St |
| D-03 | Idempotency-Key | St |
| D-04 | Événements `evt_` (journal consultable) | St |
| D-05 | Endpoints webhooks : filtres d'événements, secret, rotation, activation | B St |
| D-06 | Signature `ZPay-Signature: t=,v1=` HMAC-SHA256 (anti-rejeu) | S St |
| D-07 | Outbox persistante + backoff exponentiel (~3 jours) + redelivery + désactivation auto | Z |
| D-08 | Envoi d'événement de test | St |
| D-09 | Protection SSRF des webhooks | B |
| D-10 | Logs des requêtes API | St |
| D-11 | Référence OpenAPI 3.1 + docs interactives `/docs` | B St |
| D-12 | Mode test / live séparé (données, clés, chaînes) | St |
| D-13 | Rate limiting par clé | Z |

## N. Notifications
| ID | Fonctionnalité | Origine |
|---|---|---|
| N-01 | Emails transactionnels (reçu, invoice, renouvellement, remboursement) via SMTP | B C |
| N-02 | Notifications marchand : email, Telegram, Discord, Slack | C S |
| N-03 | Centre de notifications in-app | B |

## O. Exploitation (self-hosting)
| ID | Fonctionnalité | Origine |
|---|---|---|
| O-01 | Docker Compose (web + worker + Postgres + Caddy HTTPS auto) | P C |
| O-02 | Script d'installation VPS + mise à jour + sauvegarde | P |
| O-03 | Healthchecks + état des chaînes / worker | B S |
| O-04 | Console admin serveur (utilisateurs, inscriptions, SMTP, RPC) | B |
| O-05 | Analytics dashboard (volume, conversion, actifs, séries temporelles) | St |
