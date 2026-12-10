import asyncio
import json
from typing import Any, Dict, List, Optional

from app.schemas.models import (
    GenerateReportRequest,
    GenerateReportResponse,
    RecommendTopicsRequest,
    RecommendTopicsResponse,
)
from app.services.llm_provider import BaseLLMProvider, LLMMetadata, LLMProviderManager, get_llm_provider
from app.utils.sanitizer import wrap_untrusted_block


async def generate_interview_report(
    req: GenerateReportRequest,
    llm: Optional[BaseLLMProvider] = None,
) -> GenerateReportResponse:
    provider = llm or get_llm_provider()

    system_prompt = (
        "You are an expert technical career coach creating a personalized post-interview report and learning roadmap. "
        "Base your feedback strictly on the candidate's actual question scores, topic breakdown, and missed concepts. "
        "Avoid generic advice like 'practice more'; cite specific concepts and concrete exercises. "
        "Return strict JSON with keys:\n"
        "- strengths (list of 3-5 specific strengths)\n"
        "- weaknesses (list of 3-5 specific gaps)\n"
        "- executiveFeedback (detailed 2-4 sentence assessment)\n"
        "- improvementPlan: object with keys:\n"
        "  - weakTopics (list of strings)\n"
        "  - topicsToRevise (list of strings)\n"
        "  - conceptsNeedingDepth (list of strings)\n"
        "  - recommendedCodingExercises (list of strings)\n"
        "  - suggestedNextDifficulty (Entry Level | Mid Level | High Level)\n"
        "  - suggestedField (string)\n"
        "  - practiceSequence (ordered list of strings)\n"
        "  - suggestedStudyDuration (string, e.g. '2 weeks (45 mins/day)')"
    )

    payload_summary = {
        "field": req.field,
        "category": req.category,
        "difficulty": req.difficulty,
        "overallScore": req.overallScore,
        "technicalScore": req.technicalScore,
        "codingScore": req.codingScore,
        "communicationScore": req.communicationScore,
        "topicWiseScores": req.topicWiseScores,
        "questionSummaries": req.questionSummaries,
    }
    user_prompt = (
        "Generate the personalized performance report and improvement roadmap from this interview data:\n"
        + wrap_untrusted_block("INTERVIEW_SUMMARY", json.dumps(payload_summary, ensure_ascii=False), max_length=14000)
    )

    if isinstance(provider, LLMProviderManager):
        raw, meta = await provider.generate_json_with_meta(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=0.3,
            operation="generate_report",
            validator=lambda d: bool(d.get("executiveFeedback") or isinstance(d.get("strengths"), list)),
        )
    else:
        raw = await provider.generate_json(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.3)
        meta = LLMMetadata(
            provider=getattr(provider, "provider_name", "custom"),
            model=getattr(provider, "model", "custom"),
        )

    return GenerateReportResponse(
        strengths=[str(x) for x in raw.get("strengths", [])],
        weaknesses=[str(x) for x in raw.get("weaknesses", [])],
        executiveFeedback=str(raw.get("executiveFeedback") or "Interview performance report generated."),
        improvementPlan=raw.get("improvementPlan", {}) if isinstance(raw.get("improvementPlan"), dict) else {},
        aiProvider=meta.provider,
        aiModel=meta.model,
    )


async def recommend_learning_topics(
    req: RecommendTopicsRequest,
    llm: Optional[BaseLLMProvider] = None,
) -> RecommendTopicsResponse:
    sorted_topics = sorted(req.topicScores.items(), key=lambda item: item[1])
    weak_topics = [
        {"topic": topic, "averageScore": round(score, 1), "priority": "High" if score < 60 else "Medium"}
        for topic, score in sorted_topics
        if score < 75
    ]

    if not weak_topics and not req.missedConcepts:
        return RecommendTopicsResponse(weakTopics=[], recommendations=[])

    try:
        provider = llm or get_llm_provider()
        system_prompt = (
            "Generate concrete, actionable technical study recommendations based on weak interview topics and missed concepts. "
            "Return strict JSON: {\"recommendations\": [{\"title\": str, \"topic\": str, \"action\": str, \"priority\": \"High\"|\"Medium\"|\"Low\"}]}"
        )
        user_prompt = (
            f"Field: {req.field or 'General Software Engineering'}\n"
            f"Weak Topics: {json.dumps(weak_topics)}\n"
            f"Frequently Missed Concepts: {json.dumps(req.missedConcepts[:20])}"
        )
        raw = await asyncio.wait_for(
            provider.generate_json(system_prompt=system_prompt, user_prompt=user_prompt, temperature=0.3),
            timeout=8.0,
        )
        recs = raw.get("recommendations", [])
        if isinstance(recs, list):
            return RecommendTopicsResponse(weakTopics=weak_topics, recommendations=recs)
    except Exception:
        # Deterministic fallback derived strictly from real weak topics (never fabricated scores)
        pass

    deterministic_recs = [
        {
            "title": f"Strengthen {item['topic']}",
            "topic": item["topic"],
            "action": f"Review core concepts and practice targeted problems in {item['topic']} (current average: {item['averageScore']}%).",
            "priority": item["priority"],
        }
        for item in weak_topics[:5]
    ]
    return RecommendTopicsResponse(weakTopics=weak_topics, recommendations=deterministic_recs)
