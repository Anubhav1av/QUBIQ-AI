from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from app.config.database import get_db
from app.utils.security import (
    ApiError,
    hash_password,
    require_auth,
    sanitize_user,
    verify_password,
)

router = APIRouter(prefix="/api/users", tags=["Users"], dependencies=[Depends(require_auth)])


class UpdateProfileBody(BaseModel):
    fullName: Optional[str] = None
    profilePicture: Optional[str] = None
    education: Optional[str] = None
    skills: Optional[List[str]] = None
    preferredField: Optional[str] = None
    preferredLanguage: Optional[str] = None
    currentPassword: Optional[str] = None
    newPassword: Optional[str] = None


class UpdateSettingsBody(BaseModel):
    theme: Optional[str] = None
    preferredMicId: Optional[str] = None
    preferredCameraId: Optional[str] = None
    ttsEnabled: Optional[bool] = None
    ttsRate: Optional[float] = None
    retainTranscripts: Optional[bool] = None


@router.get("/profile")
async def get_profile(user=Depends(require_auth)):
    return {"success": True, "user": sanitize_user(user)}


@router.put("/profile")
async def update_profile(body: UpdateProfileBody, user=Depends(require_auth)):
    updates: Dict[str, Any] = {"updatedAt": datetime.now(timezone.utc)}

    if body.fullName is not None:
        updates["fullName"] = body.fullName.strip()
    if body.profilePicture is not None:
        updates["profilePicture"] = body.profilePicture.strip()
    if body.education is not None:
        updates["education"] = body.education.strip()
    if body.skills is not None:
        updates["skills"] = [str(s).strip() for s in body.skills if str(s).strip()][:50]
    if body.preferredField is not None:
        updates["preferredField"] = body.preferredField.strip()
    if body.preferredLanguage is not None:
        updates["preferredLanguage"] = body.preferredLanguage.strip()

    if body.newPassword:
        if not body.currentPassword:
            raise ApiError("Current password is required to set a new password.", 400, "MISSING_PASSWORD")
        if not verify_password(body.currentPassword, user.get("passwordHash", "")):
            raise ApiError("Current password is incorrect.", 400, "INVALID_PASSWORD")
        updates["passwordHash"] = hash_password(body.newPassword)

    db = get_db()
    await db["users"].update_one({"_id": user["_id"]}, {"$set": updates})
    updated = await db["users"].find_one({"_id": user["_id"]})
    return {"success": True, "user": sanitize_user(updated)}


@router.put("/settings")
async def update_settings(body: UpdateSettingsBody, user=Depends(require_auth)):
    current_settings = dict(user.get("settings") or {})
    if body.theme in ("light", "dark"):
        current_settings["theme"] = body.theme
    if body.preferredMicId is not None:
        current_settings["preferredMicId"] = str(body.preferredMicId)
    if body.preferredCameraId is not None:
        current_settings["preferredCameraId"] = str(body.preferredCameraId)
    if body.ttsEnabled is not None:
        current_settings["ttsEnabled"] = bool(body.ttsEnabled)
    if body.ttsRate is not None:
        current_settings["ttsRate"] = min(1.8, max(0.6, float(body.ttsRate)))
    if body.retainTranscripts is not None:
        current_settings["retainTranscripts"] = bool(body.retainTranscripts)

    db = get_db()
    await db["users"].update_one(
        {"_id": user["_id"]},
        {"$set": {"settings": current_settings, "updatedAt": datetime.now(timezone.utc)}},
    )
    updated = await db["users"].find_one({"_id": user["_id"]})
    return {"success": True, "settings": current_settings, "user": sanitize_user(updated)}


@router.delete("/account")
async def delete_account(user=Depends(require_auth)):
    db = get_db()
    uid = user["_id"]
    interview_ids = [doc["_id"] async for doc in db["interviews"].find({"userId": uid}, {"_id": 1})]

    if interview_ids:
        await db["questions"].delete_many({"interviewId": {"$in": interview_ids}})
        await db["evaluations"].delete_many({"interviewId": {"$in": interview_ids}})

    await db["answers"].delete_many({"userId": uid})
    await db["codingsubmissions"].delete_many({"userId": uid})
    await db["performancereports"].delete_many({"userId": uid})
    await db["questionhistories"].delete_many({"userId": uid})
    await db["interviews"].delete_many({"userId": uid})
    await db["resumes"].delete_many({"userId": uid})
    await db["users"].delete_one({"_id": uid})

    return {"success": True, "message": "Account and all associated data deleted permanently."}
