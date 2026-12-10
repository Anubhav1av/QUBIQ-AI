import asyncio
import logging
import re
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional, Tuple

from bson import ObjectId
from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field

from app.config.database import get_db
from app.schemas.models import (
    EvaluateAnswerRequest,
    GenerateQuestionsRequest,
    GenerateReportRequest,
    QuestionHistoryItem,
)
from app.services.evaluation_service import evaluate_verbal_or_text_answer
from app.services.llm_provider import (
    LLMConfigurationError,
    LLMInvocationError,
    LLMQuotaExhaustedError,
    LLMTimeoutError,
    _sanitize_error_text,
)
from app.services.question_service import (
    UniqueQuestionGenerationError,
    generate_unique_questions,
)
from app.services.report_service import generate_interview_report
from app.utils.sanitizer import sanitize_untrusted_text
from app.utils.scoring import calculate_interview_aggregate
from app.utils.security import (
    ApiError,
    parse_iso_date,
    parse_object_id,
    require_auth,
    sanitize_question_for_candidate,
    serialize_doc,
)

router = APIRouter(prefix="/api/interviews", tags=["Interviews"], dependencies=[Depends(require_auth)])
logger = logging.getLogger(__name__)
_GENERATION_TASKS: Dict[str, asyncio.Task] = {}
_GENERATION_LOCKS: Dict[str, asyncio.Lock] = {}

VALID_CATEGORIES = {
    "Technical Interview",
    "Coding Interview",
    "HR and Behavioral Interview",
    "Resume-Based Interview",
    "Mixed Interview",
}
VALID_DIFFICULTIES = {"Entry Level", "Mid Level", "High Level"}


class CreateInterviewBody(BaseModel):
    field: str = Field(min_length=2, max_length=120)
    category: Literal[
        "Technical Interview",
        "Coding Interview",
        "HR and Behavioral Interview",
        "Resume-Based Interview",
        "Mixed Interview",
    ]
    difficulty: Literal["Entry Level", "Mid Level", "High Level"]
    numberOfQuestions: Literal[3, 5, 10] = 5
    resumeId: Optional[str] = None


class StartInterviewBody(BaseModel):
    accessibilityMode: bool = False


class SubmitAnswerBody(BaseModel):
    questionId: str
    originalTranscript: Optional[str] = ""
    finalAnswer: str
    answerMode: Optional[str] = "text"
    answerDuration: Optional[float] = 0
    speechMetrics: Optional[Dict[str, Any]] = None


class SkipQuestionBody(BaseModel):
    questionId: str
    answerDuration: Optional[float] = 0


async def _get_user_weak_topics(user_id: ObjectId) -> List[str]:
    db = get_db()
    cursor = db["performancereports"].find({"userId": user_id}).sort("generatedAt", -1).limit(5)
    topic_totals: Dict[str, List[float]] = {}
    async for rpt in cursor:
        for topic, score in (rpt.get("topicWiseScores") or {}).items():
            if isinstance(score, (int, float)):
                topic_totals.setdefault(topic, []).append(float(score))
    weak = [
        topic
        for topic, scores in topic_totals.items()
        if scores and (sum(scores) / len(scores)) < 72.0
    ]
    return weak[:6]


@router.post("/create", status_code=status.HTTP_201_CREATED)
async def create_interview(body: CreateInterviewBody, user=Depends(require_auth)):
    db = get_db()
    resume_oid = None
    if body.resumeId:
        resume_oid = parse_object_id(body.resumeId, "resumeId")
        resume = await db["resumes"].find_one({"_id": resume_oid, "userId": user["_id"]})
        if not resume:
            raise ApiError("Selected resume was not found.", 404, "RESUME_NOT_FOUND")

    if (
        body.category == "Resume-Based Interview"
        and resume_oid is None
        and not (user.get("skills") or [])
    ):
        raise ApiError(
            "Resume-Based Interview requires an uploaded resume or skills in your profile.",
            400,
            "RESUME_REQUIRED",
        )

    now = datetime.now(timezone.utc)
    doc = {
        "userId": user["_id"],
        "resumeId": resume_oid,
        "field": sanitize_untrusted_text(body.field, max_length=120),
        "category": body.category,
        "difficulty": body.difficulty,
        "numberOfQuestions": int(body.numberOfQuestions),
        "currentQuestionIndex": 0,
        "status": "configured",
        "generationStatus": "pending",
        "generationError": "",
        "generationMessage": "Preparing your personalized interview...",
        "accessibilityMode": False,
        "startTime": None,
        "endTime": None,
        "duration": 0,
        "overallScore": None,
        "performanceGrade": "",
        "createdAt": now,
        "updatedAt": now,
    }
    res = await db["interviews"].insert_one(doc)
    doc["_id"] = res.inserted_id
    return {"success": True, "interview": serialize_doc(doc)}


@router.get("/history")
async def get_history(
    field: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    fromDate: Optional[str] = Query(default=None),
    toDate: Optional[str] = Query(default=None),
    sortBy: str = Query(default="recent"),
    page: int = Query(default=1, ge=1),
    limit: int = Query(default=15, ge=1, le=50),
    user=Depends(require_auth),
):
    db = get_db()
    flt: Dict[str, Any] = {"userId": user["_id"]}
    if field and field != "all":
        flt["field"] = field
    if difficulty and difficulty != "all":
        flt["difficulty"] = difficulty
    if category and category != "all":
        flt["category"] = category
    if fromDate or toDate:
        date_range: Dict[str, Any] = {}
        if fromDate:
            date_range["$gte"] = parse_iso_date(fromDate, end_of_day=False)
        if toDate:
            date_range["$lte"] = parse_iso_date(toDate, end_of_day=True)
        flt["createdAt"] = date_range
    if search:
        escaped = re.escape(search.strip())
        flt["$or"] = [
            {"field": {"$regex": escaped, "$options": "i"}},
            {"category": {"$regex": escaped, "$options": "i"}},
            {"difficulty": {"$regex": escaped, "$options": "i"}},
        ]

    if sortBy == "score_desc":
        sort_spec = [("overallScore", -1), ("createdAt", -1)]
    elif sortBy == "score_asc":
        sort_spec = [("overallScore", 1), ("createdAt", -1)]
    else:
        sort_spec = [("createdAt", -1)]

    total = await db["interviews"].count_documents(flt)
    cursor = (
        db["interviews"]
        .find(flt)
        .sort(sort_spec)
        .skip((page - 1) * limit)
        .limit(limit)
    )
    interviews = [doc async for doc in cursor]
    interview_ids = [i["_id"] for i in interviews]

    count_map: Dict[str, int] = {}
    if interview_ids:
        agg_cursor = await db["answers"].aggregate(
            [
                {"$match": {"interviewId": {"$in": interview_ids}, "status": "submitted"}},
                {"$group": {"_id": "$interviewId", "count": {"$sum": 1}}},
            ]
        )
        async for row in agg_cursor:
            count_map[str(row["_id"])] = row["count"]

    items = []
    for doc in interviews:
        item = serialize_doc(doc)
        item["questionsAttempted"] = count_map.get(str(doc["_id"]), 0)
        items.append(item)

    import math
    return {
        "success": True,
        "interviews": items,
        "pagination": {
            "total": total,
            "page": page,
            "limit": limit,
            "pages": math.ceil(total / limit) if limit else 1,
        },
    }


def _map_generation_error(exc: Exception) -> Tuple[int, str, str]:
    if isinstance(exc, LLMConfigurationError):
        return 503, "AI_SERVICE_UNCONFIGURED", str(exc)
    if isinstance(exc, UniqueQuestionGenerationError):
        return 422, "QUESTION_GENERATION_CONFLICT", str(exc)
    if isinstance(exc, LLMQuotaExhaustedError):
        return (
            429,
            "AI_QUOTA_EXHAUSTED",
            "The AI service has reached its usage limit. Please try again after the quota resets.",
        )
    if isinstance(exc, LLMTimeoutError):
        return (
            504,
            "AI_GENERATION_TIMEOUT",
            "Question generation is taking longer than expected.",
        )
    msg_lower = str(exc).lower()
    if "429" in msg_lower or "quota" in msg_lower or "resource_exhausted" in msg_lower:
        return (
            429,
            "AI_QUOTA_EXHAUSTED",
            "The AI service has reached its usage limit. Please try again after the quota resets.",
        )
    if "timeout" in msg_lower or "timed out" in msg_lower:
        return (
            504,
            "AI_GENERATION_TIMEOUT",
            "Question generation is taking longer than expected.",
        )
    return 502, "AI_SERVICE_ERROR", "Unable to connect to the AI service. Please retry."


async def _generate_and_save_questions(interview: dict, user: dict) -> List[dict]:
    db = get_db()
    iid = interview["_id"]
    existing = [doc async for doc in db["questions"].find({"interviewId": iid}).sort("order", 1)]
    if len(existing) == interview["numberOfQuestions"]:
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "generationStatus": "completed",
                    "generationError": "",
                    "status": "ready" if interview.get("status") == "configured" else interview.get("status", "ready"),
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
        )
        return existing

    if existing:
        await db["questions"].delete_many({"interviewId": iid})

    history_cursor = db["questionhistories"].find({"userId": user["_id"]}).sort("askedAt", -1).limit(25)
    history_items = [
        QuestionHistoryItem(
            questionText=h["questionText"],
            normalizedQuestion=h.get("normalizedQuestion"),
            questionFingerprint=h.get("questionFingerprint"),
            topic=h.get("topic"),
        )
        async for h in history_cursor
    ]

    weak_topics = await _get_user_weak_topics(user["_id"])
    resume = None
    if interview.get("resumeId"):
        resume = await db["resumes"].find_one({"_id": interview["resumeId"]})

    resume_summary = (
        {
            "extractedSkills": resume.get("extractedSkills", []),
            "programmingLanguages": resume.get("programmingLanguages", []),
            "projects": resume.get("projects", []),
            "experience": resume.get("experience", []),
            "internships": resume.get("internships", []),
            "certifications": resume.get("certifications", []),
            "education": resume.get("education", []),
        }
        if resume
        else None
    )
    candidate_skills = list(
        dict.fromkeys((user.get("skills") or []) + ((resume or {}).get("extractedSkills") or []))
    )

    async def _on_stage(stage_msg: str) -> None:
        current_doc = await db["interviews"].find_one({"_id": iid})
        if not current_doc or current_doc.get("generationStatus") == "cancelled" or current_doc.get("status") == "cancelled":
            raise asyncio.CancelledError("Interview generation cancelled")
        await db["interviews"].update_one(
            {"_id": iid},
            {"$set": {"generationMessage": stage_msg, "updatedAt": datetime.now(timezone.utc)}},
        )

    generated = await generate_unique_questions(
        GenerateQuestionsRequest(
            field=interview["field"],
            category=interview["category"],
            difficulty=interview["difficulty"],
            numberOfQuestions=interview["numberOfQuestions"],
            candidateSkills=candidate_skills,
            resumeSummary=resume_summary,
            weakTopics=weak_topics,
            previousQuestions=history_items,
        ),
        verify_execution=True,
        on_stage=_on_stage,
    )

    if len(generated) != interview["numberOfQuestions"]:
        raise LLMInvocationError(
            f"Expected {interview['numberOfQuestions']} questions but AI returned {len(generated)}."
        )

    latest_interview = await db["interviews"].find_one({"_id": iid})
    if not latest_interview or latest_interview.get("generationStatus") == "cancelled" or latest_interview.get("status") == "cancelled":
        raise asyncio.CancelledError("Interview generation cancelled")

    now = datetime.now(timezone.utc)
    gen_started = latest_interview.get("generationStartedAt")
    if isinstance(gen_started, datetime) and gen_started.tzinfo is None:
        gen_started = gen_started.replace(tzinfo=timezone.utc)
    gen_duration_sec = round((now - gen_started).total_seconds(), 2) if isinstance(gen_started, datetime) else None
    q_docs = []
    for idx, q in enumerate(generated):
        q_docs.append(
            {
                "interviewId": iid,
                "questionText": q.questionText,
                "questionType": q.questionType,
                "topic": q.topic,
                "difficulty": q.difficulty,
                "expectedAnswer": q.expectedAnswer,
                "expectedConcepts": q.expectedConcepts,
                "evaluationRubric": q.evaluationRubric,
                "questionFingerprint": q.questionFingerprint,
                "maxMarks": q.maxMarks,
                "suggestedTimeSeconds": q.suggestedTimeSeconds,
                "problemTitle": q.problemTitle or "",
                "inputFormat": q.inputFormat or "",
                "outputFormat": q.outputFormat or "",
                "constraints": q.constraints,
                "suggestedLanguage": q.suggestedLanguage or "python",
                "executionMode": q.executionMode,
                "functionSignature": q.functionSignature.model_dump() if q.functionSignature else None,
                "expectedTimeComplexity": q.expectedTimeComplexity,
                "expectedSpaceComplexity": q.expectedSpaceComplexity,
                "referenceSolution": q.referenceSolution,
                "sampleTestCases": [tc.model_dump() for tc in q.sampleTestCases],
                "hiddenTestCases": [tc.model_dump() for tc in q.hiddenTestCases],
                "starterCode": q.starterCode,
                "driverCode": q.driverCode,
                "aiProvider": q.aiProvider,
                "aiModel": q.aiModel,
                "order": idx,
                "createdAt": now,
                "updatedAt": now,
            }
        )

    ins_res = await db["questions"].insert_many(q_docs)
    for idx, qid in enumerate(ins_res.inserted_ids):
        q_docs[idx]["_id"] = qid

    history_docs = [
        {
            "userId": user["_id"],
            "interviewId": iid,
            "questionId": q_docs[idx]["_id"],
            "questionText": q_docs[idx]["questionText"],
            "normalizedQuestion": generated[idx].normalizedQuestion or q_docs[idx]["questionText"].lower(),
            "questionFingerprint": q_docs[idx]["questionFingerprint"],
            "field": interview["field"],
            "topic": q_docs[idx]["topic"],
            "difficulty": interview["difficulty"],
            "askedAt": now,
        }
        for idx in range(len(q_docs))
    ]
    await db["questionhistories"].insert_many(history_docs)

    await db["interviews"].update_one(
        {"_id": iid},
        {
            "$set": {
                "status": "ready" if interview.get("status") == "configured" else interview.get("status", "ready"),
                "generationStatus": "completed",
                "generationError": "",
                "generationMessage": "Your interview questions are ready.",
                "generationCompletedAt": now,
                "generationDurationSeconds": gen_duration_sec,
                "updatedAt": now,
            }
        },
    )
    return q_docs


async def _cleanup_unstarted_generation(db, iid: ObjectId) -> None:
    current = await db["interviews"].find_one({"_id": iid})
    if current and current.get("status") in ("in_progress", "completed"):
        return
    await db["questions"].delete_many({"interviewId": iid})
    await db["questionhistories"].delete_many({"interviewId": iid})


async def _run_background_generation(interview: dict, user: dict) -> None:
    iid = interview["_id"]
    key = str(iid)
    db = get_db()
    try:
        await _generate_and_save_questions(interview, user)
    except asyncio.CancelledError:
        logger.info("Background question generation cancelled for %s", key)
        await _cleanup_unstarted_generation(db, iid)
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "status": "cancelled",
                    "generationStatus": "cancelled",
                    "generationError": "",
                    "generationMessage": "Interview preparation cancelled.",
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
        )
    except Exception as exc:
        current = await db["interviews"].find_one({"_id": iid})
        if current and (current.get("generationStatus") == "cancelled" or current.get("status") == "cancelled"):
            await _cleanup_unstarted_generation(db, iid)
            return
        _, _, friendly_msg = _map_generation_error(exc)
        logger.warning("Background question generation failed for %s: %s", key, exc)
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "generationStatus": "failed",
                    "generationError": friendly_msg,
                    "generationMessage": "Unable to prepare interview. Please retry.",
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
        )
    finally:
        _GENERATION_TASKS.pop(key, None)


@router.post("/{interview_id}/generate-start")
async def start_background_generation_route(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    key = str(iid)
    lock = _GENERATION_LOCKS.setdefault(key, asyncio.Lock())

    async with lock:
        interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
        if not interview:
            raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
        if interview.get("status") == "cancelled" or interview.get("generationStatus") == "cancelled":
            raise ApiError(
                "This interview configuration was cancelled. Please configure a new interview.",
                400,
                "INTERVIEW_CANCELLED",
            )

        existing_count = await db["questions"].count_documents({"interviewId": iid})
        if existing_count == interview["numberOfQuestions"]:
            await db["interviews"].update_one(
                {"_id": iid},
                {
                    "$set": {
                        "generationStatus": "completed",
                        "generationError": "",
                        "generationMessage": "Your interview questions are ready.",
                    }
                },
            )
            refreshed = await db["interviews"].find_one({"_id": iid})
            return {
                "success": True,
                "generationStatus": "completed",
                "generationError": "",
                "generationMessage": "Your interview questions are ready.",
                "questionsGenerated": existing_count,
                "numberOfQuestions": interview["numberOfQuestions"],
                "interview": serialize_doc(refreshed),
            }

        running_task = _GENERATION_TASKS.get(key)
        if running_task and not running_task.done():
            return {
                "success": True,
                "generationStatus": "generating",
                "generationError": "",
                "generationMessage": interview.get("generationMessage") or "Preparing your interview...",
                "questionsGenerated": existing_count,
                "numberOfQuestions": interview["numberOfQuestions"],
                "interview": serialize_doc(interview),
            }

        now = datetime.now(timezone.utc)
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "generationStatus": "generating",
                    "generationError": "",
                    "generationMessage": "Preparing your interview...",
                    "generationStartedAt": now,
                    "updatedAt": now,
                }
            },
        )
        refreshed = await db["interviews"].find_one({"_id": iid})
        task = asyncio.create_task(_run_background_generation(refreshed, user))
        _GENERATION_TASKS[key] = task

        return {
            "success": True,
            "generationStatus": "generating",
            "generationError": "",
            "generationMessage": "Preparing your interview...",
            "questionsGenerated": existing_count,
            "numberOfQuestions": interview["numberOfQuestions"],
            "interview": serialize_doc(refreshed),
        }


@router.post("/{interview_id}/generate-cancel")
async def cancel_background_generation_route(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    key = str(iid)
    lock = _GENERATION_LOCKS.setdefault(key, asyncio.Lock())

    async with lock:
        interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
        if not interview:
            raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
        if interview.get("status") in ("in_progress", "completed"):
            raise ApiError(
                "Cannot cancel an interview that is already in progress or completed.",
                400,
                "INTERVIEW_ALREADY_STARTED",
            )

        now = datetime.now(timezone.utc)
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "status": "cancelled",
                    "generationStatus": "cancelled",
                    "generationError": "",
                    "generationMessage": "Interview preparation cancelled.",
                    "updatedAt": now,
                }
            },
        )
        running_task = _GENERATION_TASKS.get(key)
        if running_task and not running_task.done():
            running_task.cancel()

        await _cleanup_unstarted_generation(db, iid)
        refreshed = await db["interviews"].find_one({"_id": iid})
        return {
            "success": True,
            "interviewId": key,
            "generationStatus": "cancelled",
            "interview": serialize_doc(refreshed),
        }


@router.get("/{interview_id}/generation-status")
async def get_generation_status_route(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    q_count = await db["questions"].count_documents({"interviewId": iid})
    status_val = interview.get("generationStatus")
    if not status_val:
        status_val = "completed" if q_count == interview["numberOfQuestions"] else "pending"

    if status_val == "completed":
        default_msg = "Your interview questions are ready."
    elif status_val == "failed":
        default_msg = "Unable to prepare interview. Please retry."
    elif status_val == "cancelled":
        default_msg = "Interview preparation cancelled."
    else:
        default_msg = "Preparing your interview..."

    return {
        "success": True,
        "interviewId": str(iid),
        "generationStatus": status_val,
        "generationError": interview.get("generationError") or "",
        "generationMessage": interview.get("generationMessage") or default_msg,
        "questionsGenerated": q_count,
        "numberOfQuestions": interview["numberOfQuestions"],
        "generationDurationSeconds": interview.get("generationDurationSeconds"),
        "interview": serialize_doc(interview),
    }


@router.post("/{interview_id}/generate")
async def generate_questions_route(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    await db["interviews"].update_one(
        {"_id": iid},
        {"$set": {"generationStatus": "generating", "generationError": ""}},
    )
    try:
        q_docs = await _generate_and_save_questions(interview, user)
    except Exception as exc:
        http_code, err_code, friendly_msg = _map_generation_error(exc)
        await db["interviews"].update_one(
            {"_id": iid},
            {
                "$set": {
                    "generationStatus": "failed",
                    "generationError": friendly_msg,
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
        )
        raise ApiError(friendly_msg, http_code, err_code)

    updated_interview = await db["interviews"].find_one({"_id": iid})
    return {
        "success": True,
        "interview": serialize_doc(updated_interview),
        "questions": [sanitize_question_for_candidate(q, False) for q in q_docs],
    }


@router.post("/{interview_id}/start")
async def start_interview(
    interview_id: str,
    body: Optional[StartInterviewBody] = None,
    user=Depends(require_auth),
):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
    if interview.get("status") == "cancelled" or interview.get("generationStatus") == "cancelled":
        raise ApiError(
            "This interview configuration was cancelled. Please create a new interview.",
            400,
            "INTERVIEW_CANCELLED",
        )

    q_count = await db["questions"].count_documents({"interviewId": iid})
    if q_count == 0:
        raise ApiError("Questions must be generated before starting the interview.", 400, "NO_QUESTIONS")
    if interview.get("status") == "completed":
        raise ApiError("Interview has already been completed.", 400, "ALREADY_COMPLETED")

    now = datetime.now(timezone.utc)
    updates: Dict[str, Any] = {"status": "in_progress", "updatedAt": now}
    if not interview.get("startTime"):
        updates["startTime"] = now
    if body is not None:
        updates["accessibilityMode"] = body.accessibilityMode

    await db["interviews"].update_one({"_id": iid}, {"$set": updates})
    updated = await db["interviews"].find_one({"_id": iid})
    return {"success": True, "interview": serialize_doc(updated)}


@router.get("/{interview_id}")
async def get_interview(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    reveal = interview.get("status") == "completed"
    questions = [doc async for doc in db["questions"].find({"interviewId": iid}).sort("order", 1)]
    answers = [serialize_doc(doc) async for doc in db["answers"].find({"interviewId": iid})]
    submissions = [
        serialize_doc(doc)
        async for doc in db["codingsubmissions"].find({"interviewId": iid}).sort("submittedAt", -1)
    ]
    evaluations = (
        [serialize_doc(doc) async for doc in db["evaluations"].find({"interviewId": iid})]
        if reveal
        else []
    )

    return {
        "success": True,
        "interview": serialize_doc(interview),
        "questions": [sanitize_question_for_candidate(q, reveal) for q in questions],
        "answers": answers,
        "submissions": submissions,
        "evaluations": evaluations,
    }


@router.get("/{interview_id}/current-question")
async def get_current_question(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    question = await db["questions"].find_one(
        {"interviewId": iid, "order": interview.get("currentQuestionIndex", 0)}
    )
    if not question:
        return {
            "success": True,
            "interview": serialize_doc(interview),
            "question": None,
            "completedAll": True,
        }

    existing_answer = await db["answers"].find_one(
        {"interviewId": iid, "questionId": question["_id"]}
    )
    return {
        "success": True,
        "interview": serialize_doc(interview),
        "question": sanitize_question_for_candidate(question, False),
        "existingAnswer": serialize_doc(existing_answer) if existing_answer else None,
        "completedAll": False,
    }


@router.post("/{interview_id}/answer", status_code=status.HTTP_201_CREATED)
async def submit_answer(interview_id: str, body: SubmitAnswerBody, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    qid = parse_object_id(body.questionId, "questionId")
    db = get_db()

    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
    if interview.get("status") == "completed":
        raise ApiError("Interview is already completed.", 400, "ALREADY_COMPLETED")

    question = await db["questions"].find_one({"_id": qid, "interviewId": iid})
    if not question:
        raise ApiError("Question not found in this interview.", 404, "QUESTION_NOT_FOUND")

    existing = await db["answers"].find_one({"interviewId": iid, "questionId": qid})
    if existing:
        raise ApiError("An answer has already been submitted for this question.", 409, "DUPLICATE_SUBMISSION")

    retain = (user.get("settings") or {}).get("retainTranscripts", True)
    clean_final = sanitize_untrusted_text(body.finalAnswer or "", max_length=15000)
    if not clean_final:
        raise ApiError("Answer cannot be empty.", 400, "EMPTY_ANSWER")

    clean_transcript = (
        sanitize_untrusted_text(body.originalTranscript or "", max_length=15000) if retain else ""
    )

    now = datetime.now(timezone.utc)
    ans_doc = {
        "userId": user["_id"],
        "interviewId": iid,
        "questionId": qid,
        "originalTranscript": clean_transcript,
        "finalAnswer": clean_final,
        "answerMode": body.answerMode or "text",
        "answerDuration": float(body.answerDuration or 0),
        "speechMetrics": body.speechMetrics,
        "submittedAt": now,
        "status": "submitted",
        "createdAt": now,
        "updatedAt": now,
    }
    ans_res = await db["answers"].insert_one(ans_doc)
    ans_doc["_id"] = ans_res.inserted_id

    eval_doc: Dict[str, Any] = {
        "interviewId": iid,
        "questionId": qid,
        "answerId": ans_res.inserted_id,
        "codingSubmissionId": None,
        "referenceAnswer": question["expectedAnswer"],
        "createdAt": now,
        "updatedAt": now,
    }
    try:
        ev = await evaluate_verbal_or_text_answer(
            EvaluateAnswerRequest(
                questionText=question["questionText"],
                questionType=question["questionType"],
                topic=question["topic"],
                difficulty=question["difficulty"],
                expectedConcepts=question.get("expectedConcepts", []),
                referenceAnswer=question["expectedAnswer"],
                evaluationRubric=question.get("evaluationRubric", []),
                candidateAnswer=clean_final,
                originalTranscript=clean_transcript or None,
                speechMetrics=body.speechMetrics,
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
                "communicationAnalysis": ev.communicationAnalysis,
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

    ev_res = await db["evaluations"].insert_one(eval_doc)

    next_idx = interview.get("currentQuestionIndex", 0)
    if question["order"] >= next_idx:
        next_idx = min(interview["numberOfQuestions"], question["order"] + 1)
        await db["interviews"].update_one(
            {"_id": iid},
            {"$set": {"currentQuestionIndex": next_idx, "updatedAt": datetime.now(timezone.utc)}},
        )

    return {
        "success": True,
        "answer": serialize_doc(ans_doc),
        "evaluationStatus": eval_doc["evaluationStatus"],
        "evaluationId": str(ev_res.inserted_id),
        "nextQuestionIndex": next_idx,
    }


@router.post("/{interview_id}/skip")
async def skip_question(interview_id: str, body: SkipQuestionBody, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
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

    existing = await db["answers"].find_one({"interviewId": iid, "questionId": qid})
    if existing:
        raise ApiError("Question already answered or skipped.", 409, "DUPLICATE_SUBMISSION")

    now = datetime.now(timezone.utc)
    ans_doc = {
        "userId": user["_id"],
        "interviewId": iid,
        "questionId": qid,
        "originalTranscript": "",
        "finalAnswer": "",
        "answerMode": "skipped",
        "answerDuration": float(body.answerDuration or 0),
        "submittedAt": now,
        "status": "skipped",
        "createdAt": now,
        "updatedAt": now,
    }
    ans_res = await db["answers"].insert_one(ans_doc)
    ans_doc["_id"] = ans_res.inserted_id

    await db["evaluations"].insert_one(
        {
            "interviewId": iid,
            "questionId": qid,
            "answerId": ans_res.inserted_id,
            "codingSubmissionId": None,
            "parameterScores": {},
            "overallScore": 0,
            "feedback": "Question was skipped by the candidate.",
            "referenceAnswer": question["expectedAnswer"],
            "recommendedTopics": [question["topic"]],
            "evaluationStatus": "completed",
            "evaluatedAt": now,
            "createdAt": now,
            "updatedAt": now,
        }
    )

    next_idx = interview.get("currentQuestionIndex", 0)
    if question["order"] >= next_idx:
        next_idx = min(interview["numberOfQuestions"], question["order"] + 1)
        await db["interviews"].update_one(
            {"_id": iid},
            {"$set": {"currentQuestionIndex": next_idx, "updatedAt": now}},
        )

    return {"success": True, "answer": serialize_doc(ans_doc), "nextQuestionIndex": next_idx}


@router.post("/{interview_id}/complete")
async def complete_interview(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()

    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    existing_report = await db["performancereports"].find_one({"interviewId": iid})
    if existing_report and interview.get("status") == "completed":
        return {
            "success": True,
            "interview": serialize_doc(interview),
            "report": serialize_doc(existing_report),
        }

    questions = [doc async for doc in db["questions"].find({"interviewId": iid}).sort("order", 1)]
    answers = [doc async for doc in db["answers"].find({"interviewId": iid})]
    evaluations = [doc async for doc in db["evaluations"].find({"interviewId": iid})]

    agg = calculate_interview_aggregate(questions, answers, evaluations)
    now = datetime.now(timezone.utc)
    start_dt = interview.get("startTime") or interview.get("createdAt") or now
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)
    total_duration = max(1, round((now - start_dt).total_seconds()))
    avg_answer_duration = (
        round(sum(float(a.get("answerDuration") or 0) for a in answers) / len(answers))
        if answers
        else 0
    )

    ai_summary: Dict[str, Any] = {
        "strengths": [],
        "weaknesses": [],
        "executiveFeedback": "Performance report compiled from completed evaluations.",
        "improvementPlan": {},
    }
    try:
        eval_by_q = {str(e["questionId"]): e for e in evaluations}
        summaries = [
            {
                "topic": q["topic"],
                "questionType": q["questionType"],
                "score": (eval_by_q.get(str(q["_id"])) or {}).get("overallScore"),
                "status": (eval_by_q.get(str(q["_id"])) or {}).get("evaluationStatus", "unanswered"),
                "missingConcepts": (eval_by_q.get(str(q["_id"])) or {}).get("missingConcepts", []),
                "weaknesses": (eval_by_q.get(str(q["_id"])) or {}).get("weaknesses", []),
                "strengths": (eval_by_q.get(str(q["_id"])) or {}).get("strengths", []),
            }
            for q in questions
        ]
        rpt = await generate_interview_report(
            GenerateReportRequest(
                field=interview["field"],
                category=interview["category"],
                difficulty=interview["difficulty"],
                overallScore=agg["overallScore"],
                technicalScore=agg["technicalScore"],
                codingScore=agg["codingScore"],
                communicationScore=agg["communicationScore"],
                topicWiseScores=agg["topicWiseScores"],
                questionSummaries=summaries,
            )
        )
        ai_summary = rpt.model_dump()
    except Exception:
        pass

    report_payload = {
        "userId": user["_id"],
        "interviewId": iid,
        "overallScore": agg["overallScore"],
        "performanceGrade": agg["performanceGrade"],
        "technicalScore": agg["technicalScore"],
        "codingScore": agg["codingScore"],
        "communicationScore": agg["communicationScore"],
        "topicWiseScores": agg["topicWiseScores"],
        "strengths": ai_summary.get("strengths", []),
        "weaknesses": ai_summary.get("weaknesses", []),
        "executiveFeedback": ai_summary.get("executiveFeedback", ""),
        "improvementPlan": ai_summary.get("improvementPlan", {}),
        "totalQuestions": agg["totalQuestions"],
        "questionsAttempted": agg["questionsAttempted"],
        "questionsSkipped": agg["questionsSkipped"],
        "totalDuration": total_duration,
        "averageAnswerDuration": avg_answer_duration,
        "reportStatus": agg["reportStatus"],
        "aiProvider": ai_summary.get("aiProvider", ""),
        "aiModel": ai_summary.get("aiModel", ""),
        "generatedAt": now,
        "updatedAt": now,
    }
    await db["performancereports"].update_one(
        {"interviewId": iid},
        {"$set": report_payload, "$setOnInsert": {"createdAt": now}},
        upsert=True,
    )
    saved_report = await db["performancereports"].find_one({"interviewId": iid})

    await db["interviews"].update_one(
        {"_id": iid},
        {
            "$set": {
                "status": "completed",
                "endTime": now,
                "duration": total_duration,
                "overallScore": agg["overallScore"],
                "performanceGrade": agg["performanceGrade"],
                "updatedAt": now,
            }
        },
    )
    updated_interview = await db["interviews"].find_one({"_id": iid})

    return {
        "success": True,
        "interview": serialize_doc(updated_interview),
        "report": serialize_doc(saved_report),
    }


@router.delete("/{interview_id}")
async def delete_interview(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interview ID")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    key = str(iid)
    running_task = _GENERATION_TASKS.get(key)
    if running_task and not running_task.done():
        running_task.cancel()

    await db["questions"].delete_many({"interviewId": iid})
    await db["answers"].delete_many({"interviewId": iid})
    await db["codingsubmissions"].delete_many({"interviewId": iid})
    await db["evaluations"].delete_many({"interviewId": iid})
    await db["performancereports"].delete_many({"interviewId": iid})
    await db["questionhistories"].delete_many({"interviewId": iid})
    await db["interviews"].delete_one({"_id": iid})

    return {"success": True, "message": "Interview deleted successfully."}
