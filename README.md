# ContextBridge — Cross-AI Conversation Continuity Platform

ContextBridge lets you capture ongoing AI conversations from **ChatGPT**, **Google Gemini**, and **Claude**, package them into structured **Context Capsules**, and transfer them to another AI platform without losing your original transcript, code snippets, requirements, or stopping point.

## Architecture

- `packages/shared` (`@contextbridge/shared`): Core TypeScript domain contracts, JSON import/export validation, 12-section rule-based Context Capsule Engine (`generateStructuredSummary`), continuation prompt builder (`buildContinuationPrompt`), and Markdown exporter (`exportCapsuleToMarkdown`).
- `apps/dashboard` (`@contextbridge/dashboard`): React + TypeScript + Vite + Tailwind CSS + shadcn/ui + Zustand web dashboard with local-first IndexedDB storage, search/platform filters, summary/continuation editor, preserved transcript viewer, JSON/Markdown export, and optional FastAPI + Supabase cloud sync.
- `apps/extension` (`@contextbridge/extension`): Chrome Extension Manifest V3 with isolated platform adapters (`ChatGPTAdapter`, `GeminiAdapter`, `ClaudeAdapter`), manual **Save Context**, best-effort usage-limit detection, local IndexedDB + `chrome.storage.local` persistence, and user-controlled prompt insertion (**never auto-submits**).
- `backend/`: Python + FastAPI + Pydantic + Supabase REST API and PostgreSQL Row Level Security schema (`backend/supabase/schema.sql`).

## Getting Started

### 1. Install Dependencies & Build
```bash
npm install
npm run build
```

### 2. Run the Web Dashboard
```bash
npm run dev:dashboard
```
Open `http://localhost:5173` in your browser.

### 3. Load the Chrome Extension
1. Run `npm run build:extension` (included in `npm run build`).
2. Open `chrome://extensions` in Chrome.
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `apps/extension/dist`.

### 4. Optional: Run the FastAPI + Supabase Backend
1. Apply `backend/supabase/schema.sql` in your Supabase SQL editor.
2. Copy `backend/.env.example` to `backend/.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`.
3. Install Python dependencies and start Uvicorn:
   ```bash
   python -m venv backend/.venv
   backend/.venv/Scripts/python.exe -m pip install -r backend/requirements.txt
   cd backend
   .venv/Scripts/python.exe -m uvicorn app.main:app --reload --port 8000
   ```

## Verification

Run all TypeScript builds, typechecks, and unit/integration tests:
```bash
npm run build
npm run typecheck
npm run test
```

Run backend FastAPI tests:
```bash
$env:PYTHONPATH="backend"
backend/.venv/Scripts/python.exe -m pytest backend/tests -v
```
