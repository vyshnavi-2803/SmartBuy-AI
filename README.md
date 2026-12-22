# SmartBuy AI — Intelligent Purchase Advisor

![TypeScript](https://img.shields.io/badge/TypeScript-5%2B-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0F172A)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Firebase](https://img.shields.io/badge/Firebase-Auth%20%26%20Firestore-FFCA28?logo=firebase&logoColor=0F172A)
![CI](https://img.shields.io/badge/CI-GitHub%20Actions-2088FF?logo=githubactions&logoColor=white)

SmartBuy AI is a full-stack **React + Vite + Express + TypeScript + Firebase** web application that helps buyers in India (**INR ₹**) choose laptops and smartphones using grounded hardware specs, mathematically transparent 5-factor recommendations, side-by-side comparison, aspect-level review sentiment, and automated review-anomaly indicators.

---

## Key Features

- **Conversational Advisor (Gemini + Local NLP Fallback):** Multi-turn chat with budget, category, brand, and use-case memory. Handles mixed-category queries by ranking laptops and smartphones independently, detects reversed or unrealistic budgets, supports follow-up refinements (`compare top 2`, `stretch by ₹10k`, `remove brand filter`, `only OLED`), and automatically falls back to a built-in **TF-IDF + rule-based NLP** engine when Gemini is unavailable or unconfigured.
- **Exact 5-Factor Scoring Math:** Every `Match Score` strictly equals the rounded weighted sum of the 5 visible factors with zero hidden bonuses:
  - **Use-case stated:** `Use-Case 35%` · `Spec Fit 25%` · `Budget Value 20%` · `Review Trust 12%` · `Brand Match 8%`
  - **Balanced default:** `Spec Fit 30%` · `Budget Value 28%` · `Review Trust 18%` · `Use-Case 14%` · `Brand Match 10%`
- **Honest Price Provenance:** Ships with **36 curated India-market devices** (18 laptops, 18 smartphones) and **314 customer reviews** stored in editable JSON files (`data/products.json`, `data/reviews.json`). Prices are explicitly labeled **Curated** or **Last Updated** (never fabricated as live prices), with an optional pluggable adapter for connecting a real external retail price API.
- **Review Analysis & Reliability Signals:** Separates **Buyer Sentiment (text tone)** from **Authenticity Pattern Indicators** (duplicate overlap, review burst clusters, star-vs-text mismatches, generic promo phrases) without declaring reviews fake. Displays aspect-level mention counts (`n = X`) and small-sample confidence notes.
- **Side-by-Side Comparison:** Compares 2–4 devices with cell-level winners, plain-English trade-off takeaways, and automatic cross-category guards when mixing laptops and smartphones.
- **Catalog Manager & JSON Import/Export:** Add, edit, or delete products, submit new reviews with instant re-analysis, export full JSON snapshots, and import validated catalog JSON files.
- **Firebase Auth & Cloud Sync:** Google Sign-In with owner-only Firestore security rules for wishlists and chat history, plus server-verified Firebase ID token checks guarding all catalog write routes.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons, Recharts
- **Backend:** Express 4, TypeScript (`tsx`), Zod validation
- **NLP / AI:** Server-side `@google/genai` integration with local TF-IDF, cosine similarity, negation-aware sentiment, and extractive summarization fallback
- **Persistence & Auth:** Editable JSON catalog (`data/`), Firebase Authentication (Google Sign-In), Cloud Firestore (user wishlists & chat history)
- **Testing & CI:** Built-in `node:test` unit suite (`server/tests/engines.test.ts`) + GitHub Actions workflow (`.github/workflows/ci.yml`)

---

## Project Structure

```text
├── .github/workflows/ci.yml   # GitHub Actions CI (typecheck, unit tests, build)
├── data/
│   ├── products.json          # Curated catalog (18 laptops + 18 smartphones)
│   └── reviews.json           # Review records (314 reviews across 36 devices)
├── server/
│   ├── data/                  # Catalog repository & JSON persistence helpers
│   ├── engines/
│   │   ├── scoring.ts         # Exact 5-factor scoring & category splitting
│   │   ├── localNlp.ts        # TF-IDF search, intent & budget parser fallback
│   │   └── suspiciousReviews.ts # Sentiment, summarization & anomaly indicators
│   ├── middleware/
│   │   └── auth.ts            # Firebase ID token & admin role verification
│   ├── routes/
│   │   └── api.ts             # Express REST API routes
│   ├── services/
│   │   ├── gemini.ts          # Server-side Gemini client with fallback guards
│   │   └── priceFeed.ts       # Optional external retail price API adapter
│   └── tests/
│       └── engines.test.ts    # Automated engine & math consistency tests
├── src/
│   ├── components/            # Product cards, modals, charts, Catalog Manager
│   ├── lib/                   # API client, Firebase setup, formatting helpers
│   └── pages/                 # Home, Catalog, Advisor, Compare, Reviews, Wishlist, History
├── firestore.rules            # Owner-only Firestore security rules
├── server.ts                  # Express + Vite entry point (port 3000)
└── .env.example               # Documented environment variable template
```

---

## Getting Started

### Prerequisites

- **Node.js 24+** (recommended; matches CI and Firebase 13 engine requirements)
- **npm**

### Local Setup

```bash
# 1. Install dependencies
npm install

# 2. (Optional) Copy environment template and fill in values you use
cp .env.example .env

# 3. Run typecheck and automated unit tests
npm run lint
npm test

# 4. Start the development server (http://localhost:3000)
npm run dev
```

### Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Express + Vite dev server on `http://localhost:3000` |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run automated engine unit tests (`node:test` via `tsx`) |
| `npm run build` | Build production frontend bundle into `dist/` |
| `npm start` | Start the server via `tsx` |
| `npm run clean` | Remove `dist/` build artifacts |

---

## Environment Variables

Configure these in your server environment or deployment secrets (never commit real keys):

| Variable | Required | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | Optional | Enables live server-side Gemini advisor responses and semantic search. When unset or billing-restricted, the app automatically runs on the Local NLP + TF-IDF engine. |
| `APP_URL` | Optional | Public URL where the app is hosted. |
| `ADMIN_EMAILS` | Optional | Comma-separated verified Google emails allowed to modify or import shared catalog data. Defaults to the project owner email when unset. |
| `PRICE_API_BASE_URL` | Optional | HTTPS endpoint returning `{ items: [{ id, priceInr, source }] }` to sync real external retail prices. |
| `PRICE_API_KEY` | Optional | Bearer API key sent server-side to `PRICE_API_BASE_URL`. |

---

## API Endpoints

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `GET` | `/api/health/ai` | Public | Active NLP engine, catalog counts, and price-feed status |
| `GET` | `/api/auth/me` | Optional | Returns verified sign-in state and admin flag |
| `GET` | `/api/prices/status` | Public | Current price provenance mode (`curated` vs `live`) |
| `POST` | `/api/prices/refresh` | Admin | Sync prices from configured external price API |
| `GET` | `/api/products` | Public | Search, filter, and sort catalog products |
| `GET` | `/api/products/:id` | Public | Product details, review analysis, and alternatives |
| `POST` | `/api/products/compare` | Public | Side-by-side comparison (2–4 devices) |
| `POST` | `/api/recommend` | Public | Exact 5-factor ranked recommendations |
| `POST` | `/api/chat` | Public | Multi-turn advisor conversation |
| `GET` | `/api/reviews/:productId/analysis` | Public | Aspect sentiment, summary, and anomaly indicators |
| `POST` | `/api/reviews/:productId/analyze` | Public | Re-run review analysis for a product |
| `GET` | `/api/catalog/export` | Public | Download full catalog + reviews JSON snapshot |
| `POST` | `/api/products` | Admin | Add a product to the catalog |
| `PUT` | `/api/products/:id` | Admin | Update an existing product |
| `DELETE` | `/api/products/:id` | Admin | Delete a product |
| `POST` | `/api/products/:id/reviews` | Admin | Add a review and recompute product integrity scores |
| `POST` | `/api/catalog/import` | Admin | Replace catalog from a validated JSON snapshot |

---

## Security Highlights

- All catalog write endpoints, review submissions, JSON imports, and price-sync requests verify Firebase ID tokens and admin emails on the server (`401`/`403` when unauthorized).
- Optional external price-feed URLs are validated to block loopback, private-network, and cloud-metadata addresses before outbound requests are sent.
- Secret keys (`GEMINI_API_KEY`, `PRICE_API_KEY`) stay strictly server-side and are never shipped to the client bundle.
- Firestore rules (`firestore.rules`) restrict wishlists and conversation history strictly to their signed-in owner.

---

## Automated CI

`.github/workflows/ci.yml` runs on every push and pull request to `main`, verifying:
1. Dependency installation (`npm install`)
2. TypeScript type checking (`npm run lint`)
3. Engine unit tests (`npm test`)
4. Production Vite build (`npm run build`)

---

## Current Limitations

- **Live retail pricing:** Inactive by default until `PRICE_API_BASE_URL` and `PRICE_API_KEY` are configured; prices remain honestly labeled as curated snapshots.
- **Live Gemini responses:** Require a billing-enabled `GEMINI_API_KEY` in your server environment; otherwise SmartBuy AI serves full recommendations via the Local NLP + TF-IDF fallback.
- **Catalog persistence:** Shared catalog edits persist to local JSON files (`data/products.json`, `data/reviews.json`). For multi-instance cloud hosting, back catalog writes with a shared database or object store.
