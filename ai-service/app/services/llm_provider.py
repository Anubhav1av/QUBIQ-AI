import ast
import asyncio
import json
import logging
import random
import re
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

import httpx

from app.config.settings import settings

logger = logging.getLogger("ai-service.llm")

ALLOWED_PROVIDERS = ("gemini", "groq")


def _sanitize_error_text(text: Any) -> str:
    """Scrub any potential API keys, bearer tokens, or secret query params from error messages."""
    raw = str(text or "")
    raw = re.sub(r"([?&]key=)[^&\s\"']+", r"\1[REDACTED]", raw, flags=re.IGNORECASE)
    raw = re.sub(r"(Bearer\s+)[A-Za-z0-9._\-]+", r"\1[REDACTED]", raw, flags=re.IGNORECASE)
    raw = re.sub(r"\b(gsk_[A-Za-z0-9_\-]+|AIza[A-Za-z0-9_\-]+|AQ\.[A-Za-z0-9_\-]+)\b", "[REDACTED]", raw)
    return raw[:400]


def _parse_retry_after_seconds(headers: Optional[httpx.Headers], body_text: str = "") -> Optional[float]:
    if headers:
        ra = headers.get("retry-after") or headers.get("Retry-After")
        if ra:
            try:
                val = float(ra.strip())
                if val > 0:
                    return min(val, 3600.0)
            except ValueError:
                pass
    match = re.search(r'"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"', body_text or "")
    if match:
        try:
            return min(float(match.group(1)), 3600.0)
        except ValueError:
            pass
    groq_match = re.search(r"try again in\s+(\d+(?:\.\d+)?)s", body_text or "", re.IGNORECASE)
    if groq_match:
        try:
            return min(float(groq_match.group(1)) + 1.0, 3600.0)
        except ValueError:
            pass
    return None


@dataclass
class LLMMetadata:
    provider: str
    model: str
    duration_ms: int = 0
    fallback_used: bool = False
    fallback_reason: str = ""
    retry_count: int = 0
    token_usage: Dict[str, int] = field(default_factory=dict)


@dataclass
class ProviderHealthState:
    name: str
    available: Optional[bool] = None
    consecutive_failures: int = 0
    cooldown_until: float = 0.0
    circuit_open_until: float = 0.0
    last_model: str = ""
    last_error: str = ""
    last_success_at: Optional[str] = None
    total_requests: int = 0
    total_failures: int = 0


_PROVIDER_STATES: Dict[str, ProviderHealthState] = {
    "gemini": ProviderHealthState(name="gemini"),
    "groq": ProviderHealthState(name="groq"),
}
_MODEL_COOLDOWN_UNTIL: Dict[str, float] = {}


def reset_provider_states() -> None:
    """Reset runtime cooldowns and circuit-breaker states (used in tests and clean resets)."""
    _MODEL_COOLDOWN_UNTIL.clear()
    for name in ALLOWED_PROVIDERS:
        _PROVIDER_STATES[name] = ProviderHealthState(name=name)


def get_ai_providers_health() -> Dict[str, Any]:
    """Return safe AI provider configuration & health status without calling external APIs or exposing keys."""
    now = time.monotonic()
    order = [
        p.strip().lower()
        for p in (settings.llm_provider_order or "gemini,groq").split(",")
        if p.strip().lower() in ALLOWED_PROVIDERS
    ] or ["gemini", "groq"]

    def _entry(name: str, configured: bool, model: str, fallbacks: List[str]) -> Dict[str, Any]:
        st = _PROVIDER_STATES.get(name, ProviderHealthState(name=name))
        cooldown_rem = max(0, round(max(st.cooldown_until, st.circuit_open_until) - now))
        return {
            "configured": configured,
            "model": model,
            "fallbackModels": fallbacks,
            "available": st.available if configured else False,
            "inCooldown": cooldown_rem > 0,
            "cooldownRemainingSeconds": cooldown_rem,
            "circuitOpen": st.circuit_open_until > now,
            "consecutiveFailures": st.consecutive_failures,
            "lastModelUsed": st.last_model or None,
            "lastSuccessAt": st.last_success_at,
            "lastError": st.last_error or None,
        }

    gemini_fallbacks = [m.strip() for m in (settings.llm_fallback_models or "").split(",") if m.strip()]
    groq_fallbacks = [m.strip() for m in (settings.groq_fallback_models or "").split(",") if m.strip()]
    return {
        "providerOrder": order,
        "gemini": _entry(
            "gemini",
            bool(settings.llm_api_key.strip()),
            settings.llm_model or "gemini-3.5-flash-lite",
            gemini_fallbacks,
        ),
        "groq": _entry(
            "groq",
            bool(settings.groq_api_key.strip()),
            settings.groq_model or "openai/gpt-oss-120b",
            groq_fallbacks,
        ),
    }


class LLMConfigurationError(RuntimeError):
    """Raised when no LLM provider has required credentials configured."""


class LLMInvocationError(RuntimeError):
    """Raised when an upstream LLM provider fails after bounded retries."""


class LLMAuthenticationError(LLMInvocationError):
    """Raised when an LLM provider rejects the configured API credentials."""


class LLMQuotaExhaustedError(LLMInvocationError):
    """Raised when an upstream LLM provider rejects requests due to quota/rate limits."""

    def __init__(self, message: str, retry_after_seconds: Optional[float] = None):
        super().__init__(message)
        self.retry_after_seconds = retry_after_seconds


class LLMTimeoutError(LLMInvocationError):
    """Raised when upstream LLM requests exceed the time budget."""


class LLMStructuredOutputError(LLMInvocationError):
    """Raised when an LLM returns malformed JSON or schema-invalid structured output."""


def _extract_json_object(raw_text: str) -> Dict[str, Any]:
    """Parse strict or mildly malformed JSON from an LLM response."""
    cleaned = (raw_text or "").strip()
    candidates = [cleaned]

    # Try outer JSON braces before checking code fences (a valid JSON value may contain inner ```code``` blocks)
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        candidates.append(cleaned[start : end + 1])

    if cleaned.startswith("```"):
        fence_match = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", cleaned, re.IGNORECASE)
        if fence_match:
            inner = fence_match.group(1).strip()
            candidates.insert(0, inner)

    for cand in candidates:
        for attempt_str in (cand, re.sub(r",\s*([}\]])", r"\1", cand)):
            try:
                parsed = json.loads(attempt_str)
                return parsed if isinstance(parsed, dict) else {"items": parsed}
            except json.JSONDecodeError:
                pass
            try:
                parsed = ast.literal_eval(attempt_str)
                if isinstance(parsed, dict):
                    return parsed
                if isinstance(parsed, list):
                    return {"items": parsed}
            except (ValueError, SyntaxError):
                pass

    logger.warning("Failed to parse LLM JSON output. Preview: %s", cleaned[:200])
    raise LLMStructuredOutputError("LLM response did not contain valid JSON.")


class BaseLLMProvider(ABC):
    provider_name: str = "base"

    @abstractmethod
    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
    ) -> Dict[str, Any]:
        raise NotImplementedError


async def _post_with_retries(
    url: str,
    headers: Dict[str, str],
    payload: Dict[str, Any],
    timeout: float,
    max_retries: int,
    extractor: Callable[[Dict[str, Any]], str],
    token_extractor: Optional[Callable[[Dict[str, Any]], Dict[str, int]]] = None,
    deadline_ts: Optional[float] = None,
) -> Tuple[Dict[str, Any], int, Dict[str, int]]:
    last_error: Optional[Exception] = None
    retries_used = 0
    active_payload = dict(payload)
    async with httpx.AsyncClient(timeout=timeout) as client:
        for attempt in range(max_retries + 2):
            if deadline_ts is not None and time.monotonic() >= deadline_ts:
                raise LLMTimeoutError("Request deadline exceeded before upstream attempt.")
            try:
                req_timeout = timeout
                if deadline_ts is not None:
                    req_timeout = max(2.0, min(float(timeout), deadline_ts - time.monotonic()))
                response = await client.post(url, headers=headers, json=active_payload, timeout=req_timeout)
                if response.status_code in (401, 403):
                    raise LLMAuthenticationError(
                        f"Upstream LLM authentication failed (HTTP {response.status_code})."
                    )
                if response.status_code == 400 and "json_validate_failed" in response.text and "response_format" in active_payload:
                    logger.warning("Groq json_validate_failed; retrying without strict response_format.")
                    active_payload = {k: v for k, v in active_payload.items() if k != "response_format"}
                    retries_used += 1
                    continue
                if response.status_code == 429:
                    ra = _parse_retry_after_seconds(response.headers, response.text[:500])
                    raise LLMQuotaExhaustedError(
                        _sanitize_error_text(f"Upstream LLM HTTP 429: {response.text[:250]}"),
                        retry_after_seconds=ra,
                    )
                if response.status_code >= 500:
                    raise LLMInvocationError(
                        _sanitize_error_text(
                            f"Upstream LLM HTTP {response.status_code}: {response.text[:250]}"
                        )
                    )
                if response.status_code >= 400:
                    raise LLMInvocationError(
                        _sanitize_error_text(
                            f"LLM API rejected request ({response.status_code}): {response.text[:250]}"
                        )
                    )
                body = response.json()
                raw_text = extractor(body)
                parsed = _extract_json_object(raw_text)
                usage = token_extractor(body) if token_extractor else {}
                return parsed, retries_used, usage
            except LLMAuthenticationError:
                raise
            except (
                httpx.TimeoutException,
                httpx.TransportError,
                LLMQuotaExhaustedError,
                LLMStructuredOutputError,
                LLMInvocationError,
                ValueError,
            ) as exc:
                last_error = exc
                if isinstance(exc, LLMQuotaExhaustedError) and attempt >= max_retries:
                    raise
                if attempt < max_retries:
                    retries_used += 1
                    base_sleep = (
                        min(exc.retry_after_seconds, 4.0)
                        if isinstance(exc, LLMQuotaExhaustedError) and exc.retry_after_seconds
                        else min(4.0, (1.2 * (2**attempt)) + random.uniform(0.05, 0.35))
                    )
                    if deadline_ts is not None and (time.monotonic() + base_sleep) >= deadline_ts:
                        break
                    logger.warning("LLM attempt %s failed (%s); retrying in %.2fs.", attempt + 1, _sanitize_error_text(exc), base_sleep)
                    await asyncio.sleep(base_sleep)
                else:
                    break

    if isinstance(last_error, LLMQuotaExhaustedError):
        raise last_error
    if isinstance(last_error, LLMStructuredOutputError):
        raise last_error
    if isinstance(last_error, httpx.TimeoutException):
        raise LLMTimeoutError("Upstream LLM request timed out.")
    raise LLMInvocationError(_sanitize_error_text(f"LLM generation failed after retries: {last_error}"))


def _extract_gemini_tokens(data: Dict[str, Any]) -> Dict[str, int]:
    meta = data.get("usageMetadata") or {}
    if not isinstance(meta, dict):
        return {}
    return {
        "promptTokens": int(meta.get("promptTokenCount") or 0),
        "completionTokens": int(meta.get("candidatesTokenCount") or 0),
        "totalTokens": int(meta.get("totalTokenCount") or 0),
    }


def _extract_openai_tokens(data: Dict[str, Any]) -> Dict[str, int]:
    usage = data.get("usage") or {}
    if not isinstance(usage, dict):
        return {}
    return {
        "promptTokens": int(usage.get("prompt_tokens") or 0),
        "completionTokens": int(usage.get("completion_tokens") or 0),
        "totalTokens": int(usage.get("total_tokens") or 0),
    }


class GeminiLLMProvider(BaseLLMProvider):
    provider_name = "gemini"

    def __init__(
        self,
        api_key: str,
        model: str,
        timeout: int,
        max_retries: int,
        fallback_models: Optional[List[str]] = None,
    ):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.max_retries = max_retries
        self.fallback_models = [m for m in (fallback_models or []) if m and m != model]
        self.last_metadata: Optional[LLMMetadata] = None

    async def generate_json_with_meta(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
        deadline_ts: Optional[float] = None,
        max_models_to_try: int = 2,
    ) -> Tuple[Dict[str, Any], LLMMetadata]:
        if not self.api_key:
            raise LLMConfigurationError("Gemini API key is not configured.")

        payload = {
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
            },
        }
        now = time.monotonic()
        models_to_try = [m for m in ([self.model] + self.fallback_models) if m]
        active_models = [
            m for m in models_to_try if _MODEL_COOLDOWN_UNTIL.get(f"gemini:{m}", 0.0) <= now
        ]
        if not active_models:
            raise LLMQuotaExhaustedError(
                "All configured Gemini models are temporarily in cooldown due to quota limits."
            )

        last_err: Optional[Exception] = None
        saw_quota = False
        saw_timeout = False
        total_retries = 0
        max_retry_after: Optional[float] = None

        for candidate_model in active_models[:max_models_to_try]:
            if deadline_ts is not None and time.monotonic() >= deadline_ts:
                saw_timeout = True
                break

            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{candidate_model}:generateContent?key={self.api_key}"
            )
            if candidate_model.startswith("gemma"):
                model_payload = {
                    "contents": [
                        {
                            "role": "user",
                            "parts": [
                                {"text": f"{system_prompt}\n\nReturn ONLY valid JSON.\n\n{user_prompt}"}
                            ],
                        }
                    ],
                    "generationConfig": {"temperature": temperature},
                }
            else:
                model_payload = payload

            t0 = time.monotonic()
            try:
                parsed, retries, usage = await _post_with_retries(
                    url=url,
                    headers={"Content-Type": "application/json"},
                    payload=model_payload,
                    timeout=self.timeout,
                    max_retries=0 if len(active_models[:max_models_to_try]) > 1 else self.max_retries,
                    extractor=lambda data: data["candidates"][0]["content"]["parts"][0]["text"],
                    token_extractor=_extract_gemini_tokens,
                    deadline_ts=deadline_ts,
                )
                meta = LLMMetadata(
                    provider="gemini",
                    model=candidate_model,
                    duration_ms=round((time.monotonic() - t0) * 1000),
                    retry_count=total_retries + retries,
                    token_usage=usage,
                )
                self.last_metadata = meta
                return parsed, meta
            except LLMAuthenticationError:
                raise
            except LLMQuotaExhaustedError as exc:
                last_err = exc
                saw_quota = True
                cooldown_s = exc.retry_after_seconds or float(settings.llm_provider_cooldown_seconds)
                max_retry_after = max(max_retry_after or 0.0, cooldown_s)
                _MODEL_COOLDOWN_UNTIL[f"gemini:{candidate_model}"] = time.monotonic() + cooldown_s
                logger.warning("Gemini model %s quota exhausted; cooling down for %.0fs.", candidate_model, cooldown_s)
                continue
            except (LLMTimeoutError, httpx.TimeoutException) as exc:
                last_err = exc
                saw_timeout = True
                logger.warning("Gemini model %s timed out; trying fallback if available.", candidate_model)
                continue
            except (LLMStructuredOutputError, LLMInvocationError) as exc:
                last_err = exc
                total_retries += 1
                logger.warning("Gemini model %s failed (%s); trying fallback if available.", candidate_model, _sanitize_error_text(exc))
                continue

        if isinstance(last_err, LLMStructuredOutputError) and not saw_quota and not saw_timeout:
            raise last_err
        if saw_quota and not saw_timeout:
            raise LLMQuotaExhaustedError(
                "Gemini API usage limit reached.",
                retry_after_seconds=max_retry_after,
            )
        if saw_timeout:
            raise LLMTimeoutError("Gemini request exceeded time budget.")
        raise LLMInvocationError(_sanitize_error_text(f"Gemini models failed: {last_err}"))

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
    ) -> Dict[str, Any]:
        parsed, _ = await self.generate_json_with_meta(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
        )
        return parsed


class GroqLLMProvider(BaseLLMProvider):
    """Official Groq OpenAI-compatible Chat Completions provider with JSON mode & rate-limit handling."""

    provider_name = "groq"

    def __init__(
        self,
        api_key: str,
        model: str = "openai/gpt-oss-120b",
        timeout: int = 20,
        max_retries: int = 1,
        fallback_models: Optional[List[str]] = None,
        base_url: str = "https://api.groq.com/openai/v1",
    ):
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.max_retries = max_retries
        self.fallback_models = [m for m in (fallback_models or []) if m and m != model]
        self.base_url = (base_url or "https://api.groq.com/openai/v1").rstrip("/")
        self.last_metadata: Optional[LLMMetadata] = None

    async def generate_json_with_meta(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
        deadline_ts: Optional[float] = None,
    ) -> Tuple[Dict[str, Any], LLMMetadata]:
        if not self.api_key:
            raise LLMConfigurationError("GROQ_API_KEY is not configured.")

        safe_system = system_prompt if "json" in system_prompt.lower() else f"{system_prompt}\nReturn strict JSON."
        now = time.monotonic()
        models_to_try = [m for m in ([self.model] + self.fallback_models) if m]
        active_models = [
            m for m in models_to_try if _MODEL_COOLDOWN_UNTIL.get(f"groq:{m}", 0.0) <= now
        ]
        if not active_models:
            raise LLMQuotaExhaustedError(
                "All configured Groq models are temporarily in cooldown due to rate limits."
            )

        url = f"{self.base_url}/chat/completions"
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }

        last_err: Optional[Exception] = None
        saw_quota = False
        saw_timeout = False
        total_retries = 0
        max_retry_after: Optional[float] = None

        for candidate_model in active_models[:3]:
            if deadline_ts is not None and time.monotonic() >= deadline_ts:
                saw_timeout = True
                break

            payload = {
                "model": candidate_model,
                "temperature": temperature,
                "max_tokens": 8192,
                "response_format": {"type": "json_object"},
                "messages": [
                    {"role": "system", "content": safe_system},
                    {"role": "user", "content": user_prompt},
                ],
            }
            t0 = time.monotonic()
            try:
                parsed, retries, usage = await _post_with_retries(
                    url=url,
                    headers=headers,
                    payload=payload,
                    timeout=self.timeout,
                    max_retries=self.max_retries,
                    extractor=lambda data: data["choices"][0]["message"]["content"],
                    token_extractor=_extract_openai_tokens,
                    deadline_ts=deadline_ts,
                )
                meta = LLMMetadata(
                    provider="groq",
                    model=candidate_model,
                    duration_ms=round((time.monotonic() - t0) * 1000),
                    retry_count=total_retries + retries,
                    token_usage=usage,
                )
                self.last_metadata = meta
                return parsed, meta
            except LLMAuthenticationError:
                raise
            except LLMQuotaExhaustedError as exc:
                last_err = exc
                saw_quota = True
                cooldown_s = exc.retry_after_seconds or float(settings.llm_provider_cooldown_seconds)
                max_retry_after = max(max_retry_after or 0.0, cooldown_s)
                _MODEL_COOLDOWN_UNTIL[f"groq:{candidate_model}"] = time.monotonic() + cooldown_s
                logger.warning("Groq model %s rate-limited; trying fallback model if available.", candidate_model)
                continue
            except (LLMTimeoutError, httpx.TimeoutException) as exc:
                last_err = exc
                saw_timeout = True
                logger.warning("Groq model %s timed out; trying fallback model if available.", candidate_model)
                continue
            except (LLMStructuredOutputError, LLMInvocationError) as exc:
                last_err = exc
                total_retries += 1
                logger.warning("Groq model %s failed (%s); trying fallback model if available.", candidate_model, _sanitize_error_text(exc))
                continue

        if isinstance(last_err, LLMStructuredOutputError) and not saw_quota and not saw_timeout:
            raise last_err
        if saw_quota and not saw_timeout:
            raise LLMQuotaExhaustedError(
                "Groq API rate limit reached.",
                retry_after_seconds=max_retry_after,
            )
        if saw_timeout:
            raise LLMTimeoutError("Groq request exceeded time budget.")
        raise LLMInvocationError(_sanitize_error_text(f"Groq models failed: {last_err}"))

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
    ) -> Dict[str, Any]:
        parsed, _ = await self.generate_json_with_meta(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
        )
        return parsed


class LLMProviderManager(BaseLLMProvider):
    """Unified provider orchestrator enforcing Gemini -> Groq fallback, cooldowns, circuit breaker & time budget."""

    provider_name = "manager"

    def __init__(
        self,
        gemini_provider: Optional[GeminiLLMProvider] = None,
        groq_provider: Optional[GroqLLMProvider] = None,
        provider_order: Optional[List[str]] = None,
        max_total_seconds: Optional[int] = None,
        cooldown_seconds: Optional[int] = None,
        circuit_breaker_threshold: Optional[int] = None,
    ):
        self.gemini_provider = gemini_provider
        self.groq_provider = groq_provider
        self.provider_order = [
            p.lower().strip()
            for p in (provider_order or ["gemini", "groq"])
            if p.lower().strip() in ALLOWED_PROVIDERS
        ] or ["gemini", "groq"]
        self.max_total_seconds = max(10, int(max_total_seconds or settings.llm_max_total_seconds))
        self.cooldown_seconds = max(10, int(cooldown_seconds or settings.llm_provider_cooldown_seconds))
        self.circuit_breaker_threshold = max(
            1, int(circuit_breaker_threshold or settings.llm_circuit_breaker_threshold)
        )
        self.last_metadata: Optional[LLMMetadata] = None

    def _get_provider(self, name: str) -> Optional[BaseLLMProvider]:
        if name == "gemini":
            return self.gemini_provider
        if name == "groq":
            return self.groq_provider
        return None

    def _is_configured(self, name: str) -> bool:
        prov = self._get_provider(name)
        if prov is None:
            return False
        return bool(getattr(prov, "api_key", "mock-key"))

    def _record_success(self, name: str, model: str) -> None:
        st = _PROVIDER_STATES[name]
        st.available = True
        st.consecutive_failures = 0
        st.cooldown_until = 0.0
        st.circuit_open_until = 0.0
        st.last_model = model
        st.last_error = ""
        st.last_success_at = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        st.total_requests += 1

    def _record_failure(self, name: str, exc: Exception) -> str:
        st = _PROVIDER_STATES[name]
        st.available = False
        st.consecutive_failures += 1
        st.total_requests += 1
        st.total_failures += 1
        reason = _sanitize_error_text(exc)
        st.last_error = reason

        now = time.monotonic()
        if isinstance(exc, LLMQuotaExhaustedError):
            cd = exc.retry_after_seconds or float(self.cooldown_seconds)
            st.cooldown_until = max(st.cooldown_until, now + cd)
        elif isinstance(exc, LLMAuthenticationError):
            st.cooldown_until = max(st.cooldown_until, now + float(self.cooldown_seconds))

        if st.consecutive_failures >= self.circuit_breaker_threshold:
            st.circuit_open_until = max(st.circuit_open_until, now + float(self.cooldown_seconds))
            logger.warning(
                "Circuit breaker opened for provider=%s for %ss after %d consecutive failures.",
                name,
                self.cooldown_seconds,
                st.consecutive_failures,
            )
        return reason

    async def _invoke_single_provider(
        self,
        name: str,
        provider: BaseLLMProvider,
        system_prompt: str,
        user_prompt: str,
        temperature: float,
        provider_deadline: float,
        has_secondary: bool,
    ) -> Tuple[Dict[str, Any], LLMMetadata]:
        if isinstance(provider, GeminiLLMProvider):
            max_models = 2 if has_secondary else 4
            return await provider.generate_json_with_meta(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                temperature=temperature,
                deadline_ts=provider_deadline,
                max_models_to_try=max_models,
            )
        if isinstance(provider, GroqLLMProvider):
            return await provider.generate_json_with_meta(
                system_prompt=system_prompt,
                user_prompt=user_prompt,
                temperature=temperature,
                deadline_ts=provider_deadline,
            )
        # Support custom BaseLLMProvider mocks cleanly in tests
        t0 = time.monotonic()
        parsed = await provider.generate_json(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
        )
        return parsed, LLMMetadata(
            provider=getattr(provider, "provider_name", name),
            model=getattr(provider, "model", "mock"),
            duration_ms=round((time.monotonic() - t0) * 1000),
        )

    async def generate_json_with_meta(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
        operation: str = "llm_call",
        validator: Optional[Callable[[Dict[str, Any]], bool]] = None,
        on_stage: Optional[Callable[[str], Awaitable[None]]] = None,
    ) -> Tuple[Dict[str, Any], LLMMetadata]:
        configured_order = [p for p in self.provider_order if self._is_configured(p)]
        if not configured_order:
            raise LLMConfigurationError(
                "No AI provider API key is configured. Set LLM_API_KEY (Gemini) or GROQ_API_KEY (Groq) in ai-service/.env."
            )

        now = time.monotonic()
        eligible = []
        skipped_cooldown: List[str] = []
        for pname in configured_order:
            st = _PROVIDER_STATES[pname]
            if max(st.cooldown_until, st.circuit_open_until) > now:
                skipped_cooldown.append(pname)
            else:
                eligible.append(pname)

        if not eligible:
            if all(
                "quota" in (_PROVIDER_STATES[p].last_error or "").lower()
                or "429" in (_PROVIDER_STATES[p].last_error or "").lower()
                for p in skipped_cooldown
            ):
                raise LLMQuotaExhaustedError(
                    "All configured AI providers have temporarily reached their rate/quota limits. Please retry shortly."
                )
            raise LLMInvocationError(
                "AI services are temporarily cooling down after repeated errors. Please retry shortly."
            )

        global_deadline = time.monotonic() + float(self.max_total_seconds)
        fallback_reason = ""
        fallback_used = bool(skipped_cooldown and eligible[0] != configured_order[0])
        if fallback_used and on_stage:
            await on_stage("Connecting to an alternative AI service...")

        last_err: Optional[Exception] = None
        saw_quota = False
        saw_timeout = False

        for idx, pname in enumerate(eligible):
            remaining_budget = global_deadline - time.monotonic()
            if remaining_budget <= 1.0:
                saw_timeout = True
                break

            has_next = idx < (len(eligible) - 1)
            # Reserve at least 40% of remaining budget for fallback provider if another provider exists
            provider_deadline = (
                time.monotonic() + max(8.0, remaining_budget * 0.58)
                if has_next
                else global_deadline
            )
            provider_impl = self._get_provider(pname)
            assert provider_impl is not None

            if idx > 0:
                fallback_used = True
                if on_stage:
                    await on_stage("Connecting to an alternative AI service...")

            try:
                parsed, meta = await self._invoke_single_provider(
                    name=pname,
                    provider=provider_impl,
                    system_prompt=system_prompt,
                    user_prompt=user_prompt,
                    temperature=temperature,
                    provider_deadline=provider_deadline,
                    has_secondary=has_next,
                )

                if validator and not validator(parsed):
                    raise LLMStructuredOutputError(
                        f"Structured output validation failed for provider {pname}."
                    )

                self._record_success(pname, meta.model)
                meta.fallback_used = fallback_used
                meta.fallback_reason = fallback_reason
                self.last_metadata = meta
                logger.info(
                    "ai_call operation=%s provider=%s model=%s duration_ms=%d status=success fallback_used=%s fallback_reason=%s retries=%d tokens=%s",
                    operation,
                    meta.provider,
                    meta.model,
                    meta.duration_ms,
                    meta.fallback_used,
                    meta.fallback_reason or "none",
                    meta.retry_count,
                    json.dumps(meta.token_usage) if meta.token_usage else "{}",
                )
                return parsed, meta
            except (
                LLMAuthenticationError,
                LLMQuotaExhaustedError,
                LLMTimeoutError,
                LLMStructuredOutputError,
                LLMInvocationError,
                ValueError,
            ) as exc:
                last_err = exc
                if isinstance(exc, LLMQuotaExhaustedError):
                    saw_quota = True
                elif isinstance(exc, LLMTimeoutError):
                    saw_timeout = True
                reason = self._record_failure(pname, exc)
                fallback_reason = f"{pname}: {reason}"
                logger.warning(
                    "ai_call operation=%s provider=%s status=failed fallback_reason=%s next_provider=%s",
                    operation,
                    pname,
                    reason,
                    eligible[idx + 1] if has_next else "none",
                )
                if has_next and on_stage:
                    await on_stage("AI service is temporarily busy...")
                continue

        if isinstance(last_err, LLMQuotaExhaustedError) or (saw_quota and not saw_timeout):
            raise LLMQuotaExhaustedError(
                "All AI providers have reached their usage limit. Please try again after the quota resets."
            )
        if saw_timeout or isinstance(last_err, LLMTimeoutError):
            raise LLMTimeoutError("AI processing is taking longer than expected. Please retry.")
        if isinstance(last_err, LLMAuthenticationError):
            raise LLMAuthenticationError("AI service authentication failed. Please check configured API keys.")
        raise LLMInvocationError(
            _sanitize_error_text(f"Unable to connect to the AI services. Please retry. ({last_err})")
        )

    async def generate_json(
        self,
        system_prompt: str,
        user_prompt: str,
        temperature: float = 0.4,
    ) -> Dict[str, Any]:
        parsed, _ = await self.generate_json_with_meta(
            system_prompt=system_prompt,
            user_prompt=user_prompt,
            temperature=temperature,
        )
        return parsed


def get_llm_provider() -> LLMProviderManager:
    gemini_key = settings.llm_api_key.strip()
    groq_key = settings.groq_api_key.strip()

    if not gemini_key and not groq_key:
        raise LLMConfigurationError(
            "Neither Gemini LLM_API_KEY nor Groq GROQ_API_KEY is configured in ai-service/.env."
        )

    gemini_fallbacks = [m.strip() for m in (settings.llm_fallback_models or "").split(",") if m.strip()]
    groq_fallbacks = [m.strip() for m in (settings.groq_fallback_models or "").split(",") if m.strip()]

    gemini_prov = (
        GeminiLLMProvider(
            api_key=gemini_key,
            model=settings.llm_model or "gemini-3.5-flash-lite",
            timeout=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
            fallback_models=gemini_fallbacks,
        )
        if gemini_key
        else None
    )
    groq_prov = (
        GroqLLMProvider(
            api_key=groq_key,
            model=settings.groq_model or "openai/gpt-oss-120b",
            timeout=settings.llm_timeout_seconds,
            max_retries=settings.llm_max_retries,
            fallback_models=groq_fallbacks,
            base_url=settings.groq_base_url or "https://api.groq.com/openai/v1",
        )
        if groq_key
        else None
    )

    order = [
        p.strip().lower()
        for p in (settings.llm_provider_order or "gemini,groq").split(",")
        if p.strip().lower() in ALLOWED_PROVIDERS
    ] or ["gemini", "groq"]

    return LLMProviderManager(
        gemini_provider=gemini_prov,
        groq_provider=groq_prov,
        provider_order=order,
        max_total_seconds=settings.llm_max_total_seconds,
        cooldown_seconds=settings.llm_provider_cooldown_seconds,
        circuit_breaker_threshold=settings.llm_circuit_breaker_threshold,
    )
