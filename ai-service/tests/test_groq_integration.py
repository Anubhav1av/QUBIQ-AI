import json
import time
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from fastapi.testclient import TestClient

from app.config.settings import settings
from app.main import app
from app.schemas.models import (
    EvaluateAnswerRequest,
    EvaluateCodeRequest,
    GenerateQuestionsRequest,
    GenerateReportResponse,
)
from app.services.evaluation_service import (
    evaluate_coding_answer,
    evaluate_verbal_or_text_answer,
)
from app.services.llm_provider import (
    GeminiLLMProvider,
    GroqLLMProvider,
    LLMAuthenticationError,
    LLMInvocationError,
    LLMProviderManager,
    LLMQuotaExhaustedError,
    LLMTimeoutError,
    _PROVIDER_STATES,
    get_ai_providers_health,
    reset_provider_states,
)
from app.services.question_service import generate_unique_questions
from tests.test_api_routes import FakeDB


@pytest.fixture(autouse=True)
def _clean_provider_state():
    reset_provider_states()
    yield
    reset_provider_states()


def _gemini_ok_body(payload_dict: dict) -> dict:
    return {
        "candidates": [{"content": {"parts": [{"text": json.dumps(payload_dict)}]}}],
        "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 40, "totalTokens": 90},
    }


def _groq_ok_body(payload_dict: dict) -> dict:
    return {
        "choices": [{"message": {"content": json.dumps(payload_dict)}}],
        "usage": {"prompt_tokens": 45, "completion_tokens": 35, "total_tokens": 80},
    }


def _make_manager(gemini_key="mock-gemini-key-123", groq_key="mock-groq-key-123", max_total=30, cooldown=300):
    g = GeminiLLMProvider(
        api_key=gemini_key,
        model="gemini-3.5-flash-lite",
        timeout=5,
        max_retries=0,
        fallback_models=["gemma-4-31b-it"],
    ) if gemini_key else None
    q = GroqLLMProvider(
        api_key=groq_key,
        model="openai/gpt-oss-120b",
        timeout=5,
        max_retries=0,
        fallback_models=["qwen/qwen3.8-27b"],
    ) if groq_key else None
    return LLMProviderManager(
        gemini_provider=g,
        groq_provider=q,
        provider_order=["gemini", "groq"],
        max_total_seconds=max_total,
        cooldown_seconds=cooldown,
        circuit_breaker_threshold=2,
    )


def _mock_async_client(handler):
    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, headers=None, json=None, timeout=None):
            return await handler(url, headers or {}, json or {}, timeout)

    return FakeClient


# 1. Successful Gemini response
@pytest.mark.asyncio
async def test_1_successful_gemini_primary_stops_before_groq():
    called_urls = []

    async def handler(url, headers, payload, timeout):
        called_urls.append(url)
        return httpx.Response(200, json=_gemini_ok_body({"ok": True}), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"ok": True}
    assert meta.provider == "gemini"
    assert meta.fallback_used is False
    assert len(called_urls) == 1
    assert "generativelanguage.googleapis.com" in called_urls[0]


# 2. Gemini HTTP 429 -> Groq success
@pytest.mark.asyncio
async def test_2_gemini_429_falls_back_to_groq():
    stages = []

    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            return httpx.Response(
                429,
                headers={"Retry-After": "120"},
                json={"error": {"code": 429, "message": "RESOURCE_EXHAUSTED"}},
                request=httpx.Request("POST", url),
            )
        return httpx.Response(200, json=_groq_ok_body({"from": "groq"}), request=httpx.Request("POST", url))

    async def on_stage(msg):
        stages.append(msg)

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr", on_stage=on_stage)

    assert res == {"from": "groq"}
    assert meta.provider == "groq"
    assert meta.model == "openai/gpt-oss-120b"
    assert meta.fallback_used is True
    assert "Connecting to an alternative AI service..." in stages


# 3. Gemini HTTP 503 -> Groq success
@pytest.mark.asyncio
async def test_3_gemini_503_falls_back_to_groq():
    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            return httpx.Response(503, text="Service Unavailable", request=httpx.Request("POST", url))
        return httpx.Response(200, json=_groq_ok_body({"from": "groq-503"}), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"from": "groq-503"}
    assert meta.provider == "groq"
    assert meta.fallback_used is True


# 4. Gemini timeout -> Groq success
@pytest.mark.asyncio
async def test_4_gemini_timeout_falls_back_to_groq():
    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            raise httpx.ReadTimeout("timed out")
        return httpx.Response(200, json=_groq_ok_body({"from": "groq-timeout"}), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"from": "groq-timeout"}
    assert meta.provider == "groq"


# 5. Invalid Gemini JSON -> Groq valid JSON
@pytest.mark.asyncio
async def test_5_invalid_gemini_json_falls_back_to_groq():
    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            bad = {"candidates": [{"content": {"parts": [{"text": "NOT VALID JSON AT ALL {{{{"}]}}]}
            return httpx.Response(200, json=bad, request=httpx.Request("POST", url))
        return httpx.Response(200, json=_groq_ok_body({"repairedBy": "groq"}), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"repairedBy": "groq"}
    assert meta.provider == "groq"


# 6. Missing Groq API key -> Gemini continues cleanly
@pytest.mark.asyncio
async def test_6_missing_groq_key_continues_with_gemini():
    async def handler(url, headers, payload, timeout):
        return httpx.Response(200, json=_gemini_ok_body({"only": "gemini"}), request=httpx.Request("POST", url))

    mgr = _make_manager(gemini_key="mock-gemini-only", groq_key="")
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"only": "gemini"}
    assert meta.provider == "gemini"


# 7. Invalid Groq API key (401)
@pytest.mark.asyncio
async def test_7_invalid_groq_key_raises_clean_auth_error_without_secret_leak():
    secret_key = "mock-invalid-groq-key-999"

    async def handler(url, headers, payload, timeout):
        return httpx.Response(401, text=f"Invalid API key {secret_key}", request=httpx.Request("POST", url))

    prov = GroqLLMProvider(api_key=secret_key, model="openai/gpt-oss-120b", timeout=5, max_retries=0)
    mgr = LLMProviderManager(gemini_provider=None, groq_provider=prov, provider_order=["gemini", "groq"])
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        with pytest.raises(LLMAuthenticationError) as exc_info:
            await mgr.generate_json_with_meta("sys JSON", "usr")

    assert secret_key not in str(exc_info.value)


# 8. Groq rate-limit handling -> Retry-After + fallback model
@pytest.mark.asyncio
async def test_8_groq_rate_limit_switches_to_fallback_model():
    models_seen = []

    async def handler(url, headers, payload, timeout):
        models_seen.append(payload.get("model"))
        if payload.get("model") == "openai/gpt-oss-120b":
            return httpx.Response(
                429,
                headers={"Retry-After": "90"},
                text="rate_limit_exceeded",
                request=httpx.Request("POST", url),
            )
        return httpx.Response(200, json=_groq_ok_body({"fallbackModel": "8b"}), request=httpx.Request("POST", url))

    prov = GroqLLMProvider(
        api_key="mock-groq-test-key",
        model="openai/gpt-oss-120b",
        timeout=5,
        max_retries=0,
        fallback_models=["qwen/qwen3.8-27b"],
    )
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await prov.generate_json_with_meta("sys JSON", "usr")

    assert res == {"fallbackModel": "8b"}
    assert meta.model == "qwen/qwen3.8-27b"
    assert models_seen == ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"]


# 9. Provider cooldown enforcement skips cooled-down Gemini immediately
@pytest.mark.asyncio
async def test_9_provider_cooldown_enforced_skips_gemini():
    called_hosts = []

    async def handler(url, headers, payload, timeout):
        called_hosts.append(url)
        return httpx.Response(200, json=_groq_ok_body({"direct": "groq"}), request=httpx.Request("POST", url))

    _PROVIDER_STATES["gemini"].cooldown_until = time.monotonic() + 120.0
    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"direct": "groq"}
    assert meta.provider == "groq"
    assert len(called_hosts) == 1
    assert "api.groq.com" in called_hosts[0]


# 10. Total request deadline enforcement
@pytest.mark.asyncio
async def test_10_total_request_deadline_enforced():
    async def handler(url, headers, payload, timeout):
        raise httpx.ReadTimeout("slow")

    mgr = _make_manager(max_total=10)
    with (
        patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)),
        patch("app.services.llm_provider.time.monotonic", side_effect=[0.0, 0.0, 12.0, 12.0, 12.0, 12.0]),
    ):
        with pytest.raises((LLMTimeoutError, LLMInvocationError)):
            await mgr.generate_json_with_meta("sys JSON", "usr")


# 11. Both providers unavailable
@pytest.mark.asyncio
async def test_11_both_providers_unavailable_raises_graceful_error():
    async def handler(url, headers, payload, timeout):
        return httpx.Response(429, text="quota exceeded", request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        with pytest.raises(LLMQuotaExhaustedError) as exc_info:
            await mgr.generate_json_with_meta("sys JSON", "usr")

    assert "usage limit" in str(exc_info.value).lower()


# 12. Provider recovery after cooldown expires
@pytest.mark.asyncio
async def test_12_provider_recovers_after_cooldown_expires():
    _PROVIDER_STATES["gemini"].cooldown_until = time.monotonic() - 1.0
    _PROVIDER_STATES["gemini"].consecutive_failures = 2
    _PROVIDER_STATES["gemini"].available = False

    async def handler(url, headers, payload, timeout):
        return httpx.Response(200, json=_gemini_ok_body({"recovered": True}), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        res, meta = await mgr.generate_json_with_meta("sys JSON", "usr")

    assert res == {"recovered": True}
    assert meta.provider == "gemini"
    assert _PROVIDER_STATES["gemini"].available is True
    assert _PROVIDER_STATES["gemini"].consecutive_failures == 0


# 13 & 14 & 15. Question uniqueness + schema validation + coding compatibility across Gemini -> Groq fallback
@pytest.mark.asyncio
async def test_13_14_15_question_uniqueness_schema_validation_and_coding_via_groq():
    duplicate_q = "Given an array nums, return the two indices adding up to target."
    groq_payload = {
        "questions": [
            # First item intentionally duplicates prior history so uniqueness filter drops it
            {
                "questionText": duplicate_q,
                "questionType": "coding",
                "topic": "Arrays",
                "difficulty": "Mid Level",
                "expectedConcepts": ["HashMap"],
                "expectedAnswer": "Use HashMap.",
                "evaluationRubric": ["O(n)"],
            },
            {
                "questionText": "Given an integer array nums, return true if any value appears twice.",
                "questionType": "coding",
                "topic": "Hashing",
                "difficulty": "Mid Level",
                "problemTitle": "Contains Duplicate",
                "executionMode": "function",
                "functionSignature": {
                    "functionName": "containsDuplicate",
                    "parameters": [{"name": "nums", "type": "int[]"}],
                    "returnType": "boolean",
                },
                "expectedTimeComplexity": "O(n)",
                "expectedSpaceComplexity": "O(n)",
                "referenceSolution": "import java.util.*; class Solution { public boolean containsDuplicate(int[] nums) { Set<Integer> s = new HashSet<>(); for (int n : nums) if (!s.add(n)) return true; return false; } }",
                "expectedConcepts": ["HashSet"],
                "expectedAnswer": "Track seen values in a HashSet.",
                "evaluationRubric": ["O(n) time"],
                "sampleTestCases": [{"input": "[1,2,3,1]", "expectedOutput": "true"}],
                "hiddenTestCases": [
                    {"input": "[1,2,3,4]", "expectedOutput": "false"},
                    {"input": "[1,1,1,3,3,4]", "expectedOutput": "true"},
                    {"input": "[0]", "expectedOutput": "false"},
                ],
            },
            {
                "questionText": "Given an array nums of integers, find the maximum contiguous subarray sum.",
                "questionType": "coding",
                "topic": "Dynamic Programming",
                "difficulty": "Mid Level",
                "problemTitle": "Maximum Subarray",
                "executionMode": "function",
                "functionSignature": {
                    "functionName": "maxSubArray",
                    "parameters": [{"name": "nums", "type": "int[]"}],
                    "returnType": "int",
                },
                "expectedTimeComplexity": "O(n)",
                "expectedSpaceComplexity": "O(1)",
                "referenceSolution": "class Solution { public int maxSubArray(int[] nums) { int cur = nums[0], best = nums[0]; for (int i = 1; i < nums.length; i++) { cur = Math.max(nums[i], cur + nums[i]); best = Math.max(best, cur); } return best; } }",
                "expectedConcepts": ["Kadane algorithm"],
                "expectedAnswer": "Use Kadane's algorithm.",
                "evaluationRubric": ["O(n) time"],
                "sampleTestCases": [{"input": "[-2,1,-3,4,-1,2,1,-5,4]", "expectedOutput": "6"}],
                "hiddenTestCases": [
                    {"input": "[1]", "expectedOutput": "1"},
                    {"input": "[-5,-2,-3]", "expectedOutput": "-2"},
                    {"input": "[5,4,-1,7,8]", "expectedOutput": "23"},
                ],
            },
            {
                "questionText": "Given a string s of brackets, determine if the input string is valid.",
                "questionType": "coding",
                "topic": "Stacks",
                "difficulty": "Mid Level",
                "problemTitle": "Valid Parentheses",
                "executionMode": "function",
                "functionSignature": {
                    "functionName": "isValid",
                    "parameters": [{"name": "s", "type": "string"}],
                    "returnType": "boolean",
                },
                "expectedTimeComplexity": "O(n)",
                "expectedSpaceComplexity": "O(n)",
                "referenceSolution": "import java.util.*; class Solution { public boolean isValid(String s) { Deque<Character> st = new ArrayDeque<>(); for (char c : s.toCharArray()) { if (c=='(') st.push(')'); else if (c=='{') st.push('}'); else if (c=='[') st.push(']'); else if (st.isEmpty() || st.pop() != c) return false; } return st.isEmpty(); } }",
                "expectedConcepts": ["Stack matching"],
                "expectedAnswer": "Match opening and closing brackets with a stack.",
                "evaluationRubric": ["Stack usage"],
                "sampleTestCases": [{"input": "()", "expectedOutput": "true"}],
                "hiddenTestCases": [
                    {"input": "(]", "expectedOutput": "false"},
                    {"input": "([)]", "expectedOutput": "false"},
                    {"input": "{[]}", "expectedOutput": "true"},
                ],
            },
        ]
    }

    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            # Invalid structured output (missing questions key) -> triggers validation fallback to Groq
            return httpx.Response(200, json=_gemini_ok_body({"wrongKey": []}), request=httpx.Request("POST", url))
        return httpx.Response(200, json=_groq_ok_body(groq_payload), request=httpx.Request("POST", url))

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        qs = await generate_unique_questions(
            GenerateQuestionsRequest(
                field="Java Developer",
                category="Coding Interview",
                difficulty="Mid Level",
                numberOfQuestions=3,
                previousQuestions=[{"questionText": duplicate_q}],
            ),
            llm=mgr,
        )

    assert len(qs) == 3
    assert all(q.questionText != duplicate_q for q in qs)
    assert all(q.aiProvider == "groq" for q in qs)
    for q in qs:
        assert "Write your code here" in q.starterCode["java"]
        assert "public class Main" in q.driverCode["java"]
        assert "HashSet" not in q.starterCode["java"]


# 16. Consistent evaluation & deterministic scoring via Groq
@pytest.mark.asyncio
async def test_16_consistent_evaluation_and_scoring_via_groq():
    async def handler(url, headers, payload, timeout):
        if "generativelanguage.googleapis.com" in url:
            return httpx.Response(503, text="unavailable", request=httpx.Request("POST", url))
        return httpx.Response(
            200,
            json=_groq_ok_body(
                {
                    "parameterScores": {
                        "algorithmEfficiency": 80,
                        "codeQualityAndReadability": 80,
                        "edgeCaseHandling": 80,
                        "explanationOfApproach": 80,
                    },
                    "correctConcepts": ["Two pointers"],
                    "incorrectConcepts": [],
                    "missingConcepts": [],
                    "strengths": ["Clear logic"],
                    "weaknesses": [],
                    "feedback": "Solid implementation reviewed via Groq.",
                    "suggestedImprovement": "Handle empty inputs.",
                    "recommendedTopics": [],
                }
            ),
            request=httpx.Request("POST", url),
        )

    mgr = _make_manager()
    with patch("app.services.llm_provider.httpx.AsyncClient", new=_mock_async_client(handler)):
        ev = await evaluate_coding_answer(
            EvaluateCodeRequest(
                questionText="Max Subarray",
                topic="DP",
                difficulty="Mid Level",
                programmingLanguage="java",
                sourceCode="class Solution { public int f(int[] n){ return n[0]; } }",
                testCasesPassed=3,
                totalTestCases=5,
                executionStatus="Wrong Answer",
            ),
            llm=mgr,
        )

    # 0.5*(3/5*100=60) + 0.2*80 + 0.1*80 + 0.1*80 + 0.1*80 = 30 + 40 = 70.0
    assert ev.overallScore == 70.0
    assert ev.aiProvider == "groq"
    assert ev.aiModel == "openai/gpt-oss-120b"


# 17 & 18. Pending evaluation preservation, retry-only-incomplete, caching & zero duplicate AI calls
def test_17_18_pending_evaluation_retry_and_no_duplicate_ai_calls(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.analytics_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    client = TestClient(app)
    reg = client.post(
        "/api/auth/register",
        json={
            "fullName": "Recovery Tester",
            "email": "recovery@example.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    create_res = client.post(
        "/api/interviews/create",
        headers=headers,
        json={
            "field": "Web Development",
            "category": "Technical Interview",
            "difficulty": "Entry Level",
            "numberOfQuestions": 3,
        },
    )
    iid = create_res.json()["interview"]["_id"]

    from app.schemas.models import GeneratedQuestionSchema

    fake_qs = [
        GeneratedQuestionSchema(
            questionId=f"q-{i}",
            questionText=f"Explain concept {i} in Web Dev?",
            questionType="technical",
            topic="Web",
            difficulty="Entry Level",
            expectedConcepts=["HTTP"],
            expectedAnswer="HTTP works via request-response.",
            evaluationRubric=["Accuracy"],
            normalizedQuestion=f"explain concept {i} web dev",
            questionFingerprint=f"fp-rec-{i}",
        )
        for i in range(1, 4)
    ]
    with patch("app.routers.interview_router.generate_unique_questions", new=AsyncMock(return_value=fake_qs)):
        gen_res = client.post(f"/api/interviews/{iid}/generate", headers=headers)
    q_list = gen_res.json()["questions"]
    client.post(f"/api/interviews/{iid}/start", headers=headers, json={"accessibilityMode": True})

    # Both providers down during Q1 evaluation -> saved as pending (NOT 0 marks!)
    with patch(
        "app.routers.interview_router.evaluate_verbal_or_text_answer",
        new=AsyncMock(side_effect=LLMQuotaExhaustedError("All AI providers reached limit")),
    ):
        ans_res = client.post(
            f"/api/interviews/{iid}/answer",
            headers=headers,
            json={"questionId": q_list[0]["_id"], "finalAnswer": "HTTP is a stateless protocol.", "answerDuration": 20},
        )
    assert ans_res.status_code == 201
    assert ans_res.json()["evaluationStatus"] == "pending"
    ev_id = ans_res.json()["evaluationId"]

    for idx in (1, 2):
        client.post(
            f"/api/interviews/{iid}/skip",
            headers=headers,
            json={"questionId": q_list[idx]["_id"], "answerDuration": 5},
        )

    with patch(
        "app.routers.interview_router.generate_interview_report",
        new=AsyncMock(
            return_value=GenerateReportResponse(
                strengths=[], weaknesses=[], executiveFeedback="Provisional", improvementPlan={}
            )
        ),
    ):
        comp_res = client.post(f"/api/interviews/{iid}/complete", headers=headers)
    assert comp_res.status_code == 200
    assert comp_res.json()["report"]["reportStatus"] == "provisional"

    # Retry succeeds via Groq and updates existing provisional report to final
    from app.schemas.models import EvaluationResponse

    recovered_eval = EvaluationResponse(
        overallScore=90.0,
        parameterScores={"technicalAccuracy": 90.0},
        correctConcepts=["Stateless"],
        feedback="Recovered via Groq.",
        suggestedImprovement="Mention status codes.",
        referenceAnswer="HTTP is stateless.",
        recommendedTopics=[],
        aiProvider="groq",
        aiModel="openai/gpt-oss-120b",
    )
    retry_mock = AsyncMock(return_value=recovered_eval)
    with patch("app.routers.analytics_router.evaluate_verbal_or_text_answer", new=retry_mock):
        r_res = client.post(f"/api/evaluations/{ev_id}/retry", headers=headers)
    assert r_res.status_code == 200
    assert r_res.json()["evaluation"]["evaluationStatus"] == "completed"
    assert r_res.json()["evaluation"]["aiProvider"] == "groq"
    assert retry_mock.call_count == 1

    # Retrying an already-completed evaluation returns cached result with ZERO extra AI calls
    with patch("app.routers.analytics_router.evaluate_verbal_or_text_answer", new=retry_mock):
        cached_res = client.post(f"/api/evaluations/{ev_id}/retry", headers=headers)
    assert cached_res.status_code == 200
    assert cached_res.json().get("cached") is True
    assert retry_mock.call_count == 1


# 19. API key security in /api/health & provider monitoring
def test_19_health_reports_provider_status_without_keys_or_ai_calls(monkeypatch):
    monkeypatch.setattr(settings, "llm_api_key", "mock-gemini-health-secret")
    monkeypatch.setattr(settings, "groq_api_key", "mock-groq-health-secret")

    client = TestClient(app)
    res = client.get("/api/health")
    assert res.status_code == 200
    body_text = json.dumps(res.json())
    assert "mock-gemini-health-secret" not in body_text
    assert "mock-groq-health-secret" not in body_text

    providers = res.json()["aiProviders"]
    assert providers["providerOrder"] == ["gemini", "groq"]
    assert providers["gemini"]["configured"] is True
    assert providers["groq"]["configured"] is True
    assert providers["groq"]["model"] == settings.groq_model


def test_20_extract_json_preserves_inner_markdown_code_fences():
    from app.services.llm_provider import _extract_json_object

    raw = json.dumps(
        {
            "questions": [
                {
                    "questionText": "Debug this code:\n```js\napp.post('/a', () => {});\n```",
                    "questionType": "debugging",
                }
            ]
        }
    )
    parsed = _extract_json_object(raw)
    assert "questions" in parsed
    assert len(parsed["questions"]) == 1
    assert "```js" in parsed["questions"][0]["questionText"]
