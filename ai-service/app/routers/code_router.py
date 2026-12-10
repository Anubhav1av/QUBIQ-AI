from datetime import datetime, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field

from app.config.database import get_db
from app.schemas.models import EvaluateCodeRequest
from app.services.code_execution_service import (
    execute_single_submission,
    run_against_test_cases,
)
from app.services.coding_harness import (
    combine_candidate_code_with_driver,
    is_meaningful_implementation,
)
from app.services.evaluation_service import evaluate_coding_answer
from app.services.llm_provider import _sanitize_error_text
from app.services.question_service import DEFAULT_STARTER_CODE
from app.utils.sanitizer import sanitize_untrusted_text
from app.utils.security import ApiError, parse_object_id, require_auth, serialize_doc

router = APIRouter(prefix="/api/code", tags=["Coding"], dependencies=[Depends(require_auth)])


class CodeRunBody(BaseModel):
    interviewId: str
    questionId: str
    programmingLanguage: Literal["java", "python", "c", "cpp", "javascript"]
    sourceCode: str = Field(min_length=1)
    customInput: Optional[str] = None


class CodeSubmitBody(BaseModel):
    interviewId: str
    questionId: str
    programmingLanguage: Literal["java", "python", "c", "cpp", "javascript"]
    sourceCode: str = Field(min_length=1)
    explanation: Optional[str] = ""
    answerDuration: Optional[float] = 0


@router.post("/run")
async def run_code(body: CodeRunBody, user=Depends(require_auth)):
    iid = parse_object_id(body.interviewId, "interviewId")
    qid = parse_object_id(body.questionId, "questionId")
    db = get_db()

    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
    question = await db["questions"].find_one({"_id": qid, "interviewId": iid})
    if not question:
        raise ApiError("Question not found.", 404, "QUESTION_NOT_FOUND")

    driver_map = question.get("driverCode") or {}
    combined_source = combine_candidate_code_with_driver(
        language=body.programmingLanguage,
        candidate_code=body.sourceCode,
        driver_code=driver_map.get(body.programmingLanguage),
        execution_mode=question.get("executionMode", "function"),
    )

    if isinstance(body.customInput, str) and len(body.customInput) > 0:
        exec_res = await execute_single_submission(
            language=body.programmingLanguage,
            source_code=combined_source,
            stdin=body.customInput,
        )
        return {"success": True, "mode": "custom", "execution": exec_res}

    sample_cases = question.get("sampleTestCases") or []
    if not sample_cases:
        exec_res = await execute_single_submission(
            language=body.programmingLanguage,
            source_code=combined_source,
            stdin="",
        )
        return {"success": True, "mode": "single", "execution": exec_res}

    batch = await run_against_test_cases(
        language=body.programmingLanguage,
        source_code=combined_source,
        test_cases=sample_cases,
    )
    return {"success": True, "mode": "sample", **batch}


@router.post("/submit", status_code=status.HTTP_201_CREATED)
async def submit_code(body: CodeSubmitBody, user=Depends(require_auth)):
    iid = parse_object_id(body.interviewId, "interviewId")
    qid = parse_object_id(body.questionId, "questionId")
    db = get_db()

    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
    if interview.get("status") == "completed":
        raise ApiError("Interview is already completed.", 400, "ALREADY_COMPLETED")

    question = await db["questions"].find_one({"_id": qid, "interviewId": iid})
    if not question:
        raise ApiError("Question not found.", 404, "QUESTION_NOT_FOUND")

    existing_ans = await db["answers"].find_one({"interviewId": iid, "questionId": qid})
    if existing_ans:
        raise ApiError(
            "A submission has already been recorded for this question.", 409, "DUPLICATE_SUBMISSION"
        )

    starter_code = (question.get("starterCode") or {}).get(body.programmingLanguage, "")
    default_starter = DEFAULT_STARTER_CODE.get(body.programmingLanguage, "")
    if not is_meaningful_implementation(
        candidate_code=body.sourceCode,
        starter_code=starter_code,
        language=body.programmingLanguage,
        default_starter=default_starter,
    ):
        raise ApiError(
            "Please implement your solution before submitting.",
            400,
            "UNIMPLEMENTED_SOLUTION",
        )

    driver_map = question.get("driverCode") or {}
    combined_source = combine_candidate_code_with_driver(
        language=body.programmingLanguage,
        candidate_code=body.sourceCode,
        driver_code=driver_map.get(body.programmingLanguage),
        execution_mode=question.get("executionMode", "function"),
    )

    all_cases = (question.get("sampleTestCases") or []) + (question.get("hiddenTestCases") or [])
    if all_cases:
        exec_summary = await run_against_test_cases(
            language=body.programmingLanguage,
            source_code=combined_source,
            test_cases=all_cases,
        )
    else:
        single = await execute_single_submission(
            language=body.programmingLanguage,
            source_code=combined_source,
            stdin="",
        )
        exec_summary = {
            "testCasesPassed": 1 if single["statusId"] == 3 else 0,
            "totalTestCases": 1,
            "executionStatus": single["statusDescription"],
            "executionTime": single["timeMs"],
            "memoryUsage": single["memoryKb"],
            "stderr": single["compileOutput"] or single["stderr"],
            "results": [
                {
                    "index": 1,
                    "passed": single["statusId"] == 3,
                    "status": single["statusDescription"],
                    "actualOutput": single["stdout"],
                    "stderr": single["stderr"],
                }
            ],
        }

    now = datetime.now(timezone.utc)
    clean_explanation = sanitize_untrusted_text(body.explanation or "", max_length=6000)

    sub_doc = {
        "userId": user["_id"],
        "interviewId": iid,
        "questionId": qid,
        "programmingLanguage": body.programmingLanguage,
        "sourceCode": body.sourceCode,
        "explanation": clean_explanation,
        "testCasesPassed": exec_summary["testCasesPassed"],
        "totalTestCases": exec_summary["totalTestCases"],
        "testResults": exec_summary["results"],
        "executionTime": exec_summary["executionTime"],
        "memoryUsage": exec_summary["memoryUsage"],
        "executionStatus": exec_summary["executionStatus"],
        "stderr": exec_summary["stderr"] or "",
        "submittedAt": now,
        "createdAt": now,
        "updatedAt": now,
    }
    sub_res = await db["codingsubmissions"].insert_one(sub_doc)
    sub_doc["_id"] = sub_res.inserted_id

    ans_doc = {
        "userId": user["_id"],
        "interviewId": iid,
        "questionId": qid,
        "originalTranscript": clean_explanation,
        "finalAnswer": clean_explanation or f"[Submitted {body.programmingLanguage} code]",
        "answerMode": "coding",
        "answerDuration": float(body.answerDuration or 0),
        "submittedAt": now,
        "status": "submitted",
        "createdAt": now,
        "updatedAt": now,
    }
    ans_res = await db["answers"].insert_one(ans_doc)

    reference_solution = (
        question.get("referenceSolution")
        or question.get("expectedAnswer")
        or ""
    )
    eval_doc = {
        "interviewId": iid,
        "questionId": qid,
        "answerId": ans_res.inserted_id,
        "codingSubmissionId": sub_res.inserted_id,
        "referenceAnswer": reference_solution,
        "createdAt": now,
        "updatedAt": now,
    }
    try:
        ev = await evaluate_coding_answer(
            EvaluateCodeRequest(
                questionText=question["questionText"],
                problemTitle=question.get("problemTitle"),
                topic=question["topic"],
                difficulty=question["difficulty"],
                constraints=question.get("constraints", []),
                expectedConcepts=question.get("expectedConcepts", []),
                referenceAnswer=reference_solution,
                programmingLanguage=body.programmingLanguage,
                sourceCode=body.sourceCode,
                explanation=clean_explanation,
                testCasesPassed=exec_summary["testCasesPassed"],
                totalTestCases=exec_summary["totalTestCases"],
                executionStatus=exec_summary["executionStatus"],
                executionTimeMs=exec_summary["executionTime"],
                memoryKb=exec_summary["memoryUsage"],
                stderr=exec_summary["stderr"] or "",
            )
        )
        eval_doc.update(
            {
                "parameterScores": ev.parameterScores,
                "overallScore": ev.overallScore,
                "correctConcepts": ev.correctConcepts,
                "incorrectConcepts": ev.incorrectConcepts,
                "missingConcepts": ev.missingConcepts,
                "strengths": ev.strengths,
                "weaknesses": ev.weaknesses,
                "feedback": ev.feedback,
                "suggestedImprovement": ev.suggestedImprovement,
                "recommendedTopics": ev.recommendedTopics,
                "evaluationStatus": "completed",
                "aiProvider": ev.aiProvider,
                "aiModel": ev.aiModel,
                "errorMessage": "",
                "evaluatedAt": datetime.now(timezone.utc),
            }
        )
    except Exception as exc:
        eval_doc.update(
            {
                "parameterScores": {},
                "overallScore": None,
                "evaluationStatus": "pending",
                "errorMessage": _sanitize_error_text(exc),
                "evaluatedAt": None,
            }
        )

    await db["evaluations"].insert_one(eval_doc)

    next_idx = interview.get("currentQuestionIndex", 0)
    if question["order"] >= next_idx:
        next_idx = min(interview["numberOfQuestions"], question["order"] + 1)
        await db["interviews"].update_one(
            {"_id": iid},
            {"$set": {"currentQuestionIndex": next_idx, "updatedAt": datetime.now(timezone.utc)}},
        )

    safe_sub = serialize_doc(sub_doc)
    safe_sub["testResults"] = [
        {
            "index": r.get("index"),
            "passed": r.get("passed"),
            "status": r.get("status"),
            "timeMs": r.get("timeMs"),
            "memoryKb": r.get("memoryKb"),
        }
        for r in (sub_doc.get("testResults") or [])
    ]

    return {
        "success": True,
        "submission": safe_sub,
        "evaluationStatus": eval_doc["evaluationStatus"],
        "nextQuestionIndex": next_idx,
    }


@router.get("/submissions/{submission_id}")
async def get_submission(submission_id: str, user=Depends(require_auth)):
    sid = parse_object_id(submission_id, "submission ID")
    db = get_db()
    sub = await db["codingsubmissions"].find_one({"_id": sid, "userId": user["_id"]})
    if not sub:
        raise ApiError("Coding submission not found.", 404, "SUBMISSION_NOT_FOUND")
    return {"success": True, "submission": serialize_doc(sub)}
