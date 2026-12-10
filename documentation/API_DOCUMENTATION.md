# REST API Documentation

Base URL (Unified FastAPI Backend): `http://localhost:8000/api`

All protected backend endpoints require `Authorization: Bearer <accessToken>`.

## Health & AI Provider Monitoring
- `GET /api/health` — Returns MongoDB status, Judge0 readiness, and safe AI provider status (`providerOrder`, `gemini` and `groq` `configured`, `model`, `fallbackModels`, `available`, `inCooldown`, `cooldownRemainingSeconds`, `circuitOpen`) without consuming AI requests or exposing secrets.

## Authentication (`/api/auth`)
- `POST /api/auth/register` — Register user (`fullName`, `email`, `password`, `confirmPassword`)
- `POST /api/auth/login` — Login (`email`, `password`) -> `{ accessToken, refreshToken, user }`
- `POST /api/auth/logout` — Revoke refresh token
- `POST /api/auth/refresh` — Rotate access token using `refreshToken`
- `POST /api/auth/forgot-password` — Request password reset link via configured SMTP
- `POST /api/auth/reset-password` — Reset password using token

## Users (`/api/users`)
- `GET /api/users/profile` — Fetch authenticated user's profile & settings
- `PUT /api/users/profile` — Update profile fields (name, education, skills, preferredField, preferredLanguage, profilePicture)
- `PUT /api/users/settings` — Update theme, mic/camera preferences, TTS settings, data retention preferences
- `DELETE /api/users/account` — Delete account and associated data

## Resumes (`/api/resumes`)
- `POST /api/resumes/upload` — Upload PDF/DOCX (`multipart/form-data`, field `resume`), extract text & structured skills via AI service
- `GET /api/resumes` — List authenticated user's resumes
- `GET /api/resumes/:id` — Get resume details
- `DELETE /api/resumes/:id` — Delete resume and extracted metadata

## Interviews (`/api/interviews`)
- `POST /api/interviews/create` — Create interview configuration (`field`, `category`, `difficulty`, `numberOfQuestions`: `3 | 5 | 10`, `resumeId`)
- `POST /api/interviews/:id/generate-start` — Trigger non-blocking background question generation (`Gemini -> Groq` fallback)
- `GET /api/interviews/:id/generation-status` — Poll generation progress (`generationStatus`, `generationMessage`, `generationError`, `questionsGenerated`)
- `POST /api/interviews/:id/generate` — Synchronous question generation with MongoDB history deduplication
- `POST /api/interviews/:id/start` — Transition interview to `in_progress`
- `GET /api/interviews/:id` — Get interview state & sanitized questions (excludes expectedAnswer, rubric, hiddenTestCases while active)
- `GET /api/interviews/:id/current-question` — Get active question & progress
- `POST /api/interviews/:id/answer` — Submit answer (`questionId`, `originalTranscript`, `finalAnswer`, `answerMode`, `answerDuration`, `speechMetrics`) -> triggers AI evaluation
- `POST /api/interviews/:id/skip` — Skip current question (score 0)
- `POST /api/interviews/:id/complete` — Finalize interview & generate PerformanceReport
- `GET /api/interviews/history` — Paginated, searchable, filterable interview history
- `DELETE /api/interviews/:id` — Delete interview and child records

## Coding (`/api/code`)
- `POST /api/code/run` — Execute code against sample test cases or custom stdin via Judge0
- `POST /api/code/submit` — Execute code against hidden test cases via Judge0, store submission, and run AI coding evaluation
- `GET /api/code/submissions/:id` — Retrieve submission details (owner only)

## Evaluations & Reports (`/api/evaluations`, `/api/reports`)
- `GET /api/evaluations/:interviewId` — Get evaluations for interview
- `POST /api/evaluations/:id/retry` — Retry incomplete (`pending` / `failed`) evaluation using active AI provider (`gemini`/`groq`); returns cached result if already completed
- `GET /api/reports/:interviewId` — Get saved performance report + question-wise breakdown
- `GET /api/reports/:interviewId/download` — Export structured JSON/HTML report payload for PDF generation

## Dashboard & Speech (`/api/dashboard`, `/api/speech`)
- `GET /api/dashboard/overview` — Dynamic KPIs & recent interviews
- `GET /api/dashboard/analytics` — Longitudinal scores, field/difficulty breakdowns, weak/strong topics
- `GET /api/dashboard/progress` — Time-series progression
- `GET /api/dashboard/recommendations` — Personalized improvement recommendations
- `POST /api/speech/session` — Initialize authenticated speech session config (never leaks permanent provider keys)

## Internal Python AI Service (`/ai`)
Requires header `X-Internal-Secret: <INTERNAL_SERVICE_SECRET>`:
- `GET /health`
- `POST /ai/analyze-resume`
- `POST /ai/generate-questions`
- `POST /ai/check-duplicates`
- `POST /ai/evaluate-answer`
- `POST /ai/evaluate-code`
- `POST /ai/analyze-communication`
- `POST /ai/generate-feedback`
- `POST /ai/generate-report`
- `POST /ai/recommend-topics`
