import hmac
from fastapi import APIRouter, Depends, Header, HTTPException, status

from app.config.settings import settings
from app.schemas.models import (
    AnalyzeCommunicationRequest,
    AnalyzeCommunicationResponse,
    CheckDuplicatesRequest,
    CheckDuplicatesResponse,
    EvaluateAnswerRequest,
    EvaluateCodeRequest,
    EvaluationResponse,
    GenerateFeedbackRequest,
    GenerateQuestionsRequest,
    GenerateQuestionsResponse,
    GenerateReportRequest,
    GenerateReportResponse,
    RecommendTopicsRequest,
    RecommendTopicsResponse,
    ResumeAnalyzeRequest,
    ResumeAnalyzeResponse,
)
from app.services.communication_service import analyze_speech_communication
from app.services.evaluation_service import evaluate_coding_answer, evaluate_verbal_or_text_answer
from app.services.llm_provider import LLMConfigurationError, LLMInvocationError
from app.services.question_service import UniqueQuestionGenerationError, generate_unique_questions
from app.services.report_service import generate_interview_report, recommend_learning_topics
from app.services.resume_service import analyze_resume_content
from app.services.similarity_service import check_duplicates_against_history


def verify_internal_secret(x_internal_secret: str = Header(default="")) -> None:
    expected = settings.internal_service_secret
    if not expected or not hmac.compare_digest(x_internal_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing internal service authentication secret.",
        )


router = APIRouter(prefix="/ai", tags=["AI Processing"], dependencies=[Depends(verify_internal_secret)])


def _handle_service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, LLMConfigurationError):
        return HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    if isinstance(exc, UniqueQuestionGenerationError):
        return HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    if isinstance(exc, LLMInvocationError):
        return HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=str(exc))
    if isinstance(exc, ValueError):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail=str(exc))


@router.post("/analyze-resume", response_model=ResumeAnalyzeResponse)
async def analyze_resume(req: ResumeAnalyzeRequest):
    try:
        return await analyze_resume_content(
            file_name=req.fileName,
            content_base64=req.contentBase64,
            raw_text=req.rawText,
        )
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/generate-questions", response_model=GenerateQuestionsResponse)
async def generate_questions(req: GenerateQuestionsRequest):
    try:
        questions = await generate_unique_questions(req)
        return GenerateQuestionsResponse(questions=questions)
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/check-duplicates", response_model=CheckDuplicatesResponse)
async def check_duplicates(req: CheckDuplicatesRequest):
    results = check_duplicates_against_history(
        candidate_questions=req.candidateQuestions,
        historical_questions=req.historicalQuestions,
        threshold=req.threshold,
    )
    return CheckDuplicatesResponse(results=results)


@router.post("/evaluate-answer", response_model=EvaluationResponse)
async def evaluate_answer(req: EvaluateAnswerRequest):
    try:
        return await evaluate_verbal_or_text_answer(req)
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/evaluate-code", response_model=EvaluationResponse)
async def evaluate_code(req: EvaluateCodeRequest):
    try:
        return await evaluate_coding_answer(req)
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/analyze-communication", response_model=AnalyzeCommunicationResponse)
async def analyze_communication(req: AnalyzeCommunicationRequest):
    return analyze_speech_communication(req)


@router.post("/generate-feedback")
async def generate_feedback(req: GenerateFeedbackRequest):
    try:
        topic_scores = {}
        for item in req.questionEvaluations:
            t = str(item.get("topic") or "General")
            topic_scores.setdefault(t, []).append(float(item.get("overallScore", 0)))
        avg_topics = {k: round(sum(v) / len(v), 1) for k, v in topic_scores.items()}
        avg_overall = (
            round(
                sum(float(item.get("overallScore", 0)) for item in req.questionEvaluations)
                / max(1, len(req.questionEvaluations)),
                1,
            )
            if req.questionEvaluations
            else 0.0
        )
        report = await generate_interview_report(
            GenerateReportRequest(
                field=req.field,
                category=req.category,
                difficulty=req.difficulty,
                overallScore=avg_overall,
                topicWiseScores=avg_topics,
                questionSummaries=req.questionEvaluations,
            )
        )
        return report
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/generate-report", response_model=GenerateReportResponse)
async def generate_report(req: GenerateReportRequest):
    try:
        return await generate_interview_report(req)
    except Exception as exc:
        raise _handle_service_error(exc)


@router.post("/recommend-topics", response_model=RecommendTopicsResponse)
async def recommend_topics(req: RecommendTopicsRequest):
    try:
        return await recommend_learning_topics(req)
    except Exception as exc:
        raise _handle_service_error(exc)
