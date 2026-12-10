import re
from collections import Counter
from typing import Dict, Optional

from app.schemas.models import AnalyzeCommunicationRequest, AnalyzeCommunicationResponse

FILLER_WORDS = [
    "um",
    "uh",
    "like",
    "basically",
    "actually",
    "literally",
    "you know",
    "sort of",
    "kind of",
    "i mean",
]


def analyze_speech_communication(payload: AnalyzeCommunicationRequest) -> AnalyzeCommunicationResponse:
    """Compute speech delivery metrics from real transcript & timing data. Never fabricates data."""
    transcript = (payload.transcript or "").strip()
    if not transcript:
        return AnalyzeCommunicationResponse(
            available=False,
            communicationScore=None,
            wordCount=0,
            claritySummary="No voice transcript was captured for this response.",
        )

    words = re.findall(r"\b[\w']+\b", transcript.lower())
    word_count = len(words)
    if word_count == 0:
        return AnalyzeCommunicationResponse(
            available=False,
            communicationScore=None,
            wordCount=0,
            claritySummary="Transcript contained no analyzable spoken words.",
        )

    lowered = transcript.lower()
    filler_counts: Dict[str, int] = {}
    total_fillers = 0
    for filler in FILLER_WORDS:
        matches = len(re.findall(rf"\b{re.escape(filler)}\b", lowered))
        if matches > 0:
            filler_counts[filler] = matches
            total_fillers += matches

    wpm: Optional[float] = None
    if payload.durationSeconds and payload.durationSeconds > 3:
        wpm = round((word_count / payload.durationSeconds) * 60.0, 1)

    # Repetition metric: ratio of unique content words to total words
    unique_ratio = len(set(words)) / max(1, word_count)
    repetition_score = round(min(100.0, max(25.0, unique_ratio * 130.0)), 1)

    # Compute communication score transparently from supported metrics
    score = 88.0
    filler_ratio = total_fillers / max(1, word_count)
    score -= min(30.0, filler_ratio * 220.0)

    if wpm is not None:
        if wpm < 85 or wpm > 185:
            score -= 10.0
        elif 110 <= wpm <= 160:
            score += 4.0

    if payload.longPauseCount:
        score -= min(15.0, payload.longPauseCount * 3.5)

    if word_count < 15:
        score -= 12.0

    if repetition_score < 55:
        score -= 8.0

    final_score = round(max(0.0, min(100.0, score)), 1)

    notes = []
    if wpm is not None:
        notes.append(f"Pace: {wpm} WPM")
    if total_fillers > 0:
        notes.append(f"Filler words detected: {total_fillers}")
    else:
        notes.append("Minimal filler words")
    if payload.longPauseCount:
        notes.append(f"Long pauses: {payload.longPauseCount}")

    return AnalyzeCommunicationResponse(
        available=True,
        communicationScore=final_score,
        wordCount=word_count,
        wordsPerMinute=wpm,
        fillerWordCount=total_fillers,
        fillerWordsDetected=filler_counts,
        longPauses=payload.longPauseCount,
        repetitionScore=repetition_score,
        claritySummary=" | ".join(notes),
    )
