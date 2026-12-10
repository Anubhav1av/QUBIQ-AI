# Qubiq AI

**Qubiq AI** is a full-stack, AI-powered technical, coding, and behavioral mock interview platform built with **React + Vite**, **Python FastAPI**, **Monaco Editor**, **Judge0**, and **MongoDB**, featuring dual-provider AI routing (**Google Gemini** primary + **Groq** automatic fallback).

---

## Project Overview

**Qubiq AI** simulates realistic end-to-end technical, coding, behavioral, and resume-based interviews so students and job seekers can practice independently at any time. The platform integrates personalized non-repeating question generation prepared asynchronously during device checks, real-time editable speech-to-text transcription, a 5-panel LeetCode-style Monaco coding workspace backed by Judge0, weighted automated answer evaluation, provisional recovery, interactive performance analytics dashboards, and downloadable **Qubiq AI** PDF performance reports.

---

## Problem Statement

Candidates preparing for software engineering and data/ML interviews commonly face key obstacles:
- Limited access to structured, realistic practice with technical interviewers.
- Static, repetitive question banks that fail to adapt to weak topics or candidate resumes.
- Subjective or absent evaluation of verbal explanations and problem-solving tradeoffs.
- Lack of an integrated coding sandbox combining hidden test harnesses with complexity/approach review.
- Difficulty tracking longitudinal progress across multiple sessions and technical domains.

---

## Project Objectives

1. Simulate realistic technical, coding, behavioral, and resume-driven interviews in a responsive browser workspace.
2. Dynamically generate non-repetitive question batches (`3`, `5`, or `10` questions) using MongoDB question-history fingerprinting and semantic similarity deduplication.
3. Combine real-time browser speech-to-text transcription (with non-destructive manual editing) alongside a 5-language Monaco coding environment executed via Judge0.
4. Ensure high AI availability and bounded latency via automatic **Google Gemini → Groq** failover, cooldowns, circuit breaking, and provisional recovery.
5. Persist complete interview histories, evaluations, weak-topic trends, and exportable PDF performance reports in MongoDB.

---

## Key Features

- **Unified Three-Service Architecture**: React + Vite (`:5173`) → Python FastAPI (`:8000`) → MongoDB (`:27017`).
- **Dual-Provider AI Resilience (`LLMProviderManager`)**: Primary **Google Gemini** with automatic **Groq** fallback (`openai/gpt-oss-120b`, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`), `Retry-After` cooldowns, circuit breaker, bounded retries with exponential backoff + jitter, and global deadline budgets.
- **Configurable Interview Setup**:
  - **4 Technical Fields**: Web Development, Data Structures and Algorithms (DSA), Java Developer, Machine Learning Engineer.
  - **5 Categories**: Technical Interview, Coding Interview, HR and Behavioral Interview, Resume-Based Interview, Mixed Interview.
  - **3 Difficulty Levels**: Entry Level, Mid Level, High Level.
  - **3 Preset Lengths**: `3 Questions — Quick Practice`, `5 Questions — Standard Interview` (default), `10 Questions — Full Interview`.
  - **Optional Resume Personalization**: PDF/DOCX parsing with PII redaction prior to AI prompt injection protection.
- **Non-Blocking Preparation & Animated Loading States**: Immediate transition from configuration to hardware verification (`Device Check`) while background AI question generation runs asynchronously (`generate-start` / `generation-status`), paired with custom SVG animated question-card (`QuestionGeneratingScreen`) and report-building (`ReportGeneratingScreen`) loading screens.
- **5-Panel Resizable Coding Workspace**:
  - Clean, programmatically generated unsolved starter templates across **Java**, **Python**, **C**, **C++**, and **JavaScript**.
  - Anti-solution validation rejecting/sanitizing accidental solution leaks in starter templates.
  - Hidden backend test drivers combining candidate `Solution` code with sample, custom, and hidden test cases for Judge0 execution.
  - Unchanged/comment-only/empty-stub submission guard (`"Please implement your solution before submitting."`), while allowing **Run Code** and **Skip**, alongside an always-visible **Approach Explanation (10%)** panel and **Live Interview** room preview.
- **Privacy-First Media & Speech Lifecycle**: Live Chrome Web Speech API streaming transcription separated from confirmed/edited text, TTS playback, hardware camera/mic preview, Text-Only Accessibility Mode, and centralized idempotent cleanup (`mediaCleanup.js`) that stops every `MediaStreamTrack`, `AudioContext`, and speech recognizer immediately on completion, cancellation, or route navigation.
- **Weighted Evaluation & Recovery**: Deterministic scoring combining Judge0 test-case pass rates (`50%`) and AI rubric parameters (`50%` for coding; `100%` rubric weights for technical/behavioral). Incomplete evaluations are preserved as `pending` inside provisional reports with one-click **Retry Evaluation**.
- **Light & Dark Themes, Analytics & PDF Reporting**: Unified Light/Dark theme system across landing, dashboard, coding IDE, and reports; dynamic Recharts analytics with theme-aware tooltips; longitudinal weak-topic identification; searchable/filterable interview history; and branded `Qubiq AI` PDF report exports.

---

## Existing System vs. Proposed System

| Dimension | Existing / Traditional Prep Platforms | Qubiq AI |
|---|---|---|
| Question Variety | Static predefined lists; high repetition | Dynamic single-batch AI generation deduplicated via MongoDB history & similarity checks |
| Coding Workspace | Stdin boilerplate required or isolated from verbal explanation | Programmatic LeetCode-style starter templates + hidden backend drivers + verbal/text explanation scoring |
| Answer Evaluation | Binary pass/fail or self-grading | Combined Judge0 execution correctness + AI semantic rubric grading + complexity feedback |
| AI Reliability | Single-provider failures block sessions | Dual **Gemini → Groq** automatic failover, cooldowns, circuit breaker & pending-eval recovery |
| Personalization | Generic questions regardless of background | Tailored using weak topics from past reports and redacted PDF/DOCX resume skills/projects |

---

## Technology Stack

- **Frontend**: React 19, Vite 6, Tailwind CSS 4, React Router, Axios, `@monaco-editor/react`, Recharts, Lucide Icons, jsPDF, html2canvas, Web Speech API, WebRTC MediaDevices.
- **Backend & AI Service**: Python 3.12+, FastAPI, Uvicorn, Pydantic v2, Pydantic Settings, HTTPX, PyMongo (`AsyncMongoClient`), PyJWT, bcrypt, pypdf, python-docx.
- **AI Providers**: Google Gemini API (`gemini-3.5-flash-lite` primary) & Groq API (`openai/gpt-oss-120b` primary fallback, `openai/gpt-oss-20b`, `qwen/qwen3.8-27b`).
- **Code Execution**: Judge0 CE (`https://ce.judge0.com` or RapidAPI Judge0).
- **Database & DevOps**: MongoDB 7.0, Docker & Docker Compose, PowerShell startup automation (`start-dev.ps1`), Pytest & `pytest-asyncio`.

---

## System Architecture Diagram

```mermaid
flowchart LR
    User["Candidate Browser\nReact + Vite (:5173)"] -->|REST API + JWT| FastAPI["Unified FastAPI Backend & AI\nPython (:8000)"]
    FastAPI -->|Primary Structured JSON| Gemini["Google Gemini API"]
    FastAPI -->|Auto Fallback on 429/5xx/Timeout/Bad JSON| Groq["Groq API\n(openai/gpt-oss-120b / gpt-oss-20b)"]
    FastAPI -->|PyMongo AsyncMongoClient| MongoDB[("MongoDB\n(:27017)")]
    FastAPI -->|Combined Driver + Candidate Code| Judge0["Judge0 Isolated Code Execution"]
```

---

## Interview Workflow Diagram

```mermaid
flowchart TD
    A["Interview Configuration\n(Field, Category, Difficulty, 3/5/10 Qs, Optional Resume)"] -->|Immediate Navigation| B["Device Check\n(Camera, Mic Level, Privacy Notice, Accessibility Mode)"]
    B -->|Start Interview| C["Non-Blocking Background AI Question Generation\n(Poll /generation-status)"]
    C -->|Gemini -> Groq Fallback + Dedup + Judge0 Verify| D["Live Interview Workspace\n(Voice/Text or Monaco Coding IDE)"]
    D -->|Run Code / Custom Input| E["Hidden Driver + Judge0 Sample Execution"]
    D -->|Submit Answer / Code| F["Weighted Evaluation\n(Pending Recovery if Both AI Providers Unavailable)"]
    F -->|All Questions Done / End Interview| G["Performance Report & Improvement Roadmap\n(Retry Pending Evals, PDF Export, Analytics Update)"]
```

---

## Gemini and Groq Fallback Architecture

`LLMProviderManager` manages strictly two providers (`GeminiLLMProvider` and `GroqLLMProvider`):
1. Requests attempt **Google Gemini** first (default `LLM_PROVIDER_ORDER=gemini,groq`).
2. If Gemini encounters **HTTP 429** (rate/quota limit), **HTTP 500/502/503/504**, **timeouts**, **connection failures**, **malformed JSON**, or **schema validation failures**, the manager transitions immediately to **Groq** (`openai/gpt-oss-120b` → `openai/gpt-oss-20b` → `qwen/qwen3.8-27b`) without sending duplicate simultaneous requests.
3. Separate per-provider and per-model cooldowns (`Retry-After` / `"try again in Xs"` + `LLM_PROVIDER_COOLDOWN_SECONDS`) and a circuit breaker prevent wasted retries on exhausted providers; once Gemini's cooldown expires and a request succeeds, Gemini automatically resumes primary status.
4. You can prioritize Groq first at any time by changing `LLM_PROVIDER_ORDER=groq,gemini` in `ai-service/.env` and restarting FastAPI.

### Estimated LLM API Consumption per Session
- **3-Question Interview**: ~**5 requests** (1 batch question generation + 3 evaluations + 1 report summary)
- **5-Question Interview**: ~**7 requests** (1 batch question generation + 5 evaluations + 1 report summary)
- **10-Question Interview**: ~**12 requests** (1 batch question generation + 10 evaluations + 1 report summary)

---

## Coding Environment Architecture

1. **Separated Schemas**: Coding questions store `problemTitle`, `questionText`, `inputFormat`, `outputFormat`, `constraints`, `sampleTestCases`, `hiddenTestCases`, `functionSignature`, `starterCode`, hidden `driverCode`, `referenceSolution`, `expectedTimeComplexity`, `expectedSpaceComplexity`, and `evaluationRubric` separately.
2. **Programmatic LeetCode Starters**: `coding_harness.py` generates clean unsolved starter templates (`class Solution` + `"Write your code here"` + placeholder return) directly from `functionSignature` across **Java, Python, C, C++, and JavaScript**, and scans/sanitizes any accidental solution logic.
3. **Hidden Backend Drivers**: When running or submitting code, `code_router.py` merges candidate code with the server-side `driverCode` harness before executing on Judge0.
4. **Unchanged Starter Prevention**: Both client (`CodingWorkspace.jsx`) and server (`code_router.py`) strip comments/whitespace to block unmodified or empty-stub submissions with `"Please implement your solution before submitting."`, while allowing **Run Code** and **Skip**.
5. **Active-Interview Secret Protection**: `sanitize_question_for_candidate` strips `referenceSolution`, `expectedAnswer`, `hiddenTestCases`, `driverCode`, `evaluationRubric`, and `expectedConcepts` from active interview payloads; `referenceSolution` and complexity metrics are revealed only in completed reports (`driverCode` remains strictly server-side).

---

## Project Folder Structure

```text
AI-Mock-Interview-System/
├── ai-service/                      # Unified Python FastAPI backend & AI engine
│   ├── app/
│   │   ├── config/                  # Settings & async MongoDB connection
│   │   ├── routers/                 # Auth, users, resumes, interviews, code, analytics, AI
│   │   ├── schemas/                 # Pydantic v2 request/response models
│   │   ├── services/                # LLMProviderManager (Gemini/Groq), coding_harness, Judge0, evaluation, reports
│   │   └── utils/                   # Security sanitization, scoring, taxonomy
│   ├── tests/                       # 34 automated unit, route & fallback integration tests
│   ├── .env.example                 # Safe backend environment template
│   ├── Dockerfile
│   ├── pyproject.toml
│   ├── requirements.txt
│   └── start_mongo.py               # Local MongoDB launcher helper
├── frontend/                        # React + Vite client application
│   ├── public/                      # Static assets & favicon
│   ├── src/
│   │   ├── components/              # BrandLogo, CodingWorkspace (Monaco), Question/Report animations, ChartTooltip, UI widgets
│   │   ├── context/                 # Auth, Theme, Toast contexts
│   │   ├── hooks/                   # Speech recognition hook
│   │   ├── layouts/                 # Authenticated dashboard layout
│   │   ├── pages/                   # Landing, Auth, Dashboard, Setup, DeviceCheck, Live, Report, History, Analytics, Profile, Settings
│   │   ├── routes/                  # Protected & public routes
│   │   ├── services/                # Axios API client & endpoint wrappers
│   │   └── utils/                   # Field definitions, starter defaults & mediaCleanup lifecycle manager
│   ├── .env.example                 # Safe frontend environment template
│   ├── Dockerfile
│   ├── index.html
│   ├── package.json
│   └── package-lock.json
├── documentation/
│   ├── screenshots/                 # Verified UI screenshots (no secrets or PII)
│   ├── API_DOCUMENTATION.md
│   ├── ARCHITECTURE.md
│   └── TESTING_CHECKLIST.md
├── .gitignore
├── docker-compose.yml
├── README.md
└── start-dev.ps1                    # Idempotent Windows development startup script
```

---

## Prerequisites

- **Python** 3.11+ (tested on 3.14)
- **Node.js** 18+ and **npm**
- **MongoDB** 7.0+ (or Docker Desktop)
- **API Keys**: Google Gemini API key (`LLM_API_KEY`) and optionally Groq API key (`GROQ_API_KEY`)

---

## Installation & Environment Configuration

### 1. Clone the Repository
```bash
git clone https://github.com/Anubhav1av/QUBIQ-AI.git
cd QUBIQ-AI
```

### 2. Configure Environment Variables
Create local `.env` files from the provided safe templates (**never commit `.env` files**):

- **Backend (`ai-service/.env`)**:
  ```bash
  cp ai-service/.env.example ai-service/.env
  ```
  Populate required variables in `ai-service/.env`:
  | Variable | Description | Default / Example |
  |---|---|---|
  | `MONGODB_URI`, `MONGODB_DB_NAME` | MongoDB connection URI and database name | `mongodb://127.0.0.1:27017/ai_mock_interview` |
  | `JWT_SECRET`, `JWT_REFRESH_SECRET` | Strong random signing secrets for auth tokens | *(replace with strong random strings)* |
  | `LLM_PROVIDER_ORDER` | AI provider failover priority | `gemini,groq` (or `groq,gemini`) |
  | `LLM_API_KEY` | Google Gemini API key | *(your private key)* |
  | `LLM_MODEL`, `LLM_FALLBACK_MODELS` | Primary & fallback Gemini models | `gemini-3.5-flash-lite` |
  | `GROQ_API_KEY` | Groq API key (optional fallback; required for Groq failover) | *(your private key)* |
  | `GROQ_MODEL`, `GROQ_FALLBACK_MODELS` | Primary & fallback Groq models | `openai/gpt-oss-120b`, `openai/gpt-oss-20b,qwen/qwen3.8-27b` |
  | `CODE_EXECUTION_API_URL`, `CODE_EXECUTION_API_KEY`, `CODE_EXECUTION_API_HOST` | Judge0 sandbox URL and optional RapidAPI credentials | `https://ce.judge0.com` |
  | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional SMTP credentials for password reset emails | `587` |
  | `FRONTEND_URL`, `PORT` | Allowed CORS frontend origin and FastAPI port | `http://localhost:5173`, `8000` |

- **Frontend (`frontend/.env`)**:
  ```bash
  cp frontend/.env.example frontend/.env
  ```
  Verify `VITE_API_URL=http://localhost:8000/api`.

---

## Running the Application

### Option A: Automated Startup (Windows PowerShell)
```powershell
.\start-dev.ps1
```
Checks ports `27017`, `8000`, and `5173` before launching each service so duplicate processes are never spawned.

### Option B: Manual Setup

1. **MongoDB (`:27017`)**: Ensure local `mongod` is running, or use `ai-service/start_mongo.py` if local MongoDB binaries are present.
2. **Backend Setup (`ai-service/`, `:8000`)**:
   ```bash
   cd ai-service
   python -m venv .venv
   # Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
   pip install -r requirements.txt
   uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```
3. **Frontend Setup (`frontend/`, `:5173`)**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```

### Option C: Docker Compose
```bash
docker-compose up --build
```

### Localhost URLs
- **Frontend Application**: `http://localhost:5173`
- **Backend API Base**: `http://localhost:8000/api`
- **Health Check & AI Provider Monitor**: `http://localhost:8000/api/health` (and `/health`)

---

## API Documentation

Full endpoint specifications are documented in [API Documentation](documentation/API_DOCUMENTATION.md). Core routes include:
- **Health & Providers**: `GET /api/health`
- **Auth & Profile**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/refresh`, `GET /api/users/profile`
- **Resumes**: `POST /api/resumes/upload`, `GET /api/resumes`
- **Interviews**: `POST /api/interviews/create`, `POST /api/interviews/:id/generate-start`, `GET /api/interviews/:id/generation-status`, `POST /api/interviews/:id/start`, `GET /api/interviews/:id/current-question`, `POST /api/interviews/:id/answer`, `POST /api/interviews/:id/skip`, `POST /api/interviews/:id/complete`
- **Coding Sandbox**: `POST /api/code/run`, `POST /api/code/submit`
- **Reports & Analytics**: `GET /api/reports/:interviewId`, `POST /api/evaluations/:id/retry`, `GET /api/dashboard/overview`, `GET /api/dashboard/analytics`

---

## Automated Testing

- **Backend Unit, API Security, Coding Harness & Gemini/Groq Fallback Tests**:
  ```bash
  cd ai-service
  .venv/Scripts/python -m pytest tests -v
  ```
- **Frontend Production Build Verification**:
  ```bash
  cd frontend
  npm run build
  ```
- **Manual E2E Verification Guide**: See [Testing Checklist](documentation/TESTING_CHECKLIST.md) and [System Architecture](documentation/ARCHITECTURE.md).

---

## Application Screenshots

All screenshots below capture the **Qubiq AI** interface in Dark Mode across the complete interview lifecycle.

### 1. Home Page (`Qubiq AI` Landing & Hero)
![Qubiq AI Home Page](documentation/screenshots/home-page.png)

### 2. Candidate Authentication (Login & Registration)
| Login | Registration |
|---|---|
| ![Qubiq AI Login Page](documentation/screenshots/login-page.png) | ![Qubiq AI Registration Page](documentation/screenshots/register-page.png) |

### 3. Performance Dashboard
![Performance Dashboard](documentation/screenshots/performance-dashboard.png)

### 4. Interview Configuration
![Interview Configuration](documentation/screenshots/interview-setup.png)

### 5. Pre-Flight Camera & Microphone Device Check
![Device Check](documentation/screenshots/device-check.png)

### 6. Animated AI Question Generation Screen
![Animated Question Generation Screen](documentation/screenshots/question-generation.png)

### 7. Technical Interview Workspace
![Technical Interview Workspace](documentation/screenshots/technical-interview.png)

### 8. Coding Interview Workspace (Monaco IDE + Judge0 Console + Approach Explanation)
![Coding Interview Workspace](documentation/screenshots/coding-interview.png)

### 9. Animated Performance Report Generation Screen
![Animated Report Generation Screen](documentation/screenshots/report-generation.png)

### 10. Interview Performance Report
![Interview Performance Report](documentation/screenshots/performance-report.png)

### 11. Interview History & Management
![Interview History](documentation/screenshots/interview-history.png)

### 12. Performance Analytics & Progress
![Performance Analytics](documentation/screenshots/performance-analytics.png)

---

## Security & Privacy Considerations

- **No Secrets in Client or Repository**: All LLM keys, JWT secrets, and DB URIs remain exclusively in server-side `.env` files excluded by `.gitignore`.
- **Active-Interview Secret Stripping**: Reference solutions, hidden test cases, driver harnesses, rubrics, and reference answers are stripped from active interview responses.
- **PII & Prompt-Injection Protection**: Resume uploads strip common contact PII before LLM processing and wrap untrusted user inputs in structural delimiters.
- **Media Privacy**: Camera preview stays local in the browser (never uploaded or stored); microphone speech-to-text uses the browser Web Speech API and is never streamed to Groq.

---

## Known Limitations

- Real-time streaming speech-to-text (`SpeechRecognition` / `webkitSpeechRecognition`) works best in Chromium-based browsers (Chrome/Edge); Text-Only Accessibility Mode is available as a full fallback.
- Free-tier Gemini and Groq quotas impose per-minute token/request limits (mitigated by automatic provider failover, cooldowns, and pending evaluation retry).
- Live code execution relies on an active Judge0 endpoint (`CODE_EXECUTION_API_URL`).

---

## Future Enhancements

- Multi-language `referenceSolution` code display and diffing across all 5 languages in post-interview reports.
- Real-time collaborative system design whiteboarding for High-Level interviews.
- Optional cloud speech-to-text adapter for browsers without Web Speech API support.

---

## Contributors

- **Anubhav** ([@Anubhav1av](https://github.com/Anubhav1av)) — Final-Year Computer Science & Engineering Project Author & Maintainer
