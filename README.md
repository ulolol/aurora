# Aurora 2.0 🌌

![Logo](aurora-logo_github.gif)

Aurora is a modern AI research and conversational workspace powered by **Google Gemini 4 Hydrogen (`gemini-4-hydrogen`)**, combining a luminous midnight-cobalt glassmorphic interface with **Deep Research** capabilities and multi-format report synthesis.

## What's New in Aurora 2.0

- **Gemini 4 Hydrogen (`gemini-4-hydrogen`)**:
  - Server-Sent Events (SSE) streaming responses with adjustable `thinkingLevel` (`minimal`, `low`, `medium`, `high`, `xhigh`).
  - Collapsible **Aurora Reasoning** live thought viewer (`includeThoughts: true`).
  - Native **Google Search Grounding** with clickable inline source citations.
  - Multimodal attachments (images, PDFs, audio, code, documents) and Web Speech API voice input.
- **Orbix-Inspired Midnight Sky UI**:
  - Luminous cerulean-to-midnight sky gradient canvas with custom **Aurora Orb** avatar, frosted glass bento cards, warm coral-rose-violet Deep Research pill, and a floating bottom composer dock.
  - Persistent slide-over conversation history sidebar with search and Deep Research badges.
- **Optional Tavily Academic Search**:
  - **Gemini API Key** is required; **Tavily API Key** is optional.
  - Without Tavily, Aurora uses Gemini's native Google Search grounding across both Chat and Academic modes.
  - With a Tavily key configured, **Academic Mode** unlocks filtered advanced search across 16+ scholarly repositories (`arxiv.org`, `scholar.google.com`, `semanticscholar.org`, `pubmed.ncbi.nlm.nih.gov`, `ieee.org`, `acm.org`, `nature.com`, `springer.com`, and more).
  - Supports both direct key entry in Settings and uploading Aurora's legacy `{ "gemini": "...", "tavily": "..." }` JSON file.
- **Deep Research + Artifact Studio (User-Chosen Output Format)**:
  - Dual-engine execution: **Gemini Deep Research Interactions API** (`deep-research-preview-04-2026` / `deep-research-max-preview-04-2026`) with automatic fallback to a multi-step **Gemini 4 Hydrogen** planning, parallel search, and synthesis pipeline (plus Scholar Focus mode).
  - Extracts real quantitative metrics, KPIs, comparison tables, timelines, and grounded citations—then lets you choose (and switch anytime without re-running) between:
    1. **Interactive HTML Slide Deck**: Self-contained, zero-dependency 16:9 animated presentation with choreographed reveals, chart re-entry animations, keyboard/swipe navigation, grid overview (`G`), fullscreen (`F`), and print support.
    2. **Interactive HTML Report**: Scrollable intelligence dashboard with sticky scroll-spy table of contents, hover-interactive SVG charts, searchable/sortable data tables, and theme switcher.
    3. **PDF Report**: Editorial print-ready layout with vector SVG charts, 1-click `.pdf` download (`html2pdf.js`), and crisp browser Print-to-PDF.

## Quick Start

### Prerequisites

- Node.js 20+ and npm

### Install & Run

```bash
npm install
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`), click the **Settings** icon (top right), and enter your **Gemini API Key** from [Google AI Studio](https://aistudio.google.com/apikey) (or import your existing Aurora JSON keys file).

### Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Vite development server (set `AURORA_PIN=...` to test the PIN gate locally) |
| `npm run build` | Type-check (`tsc --noEmit` & `tsc -p tsconfig.api.json --noEmit`) and build to `dist/` |
| `npm run preview` | Preview the built `dist/` bundle locally |
| `npm run typecheck` | Run strict TypeScript checking across frontend and `/api` functions |
| `npm test` | Run Vitest unit tests (including PIN gate & proxy auth tests) |

## Deploying to Vercel (with PIN Gate)

Aurora includes a server-side **PIN Gate** (`/api/auth` and `/api/proxy`) so you can deploy publicly to Vercel while keeping random visitors locked out:

1. Push or import this repository in **Vercel**.
2. In **Vercel Project Settings → Environment Variables**, configure:
   - **`AURORA_PIN`** *(Required)*: Your private access PIN (numeric or alphanumeric). If unset, the deployment **fails closed** and stays locked.
   - **`AURORA_SESSION_SECRET`** *(Optional)*: Custom secret for signing `HttpOnly` session cookies (derived securely from `AURORA_PIN` if omitted).
   - **`GEMINI_API_KEY`** *(Optional, Recommended)*: Store your Gemini API key server-side on Vercel so requests proxy through `/api/proxy` (only after PIN unlock) without exposing your key to the browser or needing to re-enter it on other devices.
   - **`TAVILY_API_KEY`** *(Optional)*: Store your Tavily key server-side behind the PIN gate for 16-domain Academic Search.
3. Deploy! Visitors will see the Aurora PIN Lock Screen (`PinGate`), with constant-time PIN verification, `HttpOnly` HMAC-signed session cookies, 5-attempt rate limiting (15-minute cooldown), and a **Lock** button in the top bar.

> **Important:** Never prefix `AURORA_PIN` or API keys with `VITE_`, as `VITE_*` variables are bundled into public client JavaScript.

## Project Architecture

```text
api/
├── _lib/auth.ts                # Constant-time PIN verification, HMAC cookies & rate limiting
├── auth.ts                     # GET/POST/DELETE /api/auth serverless handler
└── proxy.ts                    # PIN-gated streaming proxy for Gemini, Deep Research & Tavily
src/
├── components/
│   ├── ArtifactStudioModal.tsx # Live sandboxed preview + format/theme switcher + exports
│   ├── AuroraOrb.tsx           # Custom luminous Aurora Orb SVG/CSS emblem
│   ├── Composer.tsx            # Floating dock with mode pills, thinking selector, files, voice
│   ├── Header.tsx              # Top glass navigation, Lock button & Deep Research toggle
│   ├── MessageItem.tsx         # Bubbles, reasoning box, research progress & artifact cards
│   ├── PinGate.tsx             # Orbix-inspired PIN lock screen with keypad & rate-limit UI
│   ├── SettingsModal.tsx       # API keys, JSON import, model/agent/format preferences
│   ├── Sidebar.tsx             # Persistent conversation history drawer
│   └── WelcomeHero.tsx         # Hero greeting & 2x2 quick-action bento grid
├── lib/
│   ├── generators/
│   │   ├── shared.ts                   # Theme palettes, escaping, inline SVG chart builders
│   │   ├── slideDeckGenerator.ts       # Single-file 16:9 interactive HTML slide deck compiler
│   │   ├── interactiveReportGenerator.ts # Single-file interactive HTML dashboard compiler
│   │   └── pdfReportGenerator.ts       # Editorial PDF HTML builder & html2pdf.js exporter
│   ├── auth.ts                 # Frontend /api/auth client & AuthExpiredError
│   ├── deepResearch.ts         # Interactions API + Hydrogen pipeline + structured chart extractor
│   ├── gemini.ts               # Gemini 4 Hydrogen SSE streaming & tool loop
│   ├── storage.ts              # localStorage persistence & legacy JSON key parser
│   └── tavily.ts               # Optional Tavily Web & 16-domain Academic search
├── styles/
│   └── theme.css               # Orbix-inspired midnight cerulean design tokens & PIN gate styles
└── types/
    └── aurora.ts               # Shared TypeScript interfaces
```

## Security & Privacy

- Aurora runs 100% client-side in your browser (or via your PIN-protected `/api/proxy` when deployed on Vercel); API keys never leave your browser except directly to Google Gemini / Tavily API endpoints.
- Browser-entered API keys are **write-only**: once saved, they are never rendered or viewable again in Settings (they can only be replaced or removed).
- Keys are only persisted to `localStorage` if **"Remember API keys in this browser"** is checked.
- Markdown output is sanitized with `DOMPurify`, and all generated HTML artifacts escape dynamic content and script boundaries.

## License

This project is provided under the [MIT License](LICENSE).
