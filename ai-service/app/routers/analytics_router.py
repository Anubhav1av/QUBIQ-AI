import math
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, Query

from app.config.database import get_db
from app.config.settings import settings
from app.schemas.models import (
    EvaluateAnswerRequest,
    EvaluateCodeRequest,
    RecommendTopicsRequest,
)
from app.services.evaluation_service import (
    evaluate_coding_answer,
    evaluate_verbal_or_text_answer,
)
from app.services.llm_provider import _sanitize_error_text
from app.services.report_service import recommend_learning_topics
from app.utils.scoring import calculate_interview_aggregate
from app.utils.security import ApiError, parse_iso_date, parse_object_id, require_auth, serialize_doc

router = APIRouter(prefix="/api", tags=["Analytics & Reports"], dependencies=[Depends(require_auth)])


@router.get("/evaluations/{interview_id}")
async def get_evaluations_by_interview(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interviewId")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")
    evals = [serialize_doc(doc) async for doc in db["evaluations"].find({"interviewId": iid})]
    return {"success": True, "evaluations": evals}


@router.post("/evaluations/{evaluation_id}/retry")
async def retry_evaluation(evaluation_id: str, user=Depends(require_auth)):
    eid = parse_object_id(evaluation_id, "evaluation ID")
    db = get_db()
    evaluation = await db["evaluations"].find_one({"_id": eid})
    if not evaluation:
        raise ApiError("Evaluation not found.", 404, "EVALUATION_NOT_FOUND")

    if evaluation.get("evaluationStatus") == "completed":
        return {"success": True, "cached": True, "evaluation": serialize_doc(evaluation)}

    interview = await db["interviews"].find_one(
        {"_id": evaluation["interviewId"], "userId": user["_id"]}
    )
    if not interview:
        raise ApiError("Not authorized to retry this evaluation.", 403, "FORBIDDEN")

    question = await db["questions"].find_one({"_id": evaluation["questionId"]})
    if not question:
        raise ApiError("Question not found.", 404, "QUESTION_NOT_FOUND")

    answer = (
        await db["answers"].find_one({"_id": evaluation["answerId"]})
        if evaluation.get("answerId")
        else None
    )

    try:
        if evaluation.get("codingSubmissionId"):
            sub = await db["codingsubmissions"].find_one({"_id": evaluation["codingSubmissionId"]})
            ev_res = await evaluate_coding_answer(
                EvaluateCodeRequest(
                    questionText=question["questionText"],
                    problemTitle=question.get("problemTitle"),
                    topic=question["topic"],
                    difficulty=question["difficulty"],
                    constraints=question.get("constraints", []),
                    expectedConcepts=question.get("expectedConcepts", []),
                    referenceAnswer=question.get("referenceSolution") or question["expectedAnswer"],
                    programmingLanguage=sub["programmingLanguage"],
                    sourceCode=sub["sourceCode"],
                    explanation=sub.get("explanation", ""),
                    testCasesPassed=sub.get("testCasesPassed", 0),
                    totalTestCases=sub.get("totalTestCases", 0),
                    executionStatus=sub.get("executionStatus", "Unknown"),
                    executionTimeMs=sub.get("executionTime"),
                    memoryKb=sub.get("memoryUsage"),
                    stderr=sub.get("stderr", ""),
                )
            )
        else:
            ev_res = await evaluate_verbal_or_text_answer(
                EvaluateAnswerRequest(
                    questionText=question["questionText"],
                    questionType=question["questionType"],
                    topic=question["topic"],
                    difficulty=question["difficulty"],
                    expectedConcepts=question.get("expectedConcepts", []),
                    referenceAnswer=question["expectedAnswer"],
                    evaluationRubric=question.get("evaluationRubric", []),
                    candidateAnswer=(answer or {}).get("finalAnswer", ""),
                    originalTranscript=(answer or {}).get("originalTranscript") or None,
                    speechMetrics=(answer or {}).get("speechMetrics"),
                )
            )
    except Exception as exc:
        await db["evaluations"].update_one(
            {"_id": eid},
            {
                "$set": {
                    "evaluationStatus": "pending",
                    "errorMessage": _sanitize_error_text(exc),
                    "updatedAt": datetime.now(timezone.utc),
                }
            },
        )
        raise ApiError(
            "AI evaluation is temporarily unavailable. Your answer and test results remain saved; please retry shortly.",
            503,
            "AI_EVALUATION_UNAVAILABLE",
        )

    now = datetime.now(timezone.utc)
    updates = {
        "parameterScores": ev_res.parameterScores,
        "overallScore": ev_res.overallScore,
        "correctConcepts": ev_res.correctConcepts,
        "incorrectConcepts": ev_res.incorrectConcepts,
        "missingConcepts": ev_res.missingConcepts,
        "strengths": ev_res.strengths,
        "weaknesses": ev_res.weaknesses,
        "feedback": ev_res.feedback,
        "suggestedImprovement": ev_res.suggestedImprovement,
        "recommendedTopics": ev_res.recommendedTopics,
        "communicationAnalysis": ev_res.communicationAnalysis,
        "evaluationStatus": "completed",
        "aiProvider": ev_res.aiProvider,
        "aiModel": ev_res.aiModel,
        "errorMessage": "",
        "evaluatedAt": now,
        "updatedAt": now,
    }
    await db["evaluations"].update_one({"_id": eid}, {"$set": updates})
    updated_eval = await db["evaluations"].find_one({"_id": eid})

    if interview.get("status") == "completed":
        questions = [doc async for doc in db["questions"].find({"interviewId": interview["_id"]}).sort("order", 1)]
        answers = [doc async for doc in db["answers"].find({"interviewId": interview["_id"]})]
        evaluations = [doc async for doc in db["evaluations"].find({"interviewId": interview["_id"]})]
        agg = calculate_interview_aggregate(questions, answers, evaluations)
        await db["performancereports"].update_one(
            {"interviewId": interview["_id"]},
            {
                "$set": {
                    "overallScore": agg["overallScore"],
                    "performanceGrade": agg["performanceGrade"],
                    "technicalScore": agg["technicalScore"],
                    "codingScore": agg["codingScore"],
                    "communicationScore": agg["communicationScore"],
                    "topicWiseScores": agg["topicWiseScores"],
                    "reportStatus": agg["reportStatus"],
                    "updatedAt": now,
                }
            },
        )
        await db["interviews"].update_one(
            {"_id": interview["_id"]},
            {
                "$set": {
                    "overallScore": agg["overallScore"],
                    "performanceGrade": agg["performanceGrade"],
                    "updatedAt": now,
                }
            },
        )

    return {"success": True, "evaluation": serialize_doc(updated_eval)}


@router.get("/reports/{interview_id}")
async def get_report(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interviewId")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    report = await db["performancereports"].find_one({"interviewId": iid, "userId": user["_id"]})
    if not report:
        raise ApiError("Performance report has not been generated yet.", 404, "REPORT_NOT_FOUND")

    questions = [doc async for doc in db["questions"].find({"interviewId": iid}).sort("order", 1)]
    answers = [doc async for doc in db["answers"].find({"interviewId": iid})]
    submissions = [
        doc async for doc in db["codingsubmissions"].find({"interviewId": iid}).sort("submittedAt", -1)
    ]
    evaluations = [doc async for doc in db["evaluations"].find({"interviewId": iid})]

    ans_map = {str(a["questionId"]): a for a in answers}
    sub_map: Dict[str, Any] = {}
    for s in submissions:
        sub_map.setdefault(str(s["questionId"]), s)
    ev_map = {str(e["questionId"]): e for e in evaluations}

    breakdown = [
        {
            "question": serialize_doc(q),
            "answer": serialize_doc(ans_map[str(q["_id"])]) if str(q["_id"]) in ans_map else None,
            "codingSubmission": serialize_doc(sub_map[str(q["_id"])]) if str(q["_id"]) in sub_map else None,
            "evaluation": serialize_doc(ev_map[str(q["_id"])]) if str(q["_id"]) in ev_map else None,
        }
        for q in questions
    ]

    return {
        "success": True,
        "interview": serialize_doc(interview),
        "report": serialize_doc(report),
        "questionBreakdown": breakdown,
    }


@router.get("/reports/{interview_id}/download")
async def download_report(interview_id: str, user=Depends(require_auth)):
    iid = parse_object_id(interview_id, "interviewId")
    db = get_db()
    interview = await db["interviews"].find_one({"_id": iid, "userId": user["_id"]})
    if not interview:
        raise ApiError("Interview not found.", 404, "INTERVIEW_NOT_FOUND")

    report = await db["performancereports"].find_one({"interviewId": iid, "userId": user["_id"]})
    if not report:
        raise ApiError("Performance report not found.", 404, "REPORT_NOT_FOUND")

    questions = [doc async for doc in db["questions"].find({"interviewId": iid}).sort("order", 1)]
    answers = [doc async for doc in db["answers"].find({"interviewId": iid})]
    evaluations = [doc async for doc in db["evaluations"].find({"interviewId": iid})]

    ans_map = {str(a["questionId"]): a for a in answers}
    ev_map = {str(e["questionId"]): e for e in evaluations}

    return {
        "success": True,
        "disclaimer": "This report provides AI-assisted practice feedback and should not be treated as a definitive hiring decision.",
        "candidateName": user.get("fullName", ""),
        "interview": {
            "field": interview["field"],
            "category": interview["category"],
            "difficulty": interview["difficulty"],
            "date": serialize_doc(interview.get("createdAt")),
            "durationSeconds": report.get("totalDuration", 0),
        },
        "report": serialize_doc(report),
        "questions": [
            {
                "order": q["order"] + 1,
                "topic": q["topic"],
                "questionType": q["questionType"],
                "questionText": q["questionText"],
                "expectedAnswer": q["expectedAnswer"],
                "submittedAnswer": (ans_map.get(str(q["_id"])) or {}).get("finalAnswer", ""),
                "evaluation": serialize_doc(ev_map[str(q["_id"])]) if str(q["_id"]) in ev_map else None,
            }
            for q in questions
        ],
    }


@router.get("/dashboard/overview")
async def get_overview(
    field: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    fromDate: Optional[str] = Query(default=None),
    toDate: Optional[str] = Query(default=None),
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
        dr: Dict[str, Any] = {}
        if fromDate:
            dr["$gte"] = parse_iso_date(fromDate, end_of_day=False)
        if toDate:
            dr["$lte"] = parse_iso_date(toDate, end_of_day=True)
        flt["createdAt"] = dr

    all_interviews = [doc async for doc in db["interviews"].find(flt).sort("createdAt", 1)]
    completed = [i for i in all_interviews if i.get("status") == "completed"]
    completed_ids = [i["_id"] for i in completed]

    reports = (
        [
            doc
            async for doc in db["performancereports"]
            .find({"interviewId": {"$in": completed_ids}})
            .sort("generatedAt", 1)
        ]
        if completed_ids
        else []
    )
    total_answers = (
        await db["answers"].count_documents(
            {"userId": user["_id"], "interviewId": {"$in": completed_ids}, "status": "submitted"}
        )
        if completed_ids
        else 0
    )
    total_coding_solved = (
        await db["codingsubmissions"].count_documents(
            {
                "userId": user["_id"],
                "interviewId": {"$in": completed_ids},
                "$expr": {
                    "$and": [
                        {"$gt": ["$totalTestCases", 0]},
                        {"$eq": ["$testCasesPassed", "$totalTestCases"]},
                    ]
                },
            }
        )
        if completed_ids
        else 0
    )

    scores = [float(i["overallScore"]) for i in completed if isinstance(i.get("overallScore"), (int, float))]
    avg_score = round(sum(scores) / len(scores), 1) if scores else None
    highest_score = max(scores) if scores else None
    most_recent_score = scores[-1] if scores else None
    completion_rate = (
        round((len(completed) / len(all_interviews)) * 100, 1) if all_interviews else None
    )

    field_map: Dict[str, List[float]] = {}
    for i in completed:
        if isinstance(i.get("overallScore"), (int, float)):
            field_map.setdefault(i["field"], []).append(float(i["overallScore"]))
    field_averages = [
        {
            "field": f,
            "averageScore": round(sum(vals) / len(vals), 1),
            "count": len(vals),
        }
        for f, vals in field_map.items()
    ]
    sorted_fields = sorted(field_averages, key=lambda x: x["averageScore"], reverse=True)

    improvement_pct = None
    if len(scores) >= 2:
        mid = len(scores) // 2
        early_avg = sum(scores[:mid]) / mid
        recent_avg = sum(scores[mid:]) / (len(scores) - mid)
        if early_avg > 0:
            improvement_pct = round(((recent_avg - early_avg) / early_avg) * 100, 1)

    topic_buckets: Dict[str, List[float]] = {}
    for r in reports:
        for topic, s in (r.get("topicWiseScores") or {}).items():
            if isinstance(s, (int, float)):
                topic_buckets.setdefault(topic, []).append(float(s))
    topic_stats = sorted(
        [
            {
                "topic": t,
                "averageScore": round(sum(vals) / len(vals), 1),
                "attempts": len(vals),
            }
            for t, vals in topic_buckets.items()
        ],
        key=lambda x: x["averageScore"],
    )

    tech_list = [float(r["technicalScore"]) for r in reports if isinstance(r.get("technicalScore"), (int, float))]
    code_list = [float(r["codingScore"]) for r in reports if isinstance(r.get("codingScore"), (int, float))]
    comm_list = [float(r["communicationScore"]) for r in reports if isinstance(r.get("communicationScore"), (int, float))]

    def avg_arr(arr: List[float]) -> Optional[float]:
        return round(sum(arr) / len(arr), 1) if arr else None

    return {
        "success": True,
        "hasData": len(completed) > 0,
        "summary": {
            "totalInterviewsCompleted": len(completed),
            "totalInterviewsStarted": len(all_interviews),
            "averageScore": avg_score,
            "highestScore": highest_score,
            "mostRecentScore": most_recent_score,
            "totalQuestionsAnswered": total_answers,
            "totalCodingQuestionsSolved": total_coding_solved,
            "interviewCompletionRate": completion_rate,
            "strongestField": sorted_fields[0]["field"] if sorted_fields else None,
            "weakestField": (
                sorted_fields[-1]["field"]
                if len(sorted_fields) > 1
                else (sorted_fields[0]["field"] if sorted_fields else None)
            ),
            "improvementPercent": improvement_pct,
        },
        "charts": {
            "scoreTimeline": [
                {
                    "index": idx + 1,
                    "date": i["createdAt"].strftime("%m/%d/%Y") if isinstance(i.get("createdAt"), datetime) else "",
                    "score": i.get("overallScore"),
                    "field": i.get("field"),
                    "difficulty": i.get("difficulty"),
                }
                for idx, i in enumerate(completed)
            ],
            "fieldPerformance": field_averages,
            "skillRadar": [
                item
                for item in [
                    {"skill": "Technical", "score": avg_arr(tech_list)},
                    {"skill": "Coding", "score": avg_arr(code_list)},
                    {"skill": "Communication", "score": avg_arr(comm_list)},
                    {"skill": "Overall", "score": avg_score},
                ]
                if item["score"] is not None
            ],
            "skillDistribution": [
                d
                for d in [
                    {"name": "Technical", "value": len(tech_list)},
                    {"name": "Coding", "value": len(code_list)},
                    {"name": "Communication", "value": len(comm_list)},
                ]
                if d["value"] > 0
            ],
        },
        "weakTopics": [t for t in topic_stats if t["averageScore"] < 75][:6],
        "strongTopics": [t for t in reversed(topic_stats) if t["averageScore"] >= 75][:6],
        "recentActivity": [serialize_doc(i) for i in reversed(completed[-5:])],
    }


@router.get("/dashboard/analytics")
async def get_analytics(user=Depends(require_auth)):
    db = get_db()
    completed = [
        doc
        async for doc in db["interviews"]
        .find({"userId": user["_id"], "status": "completed"})
        .sort("createdAt", 1)
    ]
    interview_ids = [i["_id"] for i in completed]

    reports = (
        [
            doc
            async for doc in db["performancereports"]
            .find({"interviewId": {"$in": interview_ids}})
            .sort("generatedAt", 1)
        ]
        if interview_ids
        else []
    )
    evaluations = (
        [
            doc
            async for doc in db["evaluations"].find(
                {"interviewId": {"$in": interview_ids}, "evaluationStatus": "completed"}
            )
        ]
        if interview_ids
        else []
    )

    by_diff: Dict[str, List[float]] = {}
    by_field: Dict[str, List[float]] = {}
    for i in completed:
        if isinstance(i.get("overallScore"), (int, float)):
            by_diff.setdefault(i["difficulty"], []).append(float(i["overallScore"]))
            by_field.setdefault(i["field"], []).append(float(i["overallScore"]))

    def avg_groups(mapping: Dict[str, List[float]]) -> List[Dict[str, Any]]:
        return [
            {
                "name": k,
                "averageScore": round(sum(v) / len(v), 1),
                "count": len(v),
            }
            for k, v in mapping.items()
        ]

    topic_scores: Dict[str, List[float]] = {}
    for r in reports:
        for topic, s in (r.get("topicWiseScores") or {}).items():
            if isinstance(s, (int, float)):
                topic_scores.setdefault(topic, []).append(float(s))

    missed_counts: Dict[str, int] = {}
    for ev in evaluations:
        for c in ev.get("missingConcepts") or []:
            missed_counts[c] = missed_counts.get(c, 0) + 1

    topic_breakdown = sorted(
        [
            {"topic": t, "averageScore": round(sum(v) / len(v), 1), "count": len(v)}
            for t, v in topic_scores.items()
        ],
        key=lambda x: x["averageScore"],
    )
    frequently_missed = sorted(
        [{"concept": k, "count": v} for k, v in missed_counts.items()],
        key=lambda x: x["count"],
        reverse=True,
    )[:12]

    all_scores = [float(i["overallScore"]) for i in completed if isinstance(i.get("overallScore"), (int, float))]
    consistency = None
    if len(all_scores) >= 2:
        mean = sum(all_scores) / len(all_scores)
        var = sum((x - mean) ** 2 for x in all_scores) / len(all_scores)
        consistency = max(0.0, round(100.0 - math.sqrt(var), 1))

    return {
        "success": True,
        "hasData": len(completed) > 0,
        "averageByField": avg_groups(by_field),
        "averageByDifficulty": avg_groups(by_diff),
        "topicBreakdown": topic_breakdown,
        "weakestTopics": [t for t in topic_breakdown if t["averageScore"] < 75],
        "strongestTopics": [t for t in reversed(topic_breakdown) if t["averageScore"] >= 75],
        "frequentlyMissedConcepts": frequently_missed,
        "consistencyScore": consistency,
        "codingProgression": [
            {
                "index": idx + 1,
                "date": r["generatedAt"].strftime("%m/%d/%Y") if isinstance(r.get("generatedAt"), datetime) else "",
                "score": r["codingScore"],
            }
            for idx, r in enumerate([x for x in reports if isinstance(x.get("codingScore"), (int, float))])
        ],
        "communicationProgression": [
            {
                "index": idx + 1,
                "date": r["generatedAt"].strftime("%m/%d/%Y") if isinstance(r.get("generatedAt"), datetime) else "",
                "score": r["communicationScore"],
            }
            for idx, r in enumerate([x for x in reports if isinstance(x.get("communicationScore"), (int, float))])
        ],
    }


@router.get("/dashboard/progress")
async def get_progress(user=Depends(require_auth)):
    db = get_db()
    completed = [
        doc
        async for doc in db["interviews"]
        .find({"userId": user["_id"], "status": "completed"})
        .sort("createdAt", 1)
    ]
    cohorts: Dict[str, List[Dict[str, Any]]] = {}
    for i in completed:
        key = f"{i['field']} • {i['difficulty']}"
        cohorts.setdefault(key, []).append(
            {
                "interviewId": str(i["_id"]),
                "date": serialize_doc(i.get("createdAt")),
                "score": i.get("overallScore"),
            }
        )

    comparisons = []
    for cohort, items in cohorts.items():
        first = items[0]["score"]
        latest = items[-1]["score"]
        delta = (
            round(float(latest) - float(first), 1)
            if len(items) >= 2 and isinstance(first, (int, float)) and isinstance(latest, (int, float))
            else None
        )
        comparisons.append(
            {
                "cohort": cohort,
                "sessions": len(items),
                "firstScore": first,
                "latestScore": latest,
                "delta": delta,
                "timeline": items,
            }
        )

    return {
        "success": True,
        "totalCompleted": len(completed),
        "timeline": [
            {
                "interviewId": str(i["_id"]),
                "date": serialize_doc(i.get("createdAt")),
                "field": i["field"],
                "category": i["category"],
                "difficulty": i["difficulty"],
                "score": i.get("overallScore"),
            }
            for i in completed
        ],
        "comparableCohorts": comparisons,
    }


@router.get("/dashboard/recommendations")
async def get_recommendations(user=Depends(require_auth)):
    db = get_db()
    reports = [
        doc
        async for doc in db["performancereports"]
        .find({"userId": user["_id"]})
        .sort("generatedAt", -1)
        .limit(10)
    ]
    if not reports:
        return {"success": True, "weakTopics": [], "recommendations": []}

    topic_buckets: Dict[str, List[float]] = {}
    for r in reports:
        for topic, s in (r.get("topicWiseScores") or {}).items():
            if isinstance(s, (int, float)):
                topic_buckets.setdefault(topic, []).append(float(s))

    topic_scores = {
        t: round(sum(vals) / len(vals), 1) for t, vals in topic_buckets.items()
    }
    report_interview_ids = [r["interviewId"] for r in reports]
    missed_set = set()
    async for ev in db["evaluations"].find({"interviewId": {"$in": report_interview_ids}}).limit(50):
        for c in ev.get("missingConcepts") or []:
            missed_set.add(c)

    recs = await recommend_learning_topics(
        RecommendTopicsRequest(
            field=user.get("preferredField"),
            topicScores=topic_scores,
            missedConcepts=list(missed_set)[:20],
            recentScores=[float(r["overallScore"]) for r in reports if isinstance(r.get("overallScore"), (int, float))],
        )
    )
    return {"success": True, **recs.model_dump()}


@router.post("/speech/session")
async def init_speech_session(user=Depends(require_auth)):
    has_cloud = bool(settings.speech_api_key.strip() and settings.speech_provider != "browser")
    return {
        "success": True,
        "sessionId": str(uuid.uuid4()),
        "provider": settings.speech_provider if has_cloud else "browser_web_speech",
        "cloudSpeechConfigured": has_cloud,
        "language": "en-US",
        "interimResults": True,
        "continuous": True,
    }
