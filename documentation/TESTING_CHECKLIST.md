# Manual Testing Checklist (Final-Year Project Demonstration)

1. **Authentication & Authorization**
   - [ ] Register a new account with validation (email format, password match, password strength).
   - [ ] Toggle password visibility on Login and Register pages.
   - [ ] Log out and verify private routes redirect to `/login`.
   - [ ] Verify User A cannot access User B's interview, resume, or report IDs (returns `403`/`404`).
   - [ ] Test Forgot Password & Reset Password flow.
2. **Dashboard & Empty States**
   - [ ] Verify a brand-new account shows meaningful empty states (zero fabricated stats).
   - [ ] Verify KPIs, charts, and recommendations dynamically update after completing interviews.
3. **Interview Configuration & Resume Analysis**
   - [ ] Verify all 4 technical fields (`Web Development`, `DSA`, `Java Developer`, `Machine Learning Engineer`) work.
   - [ ] Verify all 5 categories (`Technical`, `Coding`, `HR & Behavioral`, `Resume-Based`, `Mixed`) and 3 difficulty levels (`Entry`, `Mid`, `High`).
   - [ ] Verify interview length selection (`3 Questions — Quick Practice`, `5 Questions — Standard Interview` default, `10 Questions — Full Interview`) produces the exact requested count, and direct API calls with unsupported counts (`1`, `2`, `4`, `15`, `20`, `30`) return `400`.
   - [ ] Upload a PDF/DOCX resume and verify extracted skills/projects personalize questions.
4. **Device Check & Media Privacy**
   - [ ] Verify camera preview and live microphone level meter work.
   - [ ] Verify denied permission guidance & retry flow, plus Text-Only Accessibility Mode.
   - [ ] Confirm camera/mic tracks stop completely upon interview end, logout, or navigation away.
5. **Live Interview & Real-Time Speech-to-Text**
   - [ ] Speak into microphone and confirm interim live transcript appears separately from confirmed/editable text.
   - [ ] Edit the transcript manually while recording and confirm incoming speech does not overwrite manual edits.
   - [ ] Verify expected answers and hidden test cases do not appear in API payloads during active interviews.
   - [ ] Refresh page mid-interview and verify completed answers and current question index persist.
6. **Integrated Coding Environment**
   - [ ] Switch between Python, Java, C, C++, and JavaScript starter templates in Monaco Editor.
   - [ ] Run Code with custom input and sample test cases via Judge0.
   - [ ] Submit Code against hidden test cases and verify actual execution score + AI code evaluation.
7. **Reports, History & Analytics**
   - [ ] Verify weighted technical/coding/behavioral scoring and grade assignment.
   - [ ] Export a Performance Report as PDF.
   - [ ] Filter/search Interview History and delete a record with confirmation.
   - [ ] Confirm weak topics from earlier sessions influence subsequent interview recommendations.
8. **Dual AI Provider Fallback & Reliability (Gemini → Groq)**
   - [ ] Check `GET /api/health` shows `providerOrder: ["gemini", "groq"]`, configured models, and zero exposed API keys.
   - [ ] Confirm generation succeeds with Gemini alone when `GROQ_API_KEY` is blank.
   - [ ] Simulate/verify automatic failover to Groq (`openai/gpt-oss-120b` / `qwen/qwen3.8-27b`) when Gemini returns HTTP 429/503, times out, or produces invalid JSON, and confirm recovery when Gemini cooldown expires.
   - [ ] Confirm pending evaluations preserve submitted answers and Judge0 test scores cleanly when both providers are unavailable, and **Retry Evaluation** updates the provisional report to final upon recovery.
