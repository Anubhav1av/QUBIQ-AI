from datetime import datetime, timedelta, timezone
from typing import Any, Dict, Optional

import bcrypt
import jwt
from bson import ObjectId
from fastapi import Depends, Header

from app.config.database import get_db
from app.config.settings import settings


class ApiError(Exception):
    def __init__(self, message: str, status_code: int = 500, code: str = "INTERNAL_ERROR", details: Any = None):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details


def parse_object_id(value: str, label: str = "resource ID") -> ObjectId:
    if not ObjectId.is_valid(str(value)):
        raise ApiError(f"Invalid {label}.", 400, "VALIDATION_ERROR")
    return ObjectId(str(value))


def parse_iso_date(value: str, end_of_day: bool = False) -> datetime:
    cleaned = str(value).strip()
    if len(cleaned) == 10:
        dt = datetime.fromisoformat(cleaned).replace(tzinfo=timezone.utc)
        if end_of_day:
            return dt.replace(hour=23, minute=59, second=59, microsecond=999999)
        return dt
    dt = datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except Exception:
        return False


def sign_access_token(user_id: str, email: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "email": email,
        "iat": now,
        "exp": now + timedelta(minutes=settings.jwt_expires_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def sign_refresh_token(user_id: str) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "type": "refresh",
        "iat": now,
        "exp": now + timedelta(days=settings.jwt_refresh_days),
    }
    return jwt.encode(payload, settings.jwt_refresh_secret, algorithm="HS256")


def decode_access_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise ApiError("Session expired. Please refresh or log in again.", 401, "TOKEN_EXPIRED")
    except jwt.InvalidTokenError:
        raise ApiError("Invalid authentication token.", 401, "INVALID_TOKEN")


def decode_refresh_token(token: str) -> Dict[str, Any]:
    try:
        return jwt.decode(token, settings.jwt_refresh_secret, algorithms=["HS256"])
    except jwt.PyJWTError:
        raise ApiError("Invalid or expired refresh token.", 401, "INVALID_REFRESH_TOKEN")


def serialize_doc(value: Any) -> Any:
    if isinstance(value, ObjectId):
        return str(value)
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
        return value.isoformat().replace("+00:00", "Z")
    if isinstance(value, list):
        return [serialize_doc(item) for item in value]
    if isinstance(value, dict):
        return {k: serialize_doc(v) for k, v in value.items()}
    return value


def strip_nosql_operators(value: Any) -> Any:
    if isinstance(value, list):
        return [strip_nosql_operators(v) for v in value]
    if isinstance(value, dict):
        clean: Dict[str, Any] = {}
        for k, v in value.items():
            if isinstance(k, str) and (k.startswith("$") or "." in k):
                continue
            clean[k] = strip_nosql_operators(v)
        return clean
    return value


def sanitize_question_for_candidate(question_doc: Dict[str, Any], reveal_secrets: bool = False) -> Dict[str, Any]:
    serialized = serialize_doc(question_doc)
    # Hidden driver harness always stays strictly server-side
    serialized.pop("driverCode", None)
    if reveal_secrets:
        return serialized
    for secret_key in (
        "expectedAnswer",
        "referenceSolution",
        "evaluationRubric",
        "hiddenTestCases",
        "expectedConcepts",
    ):
        serialized.pop(secret_key, None)
    return serialized


def sanitize_user(user_doc: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": str(user_doc["_id"]),
        "fullName": user_doc.get("fullName", ""),
        "email": user_doc.get("email", ""),
        "profilePicture": user_doc.get("profilePicture", ""),
        "education": user_doc.get("education", ""),
        "skills": user_doc.get("skills", []),
        "preferredField": user_doc.get("preferredField", "Web Development"),
        "preferredLanguage": user_doc.get("preferredLanguage", "python"),
        "settings": user_doc.get("settings")
        or {
            "theme": "dark",
            "preferredMicId": "",
            "preferredCameraId": "",
            "ttsEnabled": True,
            "ttsRate": 1.0,
            "retainTranscripts": True,
        },
        "createdAt": serialize_doc(user_doc.get("createdAt")),
    }


async def require_auth(authorization: str = Header(default="")) -> Dict[str, Any]:
    if not authorization.startswith("Bearer "):
        raise ApiError("Authentication required.", 401, "UNAUTHORIZED")
    token = authorization[7:].strip()
    if not token:
        raise ApiError("Authentication token missing.", 401, "UNAUTHORIZED")
    decoded = decode_access_token(token)
    user_oid = parse_object_id(decoded.get("sub", ""), "user ID")
    db = get_db()
    user = await db["users"].find_one({"_id": user_oid})
    if not user:
        raise ApiError("Authenticated user no longer exists.", 401, "UNAUTHORIZED")
    return user
