import base64
import uuid
from datetime import datetime, timezone
from pathlib import Path

from fastapi import APIRouter, Depends, File, UploadFile, status

from app.config.database import get_db
from app.services.llm_provider import LLMConfigurationError, LLMInvocationError
from app.services.resume_service import analyze_resume_content
from app.utils.security import ApiError, parse_object_id, require_auth, serialize_doc

router = APIRouter(prefix="/api/resumes", tags=["Resumes"], dependencies=[Depends(require_auth)])

ALLOWED_EXTENSIONS = {".pdf", ".docx"}
MAX_RESUME_BYTES = 5 * 1024 * 1024


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_resume(resume: UploadFile = File(...), user=Depends(require_auth)):
    filename = resume.filename or ""
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise ApiError("Only PDF and DOCX resume files are allowed.", 400, "INVALID_FILE_TYPE")

    content = await resume.read()
    if not content:
        raise ApiError("Uploaded resume file is empty.", 400, "EMPTY_FILE")
    if len(content) > MAX_RESUME_BYTES:
        raise ApiError("Resume file size exceeds 5 MB limit.", 400, "FILE_TOO_LARGE")

    try:
        analyzed = await analyze_resume_content(
            file_name=filename,
            content_base64=base64.b64encode(content).decode("ascii"),
        )
    except LLMConfigurationError as exc:
        raise ApiError(str(exc), 503, "AI_SERVICE_UNCONFIGURED")
    except LLMInvocationError as exc:
        raise ApiError(str(exc), 502, "AI_SERVICE_ERROR")
    except ValueError as exc:
        raise ApiError(str(exc), 400, "RESUME_PARSE_ERROR")

    now = datetime.now(timezone.utc)
    doc = {
        "userId": user["_id"],
        "fileName": filename,
        "fileReference": f"mem://{uuid.uuid4()}/{filename}",
        "extractedText": analyzed.extractedText,
        "extractedSkills": analyzed.extractedSkills,
        "programmingLanguages": analyzed.programmingLanguages,
        "projects": analyzed.projects,
        "experience": analyzed.experience,
        "internships": analyzed.internships,
        "certifications": analyzed.certifications,
        "education": analyzed.education,
        "uploadedAt": now,
        "createdAt": now,
        "updatedAt": now,
    }
    db = get_db()
    res = await db["resumes"].insert_one(doc)
    doc["_id"] = res.inserted_id
    return {"success": True, "resume": serialize_doc(doc)}


@router.get("")
async def list_resumes(user=Depends(require_auth)):
    db = get_db()
    cursor = db["resumes"].find({"userId": user["_id"]}).sort("uploadedAt", -1)
    resumes = [serialize_doc(doc) async for doc in cursor]
    return {"success": True, "resumes": resumes}


@router.get("/{resume_id}")
async def get_resume(resume_id: str, user=Depends(require_auth)):
    rid = parse_object_id(resume_id, "resume ID")
    db = get_db()
    doc = await db["resumes"].find_one({"_id": rid, "userId": user["_id"]})
    if not doc:
        raise ApiError("Resume not found.", 404, "RESUME_NOT_FOUND")
    return {"success": True, "resume": serialize_doc(doc)}


@router.delete("/{resume_id}")
async def delete_resume(resume_id: str, user=Depends(require_auth)):
    rid = parse_object_id(resume_id, "resume ID")
    db = get_db()
    res = await db["resumes"].delete_one({"_id": rid, "userId": user["_id"]})
    if res.deleted_count == 0:
        raise ApiError("Resume not found.", 404, "RESUME_NOT_FOUND")
    return {"success": True, "message": "Resume and extracted data deleted."}
