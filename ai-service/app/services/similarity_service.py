import hashlib
import math
import re
from collections import Counter
from typing import Dict, List, Optional, Tuple

from app.config.settings import settings
from app.schemas.models import DuplicateCheckResult

STOPWORDS = {
    "a", "an", "the", "is", "are", "was", "were", "be", "been", "being",
    "in", "on", "at", "to", "for", "of", "with", "by", "from", "and", "or",
    "what", "how", "why", "when", "where", "which", "explain", "describe",
    "tell", "me", "about", "you", "your", "can", "could", "would", "please",
    "difference", "between",
}


def normalize_question_text(text: str) -> str:
    """Lowercase, remove punctuation/boilerplate filler, and normalize whitespace."""
    lowered = text.lower().strip()
    cleaned = re.sub(r"[^a-z0-9\s+#]", " ", lowered)
    tokens = [tok for tok in cleaned.split() if tok and tok not in STOPWORDS]
    return " ".join(tokens)


def generate_question_fingerprint(text: str) -> str:
    """Deterministic SHA-256 fingerprint of normalized question text."""
    normalized = normalize_question_text(text)
    return hashlib.sha256(normalized.encode("utf-8")).hexdigest()


def _ngrams(tokens: List[str]) -> List[str]:
    unigrams = tokens
    bigrams = [f"{tokens[i]}_{tokens[i + 1]}" for i in range(len(tokens) - 1)]
    return unigrams + bigrams


def _jaccard_similarity(text_a: str, text_b: str) -> float:
    tokens_a = set(normalize_question_text(text_a).split())
    tokens_b = set(normalize_question_text(text_b).split())
    if not tokens_a or not tokens_b:
        return 0.0
    return len(tokens_a & tokens_b) / len(tokens_a | tokens_b)


def _tfidf_cosine_scores(query_text: str, docs: List[str]) -> List[float]:
    tokenized_docs = [_ngrams(normalize_question_text(d).split()) for d in [query_text] + docs]
    n_docs = len(tokenized_docs)
    df: Counter = Counter()
    for doc_tokens in tokenized_docs:
        for term in set(doc_tokens):
            df[term] += 1

    def tfidf_vector(tokens: List[str]) -> Dict[str, float]:
        tf = Counter(tokens)
        total = max(1, len(tokens))
        return {
            term: (count / total) * (math.log((1 + n_docs) / (1 + df[term])) + 1.0)
            for term, count in tf.items()
        }

    q_vec = tfidf_vector(tokenized_docs[0])
    q_norm = math.sqrt(sum(v * v for v in q_vec.values()))
    if q_norm == 0:
        return [0.0] * len(docs)

    scores: List[float] = []
    for doc_tokens in tokenized_docs[1:]:
        d_vec = tfidf_vector(doc_tokens)
        d_norm = math.sqrt(sum(v * v for v in d_vec.values()))
        if d_norm == 0:
            scores.append(0.0)
            continue
        dot = sum(val * d_vec.get(term, 0.0) for term, val in q_vec.items())
        scores.append(dot / (q_norm * d_norm))
    return scores


def compute_max_similarity(
    candidate: str,
    corpus: List[str],
) -> Tuple[float, Optional[str]]:
    """Compute highest similarity between candidate and any question in corpus."""
    if not corpus:
        return 0.0, None

    cand_fp = generate_question_fingerprint(candidate)
    for existing in corpus:
        if generate_question_fingerprint(existing) == cand_fp:
            return 1.0, existing

    cosine_scores = _tfidf_cosine_scores(candidate, corpus)
    max_sim = 0.0
    matched: Optional[str] = None
    for idx, cos_val in enumerate(cosine_scores):
        jacc = _jaccard_similarity(candidate, corpus[idx])
        combined = max(cos_val, jacc)
        if combined > max_sim:
            max_sim = combined
            matched = corpus[idx]

    return round(max_sim, 4), matched


def check_duplicates_against_history(
    candidate_questions: List[str],
    historical_questions: List[str],
    threshold: Optional[float] = None,
) -> List[DuplicateCheckResult]:
    cutoff = threshold if threshold is not None else settings.similarity_threshold
    seen_corpus = list(historical_questions)
    results: List[DuplicateCheckResult] = []

    for question in candidate_questions:
        normalized = normalize_question_text(question)
        fingerprint = generate_question_fingerprint(question)
        max_sim, matched = compute_max_similarity(question, seen_corpus)
        is_dup = max_sim >= cutoff
        results.append(
            DuplicateCheckResult(
                question=question,
                normalizedQuestion=normalized,
                questionFingerprint=fingerprint,
                isDuplicate=is_dup,
                maxSimilarity=max_sim,
                matchedQuestion=matched if is_dup else None,
            )
        )
        if not is_dup:
            seen_corpus.append(question)

    return results
