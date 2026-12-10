import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, Depends, Request, status
from pydantic import BaseModel, Field

from app.config.database import get_db
from app.config.settings import settings
from app.services.email_service import send_password_reset_email
from app.utils.security import (
    ApiError,
    decode_refresh_token,
    hash_password,
    parse_object_id,
    require_auth,
    sanitize_user,
    sign_access_token,
    sign_refresh_token,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


class RegisterBody(BaseModel):
    fullName: str = Field(min_length=2, max_length=100)
    email: str = Field(min_length=5, max_length=200)
    password: str = Field(min_length=8, max_length=128)
    confirmPassword: str


class LoginBody(BaseModel):
    email: str
    password: str


class RefreshBody(BaseModel):
    refreshToken: str = ""


class LogoutBody(BaseModel):
    refreshToken: Optional[str] = None


class ForgotPasswordBody(BaseModel):
    email: str


class ResetPasswordBody(BaseModel):
    token: str
    password: str = Field(min_length=8, max_length=128)
    confirmPassword: str


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register(body: RegisterBody):
    if body.password != body.confirmPassword:
        raise ApiError("Passwords do not match.", 400, "PASSWORD_MISMATCH")

    email = body.email.lower().strip()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise ApiError("Valid email address is required.", 400, "VALIDATION_ERROR")

    db = get_db()
    existing = await db["users"].find_one({"email": email})
    if existing:
        raise ApiError("An account with this email already exists.", 409, "EMAIL_EXISTS")

    now = datetime.now(timezone.utc)
    user_doc = {
        "fullName": body.fullName.strip(),
        "email": email,
        "passwordHash": hash_password(body.password),
        "profilePicture": "",
        "education": "",
        "skills": [],
        "preferredField": "Web Development",
        "preferredLanguage": "python",
        "settings": {
            "theme": "dark",
            "preferredMicId": "",
            "preferredCameraId": "",
            "ttsEnabled": True,
            "ttsRate": 1.0,
            "retainTranscripts": True,
        },
        "refreshTokens": [],
        "createdAt": now,
        "updatedAt": now,
    }
    res = await db["users"].insert_one(user_doc)
    user_doc["_id"] = res.inserted_id

    access_token = sign_access_token(str(res.inserted_id), email)
    refresh_token = sign_refresh_token(str(res.inserted_id))
    await db["users"].update_one({"_id": res.inserted_id}, {"$set": {"refreshTokens": [refresh_token]}})

    return {
        "success": True,
        "accessToken": access_token,
        "refreshToken": refresh_token,
        "user": sanitize_user(user_doc),
    }


@router.post("/login")
async def login(body: LoginBody):
    email = body.email.lower().strip()
    db = get_db()
    user = await db["users"].find_one({"email": email})
    if not user or not verify_password(body.password, user.get("passwordHash", "")):
        raise ApiError("Invalid email or password.", 401, "INVALID_CREDENTIALS")

    access_token = sign_access_token(str(user["_id"]), email)
    refresh_token = sign_refresh_token(str(user["_id"]))
    tokens = list(user.get("refreshTokens") or [])[-4:] + [refresh_token]
    await db["users"].update_one(
        {"_id": user["_id"]},
        {"$set": {"refreshTokens": tokens, "updatedAt": datetime.now(timezone.utc)}},
    )

    return {
        "success": True,
        "accessToken": access_token,
        "refreshToken": refresh_token,
        "user": sanitize_user(user),
    }


@router.post("/refresh")
async def refresh(body: RefreshBody):
    if not body.refreshToken:
        raise ApiError("Refresh token is required.", 400, "MISSING_REFRESH_TOKEN")

    decoded = decode_refresh_token(body.refreshToken)
    user_oid = parse_object_id(decoded.get("sub", ""), "user ID")
    db = get_db()
    user = await db["users"].find_one({"_id": user_oid})
    if not user or body.refreshToken not in (user.get("refreshTokens") or []):
        raise ApiError("Refresh session is no longer valid.", 401, "SESSION_REVOKED")

    new_access = sign_access_token(str(user["_id"]), user["email"])
    new_refresh = sign_refresh_token(str(user["_id"]))
    remaining = [t for t in (user.get("refreshTokens") or []) if t != body.refreshToken][-4:]
    remaining.append(new_refresh)

    await db["users"].update_one(
        {"_id": user["_id"]},
        {"$set": {"refreshTokens": remaining, "updatedAt": datetime.now(timezone.utc)}},
    )

    return {
        "success": True,
        "accessToken": new_access,
        "refreshToken": new_refresh,
        "user": sanitize_user(user),
    }


@router.post("/logout")
async def logout(request: Request, user=Depends(require_auth)):
    body = {}
    try:
        body = await request.json()
    except Exception:
        pass
    refresh_token = (body or {}).get("refreshToken")
    if refresh_token:
        db = get_db()
        await db["users"].update_one(
            {"_id": user["_id"]},
            {"$pull": {"refreshTokens": refresh_token}},
        )
    return {"success": True, "message": "Logged out successfully."}


@router.post("/forgot-password")
async def forgot_password(body: ForgotPasswordBody):
    email = body.email.lower().strip()
    db = get_db()
    user = await db["users"].find_one({"email": email})
    if not user:
        return {
            "success": True,
            "message": "If an account exists for that email, a reset link has been sent.",
        }

    raw_token = secrets.token_hex(32)
    token_hash = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=30)

    await db["users"].update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "resetPasswordTokenHash": token_hash,
                "resetPasswordExpiresAt": expires_at,
                "updatedAt": datetime.now(timezone.utc),
            }
        },
    )

    reset_url = f"{settings.frontend_url.rstrip('/')}/reset-password?token={raw_token}"
    await send_password_reset_email(user["email"], user.get("fullName", ""), reset_url)
    return {
        "success": True,
        "message": "Password reset instructions have been sent to your email address.",
    }


@router.post("/reset-password")
async def reset_password(body: ResetPasswordBody):
    if body.password != body.confirmPassword:
        raise ApiError("Passwords do not match.", 400, "PASSWORD_MISMATCH")

    token_hash = hashlib.sha256(str(body.token).encode("utf-8")).hexdigest()
    db = get_db()
    user = await db["users"].find_one(
        {
            "resetPasswordTokenHash": token_hash,
            "resetPasswordExpiresAt": {"$gt": datetime.now(timezone.utc)},
        }
    )
    if not user:
        raise ApiError("Reset token is invalid or has expired.", 400, "INVALID_RESET_TOKEN")

    await db["users"].update_one(
        {"_id": user["_id"]},
        {
            "$set": {
                "passwordHash": hash_password(body.password),
                "refreshTokens": [],
                "updatedAt": datetime.now(timezone.utc),
            },
            "$unset": {"resetPasswordTokenHash": "", "resetPasswordExpiresAt": ""},
        },
    )
    return {"success": True, "message": "Password has been reset successfully. Please log in."}
