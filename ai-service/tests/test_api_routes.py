from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest
from bson import ObjectId
from fastapi.testclient import TestClient

from app.main import app
from app.schemas.models import EvaluationResponse, GeneratedQuestionSchema, GenerateReportResponse
from app.utils.scoring import calculate_interview_aggregate, get_performance_grade
from app.utils.security import strip_nosql_operators


class FakeCursor:
    def __init__(self, docs):
        self._docs = list(docs)

    def sort(self, key_or_list, direction=1):
        if isinstance(key_or_list, list):
            for field, d in reversed(key_or_list):
                self._docs.sort(key=lambda x: x.get(field) or 0, reverse=(d == -1))
        else:
            self._docs.sort(key=lambda x: x.get(key_or_list) or 0, reverse=(direction == -1))
        return self

    def skip(self, n):
        self._docs = self._docs[n:]
        return self

    def limit(self, n):
        self._docs = self._docs[:n]
        return self

    def __aiter__(self):
        self._iter = iter(self._docs)
        return self

    async def __anext__(self):
        try:
            return next(self._iter)
        except StopIteration:
            raise StopAsyncIteration


def _match_filter(doc, flt):
    for k, v in flt.items():
        if k == "$or":
            if not any(_match_filter(doc, sub) for sub in v):
                return False
            continue
        val = doc.get(k)
        if isinstance(v, dict):
            if "$in" in v and val not in v["$in"]:
                return False
            if "$gt" in v and not (val is not None and val > v["$gt"]):
                return False
            if "$gte" in v and not (val is not None and val >= v["$gte"]):
                return False
            if "$lte" in v and not (val is not None and val <= v["$lte"]):
                return False
        elif val != v:
            return False
    return True


class FakeCollection:
    def __init__(self):
        self.docs = []

    async def find_one(self, flt):
        for d in self.docs:
            if _match_filter(d, flt):
                return dict(d)
        return None

    def find(self, flt=None, _proj=None):
        flt = flt or {}
        return FakeCursor([dict(d) for d in self.docs if _match_filter(d, flt)])

    async def insert_one(self, doc):
        copy = dict(doc)
        copy.setdefault("_id", ObjectId())
        self.docs.append(copy)
        return type("Res", (), {"inserted_id": copy["_id"]})()

    async def insert_many(self, docs):
        ids = []
        for d in docs:
            res = await self.insert_one(d)
            ids.append(res.inserted_id)
        return type("Res", (), {"inserted_ids": ids})()

    async def update_one(self, flt, update, upsert=False):
        for d in self.docs:
            if _match_filter(d, flt):
                for k, v in (update.get("$set") or {}).items():
                    d[k] = v
                for k, v in (update.get("$pull") or {}).items():
                    if isinstance(d.get(k), list):
                        d[k] = [x for x in d[k] if x != v]
                for k in (update.get("$unset") or {}):
                    d.pop(k, None)
                return
        if upsert:
            new_doc = dict(flt)
            new_doc.update(update.get("$setOnInsert") or {})
            new_doc.update(update.get("$set") or {})
            new_doc.setdefault("_id", ObjectId())
            self.docs.append(new_doc)

    async def delete_one(self, flt):
        for i, d in enumerate(self.docs):
            if _match_filter(d, flt):
                self.docs.pop(i)
                return type("Res", (), {"deleted_count": 1})()
        return type("Res", (), {"deleted_count": 0})()

    async def delete_many(self, flt):
        before = len(self.docs)
        self.docs = [d for d in self.docs if not _match_filter(d, flt)]
        return type("Res", (), {"deleted_count": before - len(self.docs)})()

    async def count_documents(self, flt):
        return sum(1 for d in self.docs if _match_filter(d, flt))

    async def aggregate(self, pipeline):
        flt = pipeline[0]["$match"]
        counts = {}
        for d in self.docs:
            if _match_filter(d, flt):
                iid = d["interviewId"]
                counts[iid] = counts.get(iid, 0) + 1
        return FakeCursor([{"_id": k, "count": v} for k, v in counts.items()])


class FakeDB:
    def __init__(self):
        self.cols = {}

    def __getitem__(self, name):
        return self.cols.setdefault(name, FakeCollection())


def test_scoring_and_nosql_sanitization():
    assert get_performance_grade(92) == "Excellent"
    assert get_performance_grade(78) == "Very Good"
    assert get_performance_grade(64) == "Good"
    assert get_performance_grade(45) == "Needs Improvement"
    assert get_performance_grade(20) == "Requires Significant Practice"

    agg = calculate_interview_aggregate(
        questions=[
            {"_id": "q1", "questionType": "technical", "topic": "React"},
            {"_id": "q2", "questionType": "technical", "topic": "Node"},
            {"_id": "q3", "questionType": "coding", "topic": "Arrays"},
        ],
        answers=[
            {"questionId": "q1", "status": "submitted"},
            {"questionId": "q2", "status": "skipped"},
            {"questionId": "q3", "status": "submitted"},
        ],
        evaluations=[
            {"questionId": "q1", "overallScore": 80, "evaluationStatus": "completed"},
            {"questionId": "q3", "overallScore": None, "evaluationStatus": "failed"},
        ],
    )
    assert agg["reportStatus"] == "provisional"
    assert agg["overallScore"] == 40.0

    clean = strip_nosql_operators({"email": "a@b.com", "$gt": "", "nested": {"a.b": 1, "ok": 2}})
    assert "$gt" not in clean
    assert "a.b" not in clean["nested"]
    assert clean["nested"]["ok"] == 2


def test_unified_auth_interview_report_and_dashboard_flow():
    fake_db = FakeDB()
    client = TestClient(app)

    with (
        patch("app.routers.auth_router.get_db", return_value=fake_db),
        patch("app.routers.user_router.get_db", return_value=fake_db),
        patch("app.routers.interview_router.get_db", return_value=fake_db),
        patch("app.routers.analytics_router.get_db", return_value=fake_db),
        patch("app.utils.security.get_db", return_value=fake_db),
    ):
        reg_alice = client.post(
            "/api/auth/register",
            json={
                "fullName": "Alice Candidate",
                "email": "alice@example.com",
                "password": "Password123!",
                "confirmPassword": "Password123!",
            },
        )
        assert reg_alice.status_code == 201
        token_alice = reg_alice.json()["accessToken"]

        reg_bob = client.post(
            "/api/auth/register",
            json={
                "fullName": "Bob User",
                "email": "bob@example.com",
                "password": "Password123!",
                "confirmPassword": "Password123!",
            },
        )
        token_bob = reg_bob.json()["accessToken"]

        for bad_count in (1, 2, 4, 15, 20, 30):
            bad_res = client.post(
                "/api/interviews/create",
                headers={"Authorization": f"Bearer {token_alice}"},
                json={
                    "field": "Web Development",
                    "category": "Technical Interview",
                    "difficulty": "Mid Level",
                    "numberOfQuestions": bad_count,
                },
            )
            assert bad_res.status_code == 400
            assert bad_res.json()["error"]["code"] == "VALIDATION_ERROR"

        create_res = client.post(
            "/api/interviews/create",
            headers={"Authorization": f"Bearer {token_alice}"},
            json={
                "field": "Web Development",
                "category": "Technical Interview",
                "difficulty": "Mid Level",
                "numberOfQuestions": 3,
            },
        )
        assert create_res.status_code == 201
        iid = create_res.json()["interview"]["_id"]

        fake_questions = [
            GeneratedQuestionSchema(
                questionId="q1",
                questionText="Explain CORS preflight requests.",
                questionType="technical",
                topic="Web security",
                difficulty="Mid Level",
                expectedConcepts=["OPTIONS", "Headers"],
                expectedAnswer="Browsers issue an OPTIONS request...",
                evaluationRubric=["Mentions OPTIONS"],
                normalizedQuestion="cors preflight requests",
                questionFingerprint="fp-1",
            ),
            GeneratedQuestionSchema(
                questionId="q2",
                questionText="How does React reconciliation work?",
                questionType="conceptual",
                topic="React.js",
                difficulty="Mid Level",
                expectedConcepts=["Virtual DOM", "Keys"],
                expectedAnswer="React diffs virtual DOM trees...",
                evaluationRubric=["Virtual DOM"],
                normalizedQuestion="react reconciliation work",
                questionFingerprint="fp-2",
            ),
            GeneratedQuestionSchema(
                questionId="q3",
                questionText="How does HTTP caching with ETag work?",
                questionType="technical",
                topic="REST APIs",
                difficulty="Mid Level",
                expectedConcepts=["ETag", "304 Not Modified"],
                expectedAnswer="Servers validate ETag headers...",
                evaluationRubric=["Conditional requests"],
                normalizedQuestion="http caching etag work",
                questionFingerprint="fp-3",
            ),
        ]

        with patch(
            "app.routers.interview_router.generate_unique_questions",
            new=AsyncMock(return_value=fake_questions),
        ):
            gen_res = client.post(
                f"/api/interviews/{iid}/generate",
                headers={"Authorization": f"Bearer {token_alice}"},
            )
        assert gen_res.status_code == 200
        q_list = gen_res.json()["questions"]
        assert len(q_list) == 3
        assert "expectedAnswer" not in q_list[0]

        # Bob cannot view Alice's interview
        bob_get = client.get(
            f"/api/interviews/{iid}",
            headers={"Authorization": f"Bearer {token_bob}"},
        )
        assert bob_get.status_code == 404

        start_res = client.post(
            f"/api/interviews/{iid}/start",
            headers={"Authorization": f"Bearer {token_alice}"},
            json={"accessibilityMode": True},
        )
        assert start_res.status_code == 200

        fake_eval = EvaluationResponse(
            overallScore=87.0,
            parameterScores={"technicalAccuracy": 87.0},
            correctConcepts=["OPTIONS"],
            feedback="Solid explanation of CORS preflight.",
            suggestedImprovement="Mention Access-Control-Max-Age.",
            referenceAnswer="Browsers issue an OPTIONS request...",
            recommendedTopics=["Web security"],
        )
        with patch(
            "app.routers.interview_router.evaluate_verbal_or_text_answer",
            new=AsyncMock(return_value=fake_eval),
        ):
            ans_res = client.post(
                f"/api/interviews/{iid}/answer",
                headers={"Authorization": f"Bearer {token_alice}"},
                json={
                    "questionId": q_list[0]["_id"],
                    "finalAnswer": "Browsers send an OPTIONS preflight request.",
                    "answerMode": "text",
                    "answerDuration": 30,
                },
            )
        assert ans_res.status_code == 201
        assert ans_res.json()["evaluationStatus"] == "completed"

        skip_res = client.post(
            f"/api/interviews/{iid}/skip",
            headers={"Authorization": f"Bearer {token_alice}"},
            json={"questionId": q_list[1]["_id"], "answerDuration": 5},
        )
        assert skip_res.status_code == 200

        skip_res_2 = client.post(
            f"/api/interviews/{iid}/skip",
            headers={"Authorization": f"Bearer {token_alice}"},
            json={"questionId": q_list[2]["_id"], "answerDuration": 5},
        )
        assert skip_res_2.status_code == 200

        fake_rpt = GenerateReportResponse(
            strengths=["Good web security fundamentals"],
            weaknesses=["Skipped React & REST questions"],
            executiveFeedback="Strong on CORS; review React reconciliation.",
            improvementPlan={"weakTopics": ["React.js", "REST APIs"]},
        )
        with patch(
            "app.routers.interview_router.generate_interview_report",
            new=AsyncMock(return_value=fake_rpt),
        ):
            comp_res = client.post(
                f"/api/interviews/{iid}/complete",
                headers={"Authorization": f"Bearer {token_alice}"},
            )
        assert comp_res.status_code == 200
        assert comp_res.json()["report"]["overallScore"] == 29.0

        dash_res = client.get(
            "/api/dashboard/overview",
            headers={"Authorization": f"Bearer {token_alice}"},
        )
        assert dash_res.status_code == 200
        assert dash_res.json()["hasData"] is True
        assert dash_res.json()["summary"]["totalInterviewsCompleted"] == 1
        assert dash_res.json()["summary"]["averageScore"] == 29.0


def test_async_background_generation_and_quota_error_handling(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.user_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    from app.services.llm_provider import LLMQuotaExhaustedError

    client = TestClient(app)
    reg = client.post(
        "/api/auth/register",
        json={
            "fullName": "Java Candidate",
            "email": "java@example.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}

    create_res = client.post(
        "/api/interviews/create",
        headers=headers,
        json={
            "field": "Java Developer",
            "category": "Coding Interview",
            "difficulty": "Mid Level",
            "numberOfQuestions": 3,
        },
    )
    assert create_res.status_code == 201
    interview_doc = create_res.json()["interview"]
    assert interview_doc["generationStatus"] == "pending"
    iid = interview_doc["_id"]

    # Quota failure preserves interview and surfaces user-friendly message
    with patch(
        "app.routers.interview_router.generate_unique_questions",
        new=AsyncMock(side_effect=LLMQuotaExhaustedError("HTTP 429 RESOURCE_EXHAUSTED")),
    ):
        start_fail = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
        assert start_fail.status_code == 200

    import time as _t
    status_res = None
    for _ in range(20):
        status_res = client.get(f"/api/interviews/{iid}/generation-status", headers=headers)
        assert status_res.status_code == 200
        if status_res.json()["generationStatus"] == "failed":
            break
        _t.sleep(0.05)

    fail_data = status_res.json()
    assert fail_data["generationStatus"] == "failed"
    assert "usage limit" in fail_data["generationError"].lower()

    # Retry succeeds using same interview ID
    fake_coding_qs = [
        GeneratedQuestionSchema(
            questionId=f"cq{i}",
            questionText=f"Solve coding problem {i} in Java?",
            questionType="coding",
            topic="Algorithms",
            difficulty="Mid Level",
            expectedConcepts=["Optimal approach"],
            expectedAnswer="Use optimal data structure.",
            evaluationRubric=["Correctness"],
            normalizedQuestion=f"solve coding problem {i} in java",
            questionFingerprint=f"fp-java-{i}",
        )
        for i in range(1, 4)
    ]
    with patch(
        "app.routers.interview_router.generate_unique_questions",
        new=AsyncMock(return_value=fake_coding_qs),
    ):
        retry_res = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
        assert retry_res.status_code == 200
        done_res = None
        for _ in range(20):
            done_res = client.get(f"/api/interviews/{iid}/generation-status", headers=headers)
            if done_res.json()["generationStatus"] == "completed":
                break
            _t.sleep(0.05)

    assert done_res.json()["generationStatus"] == "completed"
    assert done_res.json()["questionsGenerated"] == 3


def test_active_coding_interview_hides_secrets_and_combines_driver_on_execute(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.user_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.code_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    from app.schemas.models import FunctionParameterSchema, FunctionSignatureSchema, TestCaseSchema
    from app.services.coding_harness import build_driver_templates, build_starter_templates

    sig = FunctionSignatureSchema(
        functionName="twoSum",
        parameters=[
            FunctionParameterSchema(name="nums", type="int[]"),
            FunctionParameterSchema(name="target", type="int"),
        ],
        returnType="int[]",
    )
    starters = build_starter_templates(sig, execution_mode="function")
    drivers = build_driver_templates(sig, execution_mode="function")
    ref_solution = (
        "import java.util.*; class Solution { public int[] twoSum(int[] nums, int target) { "
        "Map<Integer, Integer> m = new HashMap<>(); for (int i=0;i<nums.length;i++){ "
        "if (m.containsKey(target-nums[i])) return new int[]{m.get(target-nums[i]), i}; m.put(nums[i], i); } return new int[0]; } }"
    )

    coding_q = GeneratedQuestionSchema(
        questionId="q-two-sum",
        questionText="Return indices of the two numbers such that they add up to target.",
        questionType="coding",
        topic="Hashing",
        difficulty="Mid Level",
        problemTitle="Two Sum",
        executionMode="function",
        functionSignature=sig,
        suggestedLanguage="java",
        expectedTimeComplexity="O(n)",
        expectedSpaceComplexity="O(n)",
        referenceSolution=ref_solution,
        expectedConcepts=["HashMap complement"],
        expectedAnswer="Store seen elements in a HashMap.",
        evaluationRubric=["O(n) HashMap lookup"],
        sampleTestCases=[TestCaseSchema(input="[2,7,11,15]\n9", expectedOutput="[0,1]")],
        hiddenTestCases=[TestCaseSchema(input="[3,2,4]\n6", expectedOutput="[1,2]")],
        starterCode=starters,
        driverCode=drivers,
        normalizedQuestion="return indices two numbers add target",
        questionFingerprint="fp-two-sum",
    )

    client = TestClient(app)
    reg = client.post(
        "/api/auth/register",
        json={
            "fullName": "Security Tester",
            "email": "sectest@example.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    create_res = client.post(
        "/api/interviews/create",
        headers=headers,
        json={
            "field": "Java Developer",
            "category": "Coding Interview",
            "difficulty": "Mid Level",
            "numberOfQuestions": 3,
        },
    )
    iid = create_res.json()["interview"]["_id"]

    q_list_in = [coding_q] + [
        coding_q.model_copy(
            update={
                "questionId": f"q-extra-{i}",
                "questionText": f"Extra coding challenge {i}",
                "questionFingerprint": f"fp-extra-{i}",
            }
        )
        for i in range(2)
    ]

    with patch(
        "app.routers.interview_router.generate_unique_questions",
        new=AsyncMock(return_value=q_list_in),
    ):
        gen_res = client.post(f"/api/interviews/{iid}/generate", headers=headers)
    assert gen_res.status_code == 200
    active_q = gen_res.json()["questions"][0]

    # Active interview API MUST NEVER leak secrets or solution code
    for forbidden_field in (
        "referenceSolution",
        "expectedAnswer",
        "hiddenTestCases",
        "driverCode",
        "evaluationRubric",
        "expectedConcepts",
    ):
        assert forbidden_field not in active_q

    assert "HashMap" not in active_q["starterCode"]["java"]
    assert "Write your code here" in active_q["starterCode"]["java"]

    client.post(f"/api/interviews/{iid}/start", headers=headers, json={"accessibilityMode": True})
    curr_res = client.get(f"/api/interviews/{iid}/current-question", headers=headers)
    assert curr_res.status_code == 200
    curr_q = curr_res.json()["question"]
    assert "referenceSolution" not in curr_q
    assert "driverCode" not in curr_q
    assert "hiddenTestCases" not in curr_q

    # Run Code must combine candidate class Solution with hidden driver before Judge0
    captured_sources = []

    async def fake_execute(language: str, source_code: str, stdin: str = ""):
        captured_sources.append((language, source_code, stdin))
        return {
            "stdout": "[0,1]\n" if "[2,7,11,15]" in stdin else "[1,2]\n",
            "stderr": "",
            "compileOutput": "",
            "message": "",
            "statusId": 3,
            "statusDescription": "Accepted",
            "timeMs": 25,
            "memoryKb": 12000,
        }

    with patch("app.services.code_execution_service.execute_single_submission", side_effect=fake_execute):
        run_res = client.post(
            "/api/code/run",
            headers=headers,
            json={
                "interviewId": iid,
                "questionId": curr_q["_id"],
                "programmingLanguage": "java",
                "sourceCode": ref_solution,
            },
        )
    assert run_res.status_code == 200
    assert run_res.json()["testCasesPassed"] == 1
    assert len(captured_sources) == 1
    assert "public class Main" in captured_sources[0][1]
    assert "class Solution" in captured_sources[0][1]

    fake_eval = EvaluationResponse(
        overallScore=95.0,
        parameterScores={
            "testCaseCorrectness": 100.0,
            "algorithmEfficiency": 95.0,
            "codeQualityAndReadability": 90.0,
            "edgeCaseHandling": 90.0,
            "explanationOfApproach": 90.0,
        },
        correctConcepts=["HashMap complement"],
        feedback="Optimal O(n) solution.",
        suggestedImprovement="None.",
        referenceAnswer=ref_solution,
        recommendedTopics=[],
    )
    with (
        patch("app.services.code_execution_service.execute_single_submission", side_effect=fake_execute),
        patch("app.routers.code_router.evaluate_coding_answer", new=AsyncMock(return_value=fake_eval)),
    ):
        sub_res = client.post(
            "/api/code/submit",
            headers=headers,
            json={
                "interviewId": iid,
                "questionId": curr_q["_id"],
                "programmingLanguage": "java",
                "sourceCode": ref_solution,
                "explanation": "Use HashMap for O(n) lookup.",
                "answerDuration": 45,
            },
        )
    assert sub_res.status_code == 201
    assert sub_res.json()["submission"]["testCasesPassed"] == 2
    assert sub_res.json()["submission"]["totalTestCases"] == 2
    # Hidden test case expected outputs must not appear in submission response
    for tr in sub_res.json()["submission"]["testResults"]:
        assert "expectedOutput" not in tr

    # After interview completion, referenceSolution & expectedAnswer are revealed for report while driverCode stays hidden
    for rem_idx in (1, 2):
        rem_q = gen_res.json()["questions"][rem_idx]
        client.post(
            f"/api/interviews/{iid}/skip",
            headers=headers,
            json={"questionId": rem_q["_id"], "answerDuration": 5},
        )
    with patch(
        "app.routers.interview_router.generate_interview_report",
        new=AsyncMock(
            return_value=GenerateReportResponse(
                strengths=["Optimal Java solution"],
                weaknesses=[],
                executiveFeedback="Strong coding performance.",
                improvementPlan={"weakTopics": []},
            )
        ),
    ):
        client.post(f"/api/interviews/{iid}/complete", headers=headers)

    completed_res = client.get(f"/api/interviews/{iid}", headers=headers)
    assert completed_res.status_code == 200
    completed_q = completed_res.json()["questions"][0]
    assert "referenceSolution" in completed_q
    assert "expectedAnswer" in completed_q
    assert "driverCode" not in completed_q


def test_starter_unchanged_blocks_submit_but_allows_run_and_skip(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.user_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.code_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    from app.schemas.models import FunctionParameterSchema, FunctionSignatureSchema, TestCaseSchema
    from app.services.coding_harness import build_driver_templates, build_starter_templates

    sig = FunctionSignatureSchema(
        functionName="addTwo",
        parameters=[
            FunctionParameterSchema(name="a", type="int"),
            FunctionParameterSchema(name="b", type="int"),
        ],
        returnType="int",
    )
    starters = build_starter_templates(sig, "function")
    drivers = build_driver_templates(sig, "function")
    q = GeneratedQuestionSchema(
        questionId="q-add",
        questionText="Return sum of a and b.",
        questionType="coding",
        topic="Math",
        difficulty="Entry Level",
        problemTitle="Add Two",
        executionMode="function",
        functionSignature=sig,
        suggestedLanguage="java",
        referenceSolution="class Solution { public int addTwo(int a, int b) { return a + b; } }",
        expectedConcepts=["Addition"],
        expectedAnswer="Return a + b.",
        evaluationRubric=["Correct sum"],
        sampleTestCases=[TestCaseSchema(input="2\n3", expectedOutput="5")],
        hiddenTestCases=[TestCaseSchema(input="0\n0", expectedOutput="0")],
        starterCode=starters,
        driverCode=drivers,
        normalizedQuestion="return sum of a and b",
        questionFingerprint="fp-add-two",
    )

    client = TestClient(app)
    reg = client.post(
        "/api/auth/register",
        json={
            "fullName": "Stub Guard Tester",
            "email": "stubguard@example.com",
            "password": "Password123!",
            "confirmPassword": "Password123!",
        },
    )
    headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

    create_res = client.post(
        "/api/interviews/create",
        headers=headers,
        json={
            "field": "Java Developer",
            "category": "Coding Interview",
            "difficulty": "Entry Level",
            "numberOfQuestions": 3,
        },
    )
    iid = create_res.json()["interview"]["_id"]

    qs = [q] + [
        q.model_copy(
            update={
                "questionId": f"q-add-{i}",
                "questionText": f"Variant {i}",
                "questionFingerprint": f"fp-add-{i}",
            }
        )
        for i in range(2)
    ]
    with patch("app.routers.interview_router.generate_unique_questions", new=AsyncMock(return_value=qs)):
        gen_res = client.post(f"/api/interviews/{iid}/generate", headers=headers)
    q0 = gen_res.json()["questions"][0]
    client.post(f"/api/interviews/{iid}/start", headers=headers, json={"accessibilityMode": True})

    # Running unmodified starter code IS allowed
    async def fake_exec(language: str, source_code: str, stdin: str = ""):
        return {
            "stdout": "0\n",
            "stderr": "",
            "compileOutput": "",
            "message": "",
            "statusId": 3,
            "statusDescription": "Accepted",
            "timeMs": 15,
            "memoryKb": 10000,
        }

    with patch("app.services.code_execution_service.execute_single_submission", side_effect=fake_exec):
        run_res = client.post(
            "/api/code/run",
            headers=headers,
            json={
                "interviewId": iid,
                "questionId": q0["_id"],
                "programmingLanguage": "java",
                "sourceCode": starters["java"],
            },
        )
    assert run_res.status_code == 200

    # Submitting unmodified or comment-only starter code is blocked
    sub_unchanged = client.post(
        "/api/code/submit",
        headers=headers,
        json={
            "interviewId": iid,
            "questionId": q0["_id"],
            "programmingLanguage": "java",
            "sourceCode": starters["java"].replace("// Write your code here", "// edited comment only"),
        },
    )
    assert sub_unchanged.status_code == 400
    assert sub_unchanged.json()["error"]["code"] == "UNIMPLEMENTED_SOLUTION"
    assert "Please implement your solution before submitting." in sub_unchanged.json()["error"]["message"]

    # Skipping question still works cleanly
    skip_res = client.post(
        f"/api/interviews/{iid}/skip",
        headers=headers,
        json={"questionId": q0["_id"], "answerDuration": 10},
    )
    assert skip_res.status_code == 200


def test_background_generation_idempotent_on_duplicate_starts(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.user_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "fullName": "Idemp User",
                "email": "idemp@example.com",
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
        assert create_res.status_code == 201
        iid = create_res.json()["interview"]["_id"]

        import asyncio as _asyncio

        call_count = 0

        async def slow_gen(*args, **kwargs):
            nonlocal call_count
            call_count += 1
            on_stage = kwargs.get("on_stage")
            if on_stage:
                await on_stage("Generating personalized questions...")
            await _asyncio.sleep(0.08)
            if on_stage:
                await on_stage("Validating questions...")
            return [
                GeneratedQuestionSchema(
                    questionId=f"q-idemp-{i}",
                    questionText=f"Explain concept {i} cleanly?",
                    questionType="technical",
                    topic="APIs",
                    difficulty="Entry Level",
                    expectedConcepts=["Concept"],
                    expectedAnswer="Reference.",
                    evaluationRubric=["Accuracy"],
                    normalizedQuestion=f"explain concept {i} cleanly",
                    questionFingerprint=f"fp-idemp-{i}",
                )
                for i in range(1, 4)
            ]

        with patch("app.routers.interview_router.generate_unique_questions", side_effect=slow_gen):
            r1 = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
            r2 = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
            assert r1.status_code == 200, r1.text
            assert r2.status_code == 200, r2.text

            import time as _t
            status_data = None
            for _ in range(30):
                res = client.get(f"/api/interviews/{iid}/generation-status", headers=headers)
                status_data = res.json()
                if status_data["generationStatus"] == "completed":
                    break
                _t.sleep(0.05)

            r3 = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
            assert r3.status_code == 200

        assert call_count == 1
        assert status_data["generationStatus"] == "completed"
        assert status_data["generationMessage"] == "Your interview questions are ready."
        assert status_data["questionsGenerated"] == 3
        assert status_data["generationDurationSeconds"] is not None


def test_background_generation_cancel_stops_job_and_blocks_start(monkeypatch):
    fake_db = FakeDB()
    monkeypatch.setattr("app.routers.auth_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.user_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.routers.interview_router.get_db", lambda: fake_db)
    monkeypatch.setattr("app.utils.security.get_db", lambda: fake_db)

    with TestClient(app) as client:
        reg = client.post(
            "/api/auth/register",
            json={
                "fullName": "Cancel User",
                "email": "cancel@example.com",
                "password": "Password123!",
                "confirmPassword": "Password123!",
            },
        )
        headers = {"Authorization": f"Bearer {reg.json()['accessToken']}"}

        create_res = client.post(
            "/api/interviews/create",
            headers=headers,
            json={
                "field": "DSA",
                "category": "Technical Interview",
                "difficulty": "Mid Level",
                "numberOfQuestions": 5,
            },
        )
        iid = create_res.json()["interview"]["_id"]

        import asyncio as _asyncio

        async def very_slow_gen(*args, **kwargs):
            await _asyncio.sleep(2.0)
            return []

        with patch("app.routers.interview_router.generate_unique_questions", side_effect=very_slow_gen):
            start_res = client.post(f"/api/interviews/{iid}/generate-start", headers=headers)
            assert start_res.status_code == 200

            cancel_res = client.post(f"/api/interviews/{iid}/generate-cancel", headers=headers)
            assert cancel_res.status_code == 200
            assert cancel_res.json()["generationStatus"] == "cancelled"

            status_res = client.get(f"/api/interviews/{iid}/generation-status", headers=headers)
            assert status_res.status_code == 200
            assert status_res.json()["generationStatus"] == "cancelled"
            assert status_res.json()["questionsGenerated"] == 0

        blocked_start = client.post(
            f"/api/interviews/{iid}/start",
            headers=headers,
            json={"accessibilityMode": True},
        )
        assert blocked_start.status_code == 400
        assert blocked_start.json()["error"]["code"] == "INTERVIEW_CANCELLED"
