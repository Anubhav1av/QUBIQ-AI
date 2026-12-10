# System Architecture & Technical Design

## 1. Detailed Implementation Plan

The **AI Mock Interview System** is built with a streamlined three-service architecture separating client presentation, unified API/AI processing, and persistent storage:

1. **Tier 1 – Client Application (`frontend/`, React + Vite + Tailwind CSS, `:5173`)**
   - SaaS landing page, JWT authentication (with refresh token handling, forgot/reset password), and light/dark theme system.
   - Multi-step Interview Configuration wizard (4 mandatory technical fields + extensible taxonomy, 5 categories, 3 difficulties, preset question counts of `3`, `5` [default], or `10`, optional PDF/DOCX resume upload).
   - Hardware Device Check (WebRTC `MediaDevices` camera/mic selection, Web Audio `AnalyserNode` mic level meter, explicit permission handling, and text-only accessibility mode).
   - Live Interview Workspace (real-time Web Speech API streaming transcription separated from editable text, TTS question playback, timer, progress tracking, and Monaco Editor coding workspace).
   - Comprehensive Performance Reports (Recharts visualizations, question-wise breakdowns, personalized learning roadmap, client-side PDF export) and longitudinal Analytics/History pages.
2. **Tier 2 – Unified Backend & AI Processing Service (`ai-service/`, Python + FastAPI, `:8000`)**
   - Central REST API & AI server enforcing JWT auth, bcrypt hashing, sliding-window rate limiting, security headers, CORS, NoSQL operator sanitization, and per-user resource ownership checks.
   - Manages MongoDB persistence via PyMongo `AsyncMongoClient`, resume parsing (PDF via `pypdf`, DOCX via `python-docx`), Judge0 isolated code execution proxy, and SMTP password reset emails.
   - Multi-provider AI routing via `LLMProviderManager` supporting **Google Gemini** (`GeminiLLMProvider`, primary) and **Groq** (`GroqLLMProvider`, secondary fallback via OpenAI-compatible Chat Completions with JSON mode), enforcing strict Pydantic schema validation, prompt-injection delimiters, `Retry-After` cooldowns, circuit breaker recovery, total request deadline budgets, and semantic duplicate detection.
3. **Tier 3 – Database Layer (MongoDB, `:27017`)**
   - 9 indexed collections (`users`, `resumes`, `interviews`, `questions`, `answers`, `codingsubmissions`, `evaluations`, `performancereports`, `questionhistories`).

---

## 2. System Architecture Diagram

```mermaid
flowchart LR
    User["Candidate Browser\n(React + Vite :5173)"] -->|HTTPS REST + JWT| FastAPI["Unified Python FastAPI Backend & AI\n(:8000)"]
    FastAPI -->|Primary Structured JSON| Gemini["Google Gemini API"]
    FastAPI -->|Automatic Fallback on 429/5xx/Timeout/Invalid JSON| Groq["Groq API (openai/gpt-oss-120b / qwen/qwen3.8-27b)"]
    FastAPI -->|PyMongo AsyncMongoClient| MongoDB[("MongoDB\n(:27017)")]
    FastAPI -->|Sandboxed Submissions| Judge0["Judge0 Isolated Code Execution API"]
```

---

## 3. Interview Workflow Diagram

```mermaid
flowchart TD
    A["Register / Login"] --> B["Dashboard Overview"]
    B --> C["Start New Interview"]
    C --> D["Select Field, Category, Difficulty, Count & Optional Resume"]
    D --> E["Backend fetches Question History & Weak Topics"]
    E --> F["FastAPI + LLM Generates Unique Questions\n(Fingerprint + Semantic Deduplication)"]
    F --> G["Camera & Microphone Device Check"]
    G --> H{"Question Type?"}
    H -->|Technical / Behavioral| I["Live Speech-to-Text + Editable Answer Panel"]
    H -->|Coding| J["Monaco Editor + Run Code / Submit Code via Judge0"]
    I --> K["Submit Answer -> AI Weighted Evaluation"]
    J --> K
    K --> L{"More Questions?"}
    L -->|Yes| H
    L -->|No| M["Generate Performance Report & Improvement Roadmap"]
    M --> N["Save to MongoDB -> Update Analytics & History"]
```

---

## 4. Database Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ RESUMES : uploads
    USERS ||--o{ INTERVIEWS : starts
    USERS ||--o{ QUESTION_HISTORY : tracks
    USERS ||--o{ PERFORMANCE_REPORTS : owns
    RESUMES ||--o{ INTERVIEWS : personalizes
    INTERVIEWS ||--o{ QUESTIONS : contains
    INTERVIEWS ||--o{ ANSWERS : collects
    INTERVIEWS ||--o{ CODING_SUBMISSIONS : collects
    INTERVIEWS ||--o{ EVALUATIONS : produces
    INTERVIEWS ||--|| PERFORMANCE_REPORTS : summarizes
    QUESTIONS ||--o| ANSWERS : answered_by
    QUESTIONS ||--o| CODING_SUBMISSIONS : solved_by
    QUESTIONS ||--o| EVALUATIONS : graded_by
```

---

## 5. External API Requirements

| Service | Purpose | Required Env Variables |
|---|---|---|
| Gemini (Primary AI Provider) | Dynamic question generation, resume analysis, semantic answer & code evaluation, personalized feedback | `LLM_PROVIDER_ORDER`, `LLM_API_KEY`, `LLM_MODEL`, `LLM_FALLBACK_MODELS` |
| Groq (Secondary Fallback AI Provider) | Automatic seamless failover on Gemini 429/5xx/timeout/JSON errors (`openai/gpt-oss-120b`, `qwen/qwen3.8-27b`, `openai/gpt-oss-20b`) | `GROQ_API_KEY`, `GROQ_MODEL`, `GROQ_FALLBACK_MODELS`, `LLM_PROVIDER_COOLDOWN_SECONDS` |
| Judge0 Code Execution Engine | Isolated execution of Java, Python, C, C++, JavaScript against sample, custom, and hidden test cases | `CODE_EXECUTION_API_URL`, `CODE_EXECUTION_API_KEY`, `CODE_EXECUTION_API_HOST` (if RapidAPI) |
| Email SMTP Service | Forgot password & reset password email delivery | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` |
| Cloud Speech-to-Text (Optional) | Optional server-authenticated speech session key; browser Web Speech API works out-of-the-box in Chrome/Edge | `SPEECH_API_KEY`, `SPEECH_PROVIDER` |

---

## 6. Complete Project Folder Structure

```text
AI-Mock-Interview-System/
|-- frontend/
|   |-- public/
|   |-- src/
|   |   |-- assets/
|   |   |-- components/
|   |   |-- context/
|   |   |-- hooks/
|   |   |-- layouts/
|   |   |-- pages/
|   |   |-- routes/
|   |   |-- services/
|   |   |-- utils/
|   |   |-- App.jsx
|   |   |-- main.jsx
|   |-- Dockerfile
|   |-- package.json
|   |-- .env.example
|-- ai-service/
|   |-- app/
|   |   |-- config/
|   |   |-- routers/
|   |   |-- schemas/
|   |   |-- services/
|   |   |-- utils/
|   |   |-- main.py
|   |-- tests/
|   |-- start_mongo.py
|   |-- Dockerfile
|   |-- requirements.txt
|   |-- .env.example
|-- documentation/
|-- start-dev.ps1
|-- docker-compose.yml
|-- .gitignore
|-- README.md
```

---

## 7. List of Dependencies

- **Frontend**: `react`, `react-dom`, `react-router-dom`, `axios`, `recharts`, `@monaco-editor/react`, `lucide-react`, `jspdf`, `html2canvas`, `tailwindcss`, `@tailwindcss/vite`
- **Unified Backend & AI Service (`ai-service/`)**: `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings`, `httpx`, `pymongo`, `PyJWT`, `bcrypt`, `pypdf`, `python-docx`, `python-multipart`, `pytest`, `pytest-asyncio`
- **Database**: MongoDB (`7.0`)
