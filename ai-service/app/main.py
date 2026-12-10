import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Deque, Dict

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config.database import close_db, connect_db, ping_db
from app.config.settings import settings
from app.services.llm_provider import get_ai_providers_health
from app.routers.ai_router import router as ai_router
from app.routers.analytics_router import router as analytics_router
from app.routers.auth_router import router as auth_router
from app.routers.code_router import router as code_router
from app.routers.interview_router import router as interview_router
from app.routers.resume_router import router as resume_router
from app.routers.user_router import router as user_router
from app.utils.security import ApiError

logging.basicConfig(
    level=getattr(logging, settings.log_level.upper(), logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai-service.main")

# Simple sliding-window in-memory rate limiters
_api_hits: Dict[str, Deque[float]] = defaultdict(deque)
_auth_hits: Dict[str, Deque[float]] = defaultdict(deque)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    try:
        await connect_db()
    except Exception as exc:
        logger.warning("MongoDB connection deferred/unavailable at startup: %s", exc)
    yield
    await close_db()


app = FastAPI(
    title="AI Mock Interview System - Unified Backend & AI Service",
    version="2.0.0",
    description="Unified FastAPI server for authentication, MongoDB persistence, code execution, and AI interview processing.",
    lifespan=lifespan,
)

allowed_origins = {
    settings.frontend_url.rstrip("/"),
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(allowed_origins),
    allow_origin_regex=r"^http://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    path = request.url.path
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()

    if path.startswith("/api/auth/"):
        window = _auth_hits[client_ip]
        while window and now - window[0] > 900:
            window.popleft()
        if len(window) >= 40:
            return JSONResponse(
                status_code=429,
                content={
                    "success": False,
                    "error": {
                        "code": "AUTH_RATE_LIMITED",
                        "message": "Too many authentication attempts. Try again later.",
                    },
                },
            )
        window.append(now)
    elif path.startswith("/api/"):
        window = _api_hits[client_ip]
        while window and now - window[0] > 900:
            window.popleft()
        if len(window) >= 1000:
            return JSONResponse(
                status_code=429,
                content={
                    "success": False,
                    "error": {
                        "code": "RATE_LIMITED",
                        "message": "Too many requests. Please try again shortly.",
                    },
                },
            )
        window.append(now)

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.exception_handler(ApiError)
async def api_error_handler(_request: Request, exc: ApiError):
    payload = {"success": False, "error": {"code": exc.code, "message": exc.message}}
    if exc.details is not None:
        payload["error"]["details"] = exc.details
    return JSONResponse(status_code=exc.status_code, content=payload)


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=400,
        content={
            "success": False,
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "Validation failed.",
                "details": exc.errors(),
            },
        },
    )


app.include_router(auth_router)
app.include_router(user_router)
app.include_router(resume_router)
app.include_router(interview_router)
app.include_router(code_router)
app.include_router(analytics_router)
app.include_router(ai_router)


async def _health_payload():
    db_ok = await ping_db()
    ai_health = get_ai_providers_health()
    return {
        "success": True,
        "status": "ok" if db_ok else "degraded",
        "service": "fastapi-unified-backend",
        "mongodbConnected": db_ok,
        "llmProvider": ai_health["providerOrder"][0],
        "llmConfigured": ai_health["gemini"]["configured"] or ai_health["groq"]["configured"],
        "model": settings.llm_model,
        "aiProviders": ai_health,
        "codeExecutionConfigured": bool(settings.code_execution_api_url.strip()),
    }


@app.get("/health")
async def health_check():
    return await _health_payload()


@app.get("/api/health")
async def api_health_check():
    return await _health_payload()
