from typing import Any, Dict, List, Optional


def get_performance_grade(score: Optional[float]) -> str:
    if score is None:
        return "Provisional"
    s = float(score)
    if s >= 90:
        return "Excellent"
    if s >= 75:
        return "Very Good"
    if s >= 60:
        return "Good"
    if s >= 40:
        return "Needs Improvement"
    return "Requires Significant Practice"


def calculate_interview_aggregate(
    questions: List[Dict[str, Any]],
    answers: List[Dict[str, Any]],
    evaluations: List[Dict[str, Any]],
) -> Dict[str, Any]:
    eval_by_qid = {str(ev["questionId"]): ev for ev in evaluations}
    ans_by_qid = {str(ans["questionId"]): ans for ans in answers}

    has_pending_or_failed = False
    total_score_sum = 0.0
    scored_count = 0
    attempted = 0
    skipped = 0

    technical_scores: List[float] = []
    coding_scores: List[float] = []
    communication_scores: List[float] = []
    topic_buckets: Dict[str, List[float]] = {}

    for q in questions:
        qid = str(q["_id"])
        ans = ans_by_qid.get(qid)
        ev = eval_by_qid.get(qid)
        topic = q.get("topic") or "General"

        if ans and ans.get("status") == "skipped":
            skipped += 1
            total_score_sum += 0.0
            scored_count += 1
            topic_buckets.setdefault(topic, []).append(0.0)
            continue

        if ans or ev:
            attempted += 1

        if not ev or ev.get("evaluationStatus") in ("pending", "failed"):
            if ans and ans.get("status") != "skipped":
                has_pending_or_failed = True
            continue

        q_score = float(ev["overallScore"])
        total_score_sum += q_score
        scored_count += 1
        topic_buckets.setdefault(topic, []).append(q_score)

        if q.get("questionType") == "coding":
            coding_scores.append(q_score)
        else:
            technical_scores.append(q_score)

        comm = ev.get("communicationAnalysis") or {}
        if comm.get("available") and isinstance(comm.get("communicationScore"), (int, float)):
            communication_scores.append(float(comm["communicationScore"]))

    def avg(arr: List[float]) -> Optional[float]:
        return round(sum(arr) / len(arr), 1) if arr else None

    overall_score = round(total_score_sum / scored_count, 1) if scored_count > 0 else 0.0
    topic_wise_scores = {t: avg(vals) for t, vals in topic_buckets.items()}

    return {
        "overallScore": overall_score,
        "performanceGrade": "Provisional" if has_pending_or_failed else get_performance_grade(overall_score),
        "reportStatus": "provisional" if has_pending_or_failed else "final",
        "technicalScore": avg(technical_scores),
        "codingScore": avg(coding_scores),
        "communicationScore": avg(communication_scores),
        "topicWiseScores": topic_wise_scores,
        "totalQuestions": len(questions),
        "questionsAttempted": attempted,
        "questionsSkipped": skipped,
    }
