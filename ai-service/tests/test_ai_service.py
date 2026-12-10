import pytest
from fastapi.testclient import TestClient

from app.config.settings import settings
from app.main import app
from app.schemas.models import (
    AnalyzeCommunicationRequest,
    EvaluateAnswerRequest,
    EvaluateCodeRequest,
    GenerateQuestionsRequest,
)
from app.services.communication_service import analyze_speech_communication
from app.services.evaluation_service import (
    evaluate_coding_answer,
    evaluate_verbal_or_text_answer,
)
from app.services.llm_provider import BaseLLMProvider
from app.services.question_service import (
    UniqueQuestionGenerationError,
    generate_unique_questions,
)
from app.services.similarity_service import (
    check_duplicates_against_history,
    generate_question_fingerprint,
    normalize_question_text,
)
from app.utils.sanitizer import redact_pii


class MockLLMProvider(BaseLLMProvider):
    def __init__(self, responses):
        self.responses = list(responses)
        self.calls = 0

    async def generate_json(self, system_prompt: str, user_prompt: str, temperature: float = 0.4):
        idx = min(self.calls, len(self.responses) - 1)
        self.calls += 1
        return self.responses[idx]


def test_fingerprint_and_duplicate_detection():
    q1 = "Explain how HashMap works internally in Java?"
    q2 = "Can you explain how a HashMap works internally in Java"
    assert normalize_question_text(q1) == normalize_question_text(q2)
    assert generate_question_fingerprint(q1) == generate_question_fingerprint(q2)

    results = check_duplicates_against_history(
        candidate_questions=[
            "Can you explain how a HashMap works internally in Java?",
            "What is the difference between TCP and UDP protocols?",
        ],
        historical_questions=[q1],
    )
    assert results[0].isDuplicate is True
    assert results[1].isDuplicate is False


def test_pii_redaction():
    raw = "Jane Doe | jane.doe@example.com | +1 (555) 234-5678 | Java Spring Boot Developer"
    redacted = redact_pii(raw)
    assert "jane.doe@example.com" not in redacted
    assert "234-5678" not in redacted
    assert "Java Spring Boot Developer" in redacted


def test_communication_analysis_unavailable_when_empty():
    res = analyze_speech_communication(AnalyzeCommunicationRequest(transcript=""))
    assert res.available is False
    assert res.communicationScore is None


def test_communication_analysis_computes_metrics():
    res = analyze_speech_communication(
        AnalyzeCommunicationRequest(
            transcript="First I analyzed the database bottleneck, um, then I added composite indexes to speed up queries.",
            durationSeconds=12.0,
            longPauseCount=1,
        )
    )
    assert res.available is True
    assert res.fillerWordCount == 1
    assert res.wordsPerMinute is not None
    assert 0 <= res.communicationScore <= 100


@pytest.mark.asyncio
async def test_unique_question_generation_rejects_duplicates():
    mock_llm = MockLLMProvider(
        [
            {
                "questions": [
                    {
                        "questionText": "Explain React virtual DOM reconciliation",
                        "questionType": "technical",
                        "topic": "React.js",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Virtual DOM", "Diffing", "Keys"],
                        "expectedAnswer": "React builds a virtual DOM tree...",
                        "evaluationRubric": ["Mentions diffing", "Mentions keys"],
                    },
                    {
                        "questionText": "How does garbage collection work in Node.js V8?",
                        "questionType": "technical",
                        "topic": "Node.js",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Mark and sweep", "Generational GC"],
                        "expectedAnswer": "V8 uses generational garbage collection...",
                        "evaluationRubric": ["Generations", "Scavenger"],
                    },
                    {
                        "questionText": "Explain how CSS Grid auto-fit differs from auto-fill.",
                        "questionType": "technical",
                        "topic": "CSS",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Grid tracks", "Empty tracks"],
                        "expectedAnswer": "auto-fit collapses empty tracks...",
                        "evaluationRubric": ["Track collapsing"],
                    },
                ]
            },
            {
                "questions": [
                    {
                        "questionText": "Describe how CORS preflight requests operate in REST APIs",
                        "questionType": "technical",
                        "topic": "Web security",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["OPTIONS", "Access-Control-Allow-Origin"],
                        "expectedAnswer": "Browsers send an OPTIONS preflight...",
                        "evaluationRubric": ["OPTIONS method", "Headers"],
                    }
                ]
            },
        ]
    )

    req = GenerateQuestionsRequest(
        field="Web Development",
        category="Technical Interview",
        difficulty="Mid Level",
        numberOfQuestions=3,
        previousQuestions=[{"questionText": "Explain React virtual DOM reconciliation"}],
    )
    generated = await generate_unique_questions(req, llm=mock_llm)
    assert len(generated) == 3
    assert generated[0].topic == "Node.js"
    assert generated[1].topic == "CSS"
    assert generated[2].topic == "Web security"


@pytest.mark.asyncio
async def test_unique_question_generation_single_batch_and_validation():
    from pydantic import ValidationError

    for invalid_count in (1, 2, 4, 15, 20, 30):
        with pytest.raises(ValidationError):
            GenerateQuestionsRequest(
                field="Web Development",
                category="Technical Interview",
                difficulty="Mid Level",
                numberOfQuestions=invalid_count,
            )

    single_batch_llm = MockLLMProvider(
        [
            {
                "questions": [
                    {
                        "questionText": "Explain event delegation in the DOM",
                        "questionType": "technical",
                        "topic": "JavaScript",
                        "difficulty": "Entry Level",
                        "expectedConcepts": ["Bubbling", "target"],
                        "expectedAnswer": "Event delegation attaches a single listener...",
                        "evaluationRubric": ["Bubbling"],
                    },
                    {
                        "questionText": "Compare semantic HTML tags versus generic divs",
                        "questionType": "conceptual",
                        "topic": "HTML",
                        "difficulty": "Entry Level",
                        "expectedConcepts": ["Accessibility", "SEO"],
                        "expectedAnswer": "Semantic tags convey meaning...",
                        "evaluationRubric": ["Accessibility"],
                    },
                    {
                        "questionText": "What is the purpose of HTTP status code 201 vs 200?",
                        "questionType": "technical",
                        "topic": "REST APIs",
                        "difficulty": "Entry Level",
                        "expectedConcepts": ["Created", "OK"],
                        "expectedAnswer": "201 indicates resource creation...",
                        "evaluationRubric": ["Resource creation"],
                    },
                ]
            }
        ]
    )
    req = GenerateQuestionsRequest(
        field="Web Development",
        category="Technical Interview",
        difficulty="Entry Level",
        numberOfQuestions=3,
    )
    generated = await generate_unique_questions(req, llm=single_batch_llm)
    assert len(generated) == 3
    assert single_batch_llm.calls == 1


@pytest.mark.asyncio
async def test_unique_question_generation_raises_when_stuck_on_duplicates():
    dup_llm = MockLLMProvider(
        [
            {
                "questions": [
                    {
                        "questionText": "Explain React virtual DOM reconciliation",
                        "questionType": "technical",
                        "topic": "React.js",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Virtual DOM"],
                        "expectedAnswer": "React builds a virtual DOM...",
                        "evaluationRubric": ["Diffing"],
                    }
                ]
            }
        ]
    )
    req = GenerateQuestionsRequest(
        field="Web Development",
        category="Technical Interview",
        difficulty="Mid Level",
        numberOfQuestions=3,
        previousQuestions=[{"questionText": "Explain React virtual DOM reconciliation"}],
    )
    with pytest.raises(UniqueQuestionGenerationError):
        await generate_unique_questions(req, llm=dup_llm)


@pytest.mark.asyncio
async def test_weighted_technical_and_coding_evaluation():
    tech_llm = MockLLMProvider(
        [
            {
                "parameterScores": {
                    "technicalAccuracy": 80,
                    "conceptualUnderstanding": 80,
                    "completeness": 80,
                    "relevance": 80,
                    "clarityOfExplanation": 80,
                },
                "correctConcepts": ["REST statelessness"],
                "incorrectConcepts": [],
                "missingConcepts": ["Idempotency"],
                "strengths": ["Clear explanation"],
                "weaknesses": ["Missed idempotency"],
                "feedback": "Good explanation of REST principles.",
                "suggestedImprovement": "Mention idempotency for PUT/DELETE.",
                "recommendedTopics": ["REST APIs"],
            }
        ]
    )
    res = await evaluate_verbal_or_text_answer(
        EvaluateAnswerRequest(
            questionText="Explain RESTful API principles.",
            questionType="technical",
            topic="REST APIs",
            difficulty="Entry Level",
            expectedConcepts=["Statelessness", "Resources", "Idempotency"],
            referenceAnswer="REST relies on stateless communication...",
            evaluationRubric=["Statelessness"],
            candidateAnswer="REST is stateless and uses HTTP methods on resources.",
        ),
        llm=tech_llm,
    )
    assert res.overallScore == 80.0

    code_llm = MockLLMProvider(
        [
            {
                "parameterScores": {
                    "algorithmEfficiency": 90,
                    "codeQualityAndReadability": 80,
                    "edgeCaseHandling": 70,
                    "explanationOfApproach": 80,
                },
                "correctConcepts": ["Two pointers"],
                "incorrectConcepts": [],
                "missingConcepts": [],
                "strengths": ["O(n) time"],
                "weaknesses": [],
                "feedback": "Clean O(n) solution.",
                "suggestedImprovement": "Handle empty input explicitly.",
                "recommendedTopics": ["Strings"],
            }
        ]
    )
    # 2 of 4 test cases passed => testCaseCorrectness = 50.0 -> 0.5*50 + 0.2*90 + 0.1*80 + 0.1*70 + 0.1*80 = 66.0
    code_res = await evaluate_coding_answer(
        EvaluateCodeRequest(
            questionText="Check valid palindrome",
            topic="Strings",
            difficulty="Entry Level",
            programmingLanguage="python",
            sourceCode="def is_pal(s): return s == s[::-1]",
            testCasesPassed=2,
            totalTestCases=4,
            executionStatus="Wrong Answer",
        ),
        llm=code_llm,
    )
    assert code_res.parameterScores["testCaseCorrectness"] == 50.0
    assert code_res.overallScore == 66.0


def test_internal_secret_auth_enforced():
    client = TestClient(app)
    health = client.get("/health")
    assert health.status_code == 200

    unauth = client.post(
        "/ai/check-duplicates",
        json={"candidateQuestions": ["Test question?"], "historicalQuestions": []},
    )
    assert unauth.status_code == 401

    auth = client.post(
        "/ai/check-duplicates",
        headers={"X-Internal-Secret": settings.internal_service_secret},
        json={"candidateQuestions": ["Test question?"], "historicalQuestions": []},
    )
    assert auth.status_code == 200


@pytest.mark.asyncio
async def test_single_batch_coding_generation_preserves_java_without_js_io():
    mock_llm = MockLLMProvider(
        [
            {
                "questions": [
                    {
                        "questionText": "Given an integer array nums, return the maximum subarray sum.",
                        "questionType": "coding",
                        "topic": "Dynamic Programming",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Kadane algorithm", "O(n) time"],
                        "expectedAnswer": "Track running max and global max.",
                        "evaluationRubric": ["O(n) solution", "Handles negative numbers"],
                        "problemTitle": "Maximum Subarray",
                        "suggestedLanguage": "java",
                        "sampleTestCases": [{"input": "3\n-2 1 4", "expectedOutput": "5"}],
                        "hiddenTestCases": [
                            {"input": "1\n-5", "expectedOutput": "-5"},
                            {"input": "2\n1 2", "expectedOutput": "3"},
                            {"input": "3\n0 0 0", "expectedOutput": "0"},
                        ],
                        "starterCode": {
                            "java": "import java.util.*; public class Main { public static void main(String[] args) { System.out.println(0); } }"
                        },
                    },
                    {
                        "questionText": "Given a string s, check if brackets are balanced.",
                        "questionType": "coding",
                        "topic": "Stacks",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Stack"],
                        "expectedAnswer": "Use a stack to match pairs.",
                        "evaluationRubric": ["Stack usage"],
                        "problemTitle": "Valid Brackets",
                        "suggestedLanguage": "java",
                        "sampleTestCases": [{"input": "()[]", "expectedOutput": "true"}],
                        "hiddenTestCases": [
                            {"input": "(]", "expectedOutput": "false"},
                            {"input": "{[]}", "expectedOutput": "true"},
                            {"input": "(", "expectedOutput": "false"},
                        ],
                        "starterCode": {
                            "java": "import java.util.*; public class Main { public static void main(String[] args) { System.out.println(true); } }"
                        },
                    },
                    {
                        "questionText": "Find the first non-repeating character index in a string.",
                        "questionType": "coding",
                        "topic": "Hash Maps",
                        "difficulty": "Mid Level",
                        "expectedConcepts": ["Frequency map"],
                        "expectedAnswer": "Count frequencies then scan left to right.",
                        "evaluationRubric": ["O(n) scan"],
                        "problemTitle": "First Unique Character",
                        "suggestedLanguage": "java",
                        "sampleTestCases": [{"input": "leetcode", "expectedOutput": "0"}],
                        "hiddenTestCases": [
                            {"input": "aabb", "expectedOutput": "-1"},
                            {"input": "abc", "expectedOutput": "0"},
                            {"input": "aab", "expectedOutput": "2"},
                        ],
                        "starterCode": {
                            "java": "import java.util.*; public class Main { public static void main(String[] args) { System.out.println(0); } }"
                        },
                    },
                ]
            }
        ]
    )
    qs = await generate_unique_questions(
        GenerateQuestionsRequest(
            field="Java Developer",
            category="Coding Interview",
            difficulty="Mid Level",
            numberOfQuestions=3,
        ),
        llm=mock_llm,
    )
    assert len(qs) == 3
    assert mock_llm.calls == 1
    assert "java" in qs[0].starterCode
    assert "python" in qs[0].starterCode


@pytest.mark.asyncio
async def test_leetcode_starter_never_leaks_solution_and_builds_hidden_drivers():
    from app.services.coding_harness import (
        build_driver_templates,
        build_starter_templates,
        combine_candidate_code_with_driver,
        contains_solution_logic,
    )
    from app.schemas.models import FunctionParameterSchema, FunctionSignatureSchema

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

    assert set(starters.keys()) == {"java", "python", "javascript", "cpp", "c"}
    assert set(drivers.keys()) == {"java", "python", "javascript", "cpp", "c"}

    for lang, code in starters.items():
        assert "Write your code here" in code
        assert "twoSum" in code
        assert not contains_solution_logic(code, "twoSum"), f"{lang} starter leaked logic!"

    assert "HashMap" not in starters["java"]
    assert "class Solution" in starters["java"]
    assert "public int[] twoSum(int[] nums, int target)" in starters["java"]
    assert "return new int[0];" in starters["java"]

    leaked_java = (
        "import java.util.*; class Solution { public int[] twoSum(int[] nums, int target) { "
        "Map<Integer, Integer> map = new HashMap<>(); for (int i = 0; i < nums.length; i++) {} return new int[0]; } }"
    )
    assert contains_solution_logic(leaked_java, "twoSum") is True

    combined_java = combine_candidate_code_with_driver(
        language="java",
        candidate_code=leaked_java,
        driver_code=drivers["java"],
        execution_mode="function",
    )
    assert "public class Main" in combined_java
    assert "class Solution" in combined_java

    # Even if AI puts solution code inside starterCode, generate_unique_questions replaces it cleanly
    leaky_llm = MockLLMProvider(
        [
            {
                "questions": [
                    {
                        "questionText": "Given an integer array nums and target, return two indices adding to target.",
                        "questionType": "coding",
                        "topic": "Hashing",
                        "difficulty": "Mid Level",
                        "problemTitle": "Two Sum",
                        "executionMode": "function",
                        "functionSignature": {
                            "functionName": "twoSum",
                            "parameters": [
                                {"name": "nums", "type": "int[]"},
                                {"name": "target", "type": "int"},
                            ],
                            "returnType": "int[]",
                        },
                        "suggestedLanguage": "java",
                        "expectedTimeComplexity": "O(n)",
                        "expectedSpaceComplexity": "O(n)",
                        "referenceSolution": leaked_java,
                        "expectedConcepts": ["HashMap lookup"],
                        "expectedAnswer": "Use a HashMap for O(n) complement lookup.",
                        "evaluationRubric": ["O(n) time"],
                        "sampleTestCases": [{"input": "[2,7,11,15]\n9", "expectedOutput": "[0,1]"}],
                        "hiddenTestCases": [
                            {"input": "[3,2,4]\n6", "expectedOutput": "[1,2]"},
                            {"input": "[3,3]\n6", "expectedOutput": "[0,1]"},
                            {"input": "[1,5,3]\n8", "expectedOutput": "[1,2]"},
                        ],
                        "starterCode": {"java": leaked_java},
                    }
                ]
            }
        ]
    )

    from app.services.question_service import _coerce_question

    coerced = _coerce_question(leaky_llm.responses[0]["questions"][0], "Mid Level", "Java Developer")
    assert "HashMap" not in coerced.starterCode["java"]
    assert "for (" not in coerced.starterCode["java"]
    assert "Write your code here" in coerced.starterCode["java"]
    assert "HashMap" in coerced.referenceSolution
    assert "public class Main" in coerced.driverCode["java"]


def test_starter_implementation_detection_and_simple_solutions():
    from app.services.coding_harness import (
        build_starter_templates,
        is_meaningful_implementation,
    )
    from app.schemas.models import FunctionParameterSchema, FunctionSignatureSchema

    sig = FunctionSignatureSchema(
        functionName="addNumbers",
        parameters=[
            FunctionParameterSchema(name="a", type="int"),
            FunctionParameterSchema(name="b", type="int"),
        ],
        returnType="int",
    )
    starters = build_starter_templates(sig, "function")

    # Unmodified starter rejected
    assert is_meaningful_implementation(starters["java"], starters["java"], "java") is False
    assert is_meaningful_implementation(starters["python"], starters["python"], "python") is False

    # Whitespace/formatting & comment-only changes still rejected
    java_comment_edit = starters["java"].replace(
        "// Write your code here",
        "/* thinking about edge cases */\n        // still unchanged",
    ).replace("\n\n", "\n   \n\n")
    assert is_meaningful_implementation(java_comment_edit, starters["java"], "java") is False

    py_comment_edit = starters["python"].replace(
        "# Write your code here",
        "# candidate comment only\n        # another line",
    )
    assert is_meaningful_implementation(py_comment_edit, starters["python"], "python") is False

    # Hollow empty body rejected
    assert (
        is_meaningful_implementation(
            "import java.util.*; class Solution { public int addNumbers(int a, int b) { } }",
            starters["java"],
            "java",
        )
        is False
    )

    # Legitimate simple 1-line solutions are allowed!
    simple_java = "import java.util.*; class Solution { public int addNumbers(int a, int b) { return a + b; } }"
    simple_py = "from typing import List, Optional, Any\n\nclass Solution:\n    def addNumbers(self, a: int, b: int) -> int:\n        return a + b\n"
    assert is_meaningful_implementation(simple_java, starters["java"], "java") is True
    assert is_meaningful_implementation(simple_py, starters["python"], "python") is True
