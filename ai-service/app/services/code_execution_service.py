import base64
import json
from typing import Any, Dict, List

import httpx

from app.config.settings import settings
from app.utils.security import ApiError

JUDGE0_LANGUAGE_IDS = {
    "c": 50,
    "cpp": 54,
    "java": 62,
    "javascript": 63,
    "python": 71,
}


def _normalize_output(text: str) -> str:
    return (text or "").replace("\r\n", "\n").strip()


def _outputs_match(actual: str, expected: str) -> bool:
    norm_a = _normalize_output(actual)
    norm_e = _normalize_output(expected)
    if norm_a == norm_e:
        return True
    # Allow JSON whitespace equivalence e.g. "[0, 1]" vs "[0,1]" or "\"abc\"" vs "abc"
    if norm_a.strip('"') == norm_e.strip('"'):
        return True
    try:
        return json.loads(norm_a) == json.loads(norm_e)
    except Exception:
        return False


def _b64_encode(text: str) -> str:
    return base64.b64encode((text or "").encode("utf-8")).decode("ascii")


def _b64_decode(val: str) -> str:
    if not val:
        return ""
    try:
        return base64.b64decode(val).decode("utf-8", errors="replace")
    except Exception:
        return val


async def execute_single_submission(
    language: str,
    source_code: str,
    stdin: str = "",
) -> Dict[str, Any]:
    if not settings.code_execution_api_url.strip():
        raise ApiError(
            "Isolated code execution service (CODE_EXECUTION_API_URL) is not configured.",
            503,
            "CODE_EXECUTION_UNCONFIGURED",
        )

    lang_id = JUDGE0_LANGUAGE_IDS.get(language)
    if not lang_id:
        raise ApiError(f"Unsupported programming language: {language}", 400, "UNSUPPORTED_LANGUAGE")

    headers = {"Content-Type": "application/json"}
    if settings.code_execution_api_key.strip():
        headers["X-RapidAPI-Key"] = settings.code_execution_api_key.strip()
    if settings.code_execution_api_host.strip():
        headers["X-RapidAPI-Host"] = settings.code_execution_api_host.strip()

    base_url = settings.code_execution_api_url.rstrip("/")
    payload = {
        "language_id": lang_id,
        "source_code": _b64_encode(source_code),
        "stdin": _b64_encode(stdin),
        "cpu_time_limit": 5,
        "wall_time_limit": 10,
        "memory_limit": 262144,
    }

    try:
        async with httpx.AsyncClient(timeout=25) as client:
            res = await client.post(
                f"{base_url}/submissions?base64_encoded=true&wait=true",
                headers=headers,
                json=payload,
            )
            if res.status_code in (401, 403):
                raise ApiError(
                    f"Code execution credentials rejected ({res.status_code}).",
                    503,
                    "CODE_EXECUTION_FAILED",
                )
            if res.status_code >= 400:
                raise ApiError(
                    f"Code execution gateway error ({res.status_code}): {res.text[:200]}",
                    502,
                    "CODE_EXECUTION_FAILED",
                )
            data = res.json()
    except ApiError:
        raise
    except Exception as exc:
        raise ApiError(
            f"Isolated code execution failed ({exc}). Verify CODE_EXECUTION_API_URL and credentials.",
            502,
            "CODE_EXECUTION_FAILED",
        )

    status_obj = data.get("status") or {}
    raw_time = data.get("time")
    raw_mem = data.get("memory")
    return {
        "stdout": _b64_decode(data.get("stdout") or ""),
        "stderr": _b64_decode(data.get("stderr") or ""),
        "compileOutput": _b64_decode(data.get("compile_output") or ""),
        "message": data.get("message") or "",
        "statusId": status_obj.get("id") or 0,
        "statusDescription": status_obj.get("description") or "Unknown",
        "timeMs": round(float(raw_time) * 1000) if raw_time else None,
        "memoryKb": int(raw_mem) if raw_mem is not None else None,
    }


async def run_against_test_cases(
    language: str,
    source_code: str,
    test_cases: List[Dict[str, Any]],
) -> Dict[str, Any]:
    results = []
    passed_count = 0
    max_time_ms = 0
    max_mem_kb = 0
    last_status = "Accepted"
    combined_stderr = ""

    for idx, tc in enumerate(test_cases):
        exec_res = await execute_single_submission(
            language=language,
            source_code=source_code,
            stdin=tc.get("input") or "",
        )
        has_err = bool(exec_res["compileOutput"] or exec_res["stderr"] or exec_res["statusId"] >= 6)
        passed = (
            not has_err
            and exec_res["statusId"] == 3
            and _outputs_match(exec_res["stdout"], tc.get("expectedOutput") or "")
        )

        if passed:
            passed_count += 1
            case_status = "Accepted"
        else:
            case_status = "Wrong Answer" if (exec_res["statusId"] == 3 and not has_err) else (exec_res["statusDescription"] or "Wrong Answer")
            if last_status == "Accepted":
                last_status = case_status

        if exec_res["timeMs"] and exec_res["timeMs"] > max_time_ms:
            max_time_ms = exec_res["timeMs"]
        if exec_res["memoryKb"] and exec_res["memoryKb"] > max_mem_kb:
            max_mem_kb = exec_res["memoryKb"]
        if exec_res["compileOutput"] or exec_res["stderr"]:
            combined_stderr = exec_res["compileOutput"] or exec_res["stderr"]

        results.append(
            {
                "index": idx + 1,
                "passed": passed,
                "status": case_status,
                "expectedOutput": tc.get("expectedOutput") or "",
                "actualOutput": exec_res["stdout"],
                "compileOutput": exec_res["compileOutput"],
                "stderr": exec_res["stderr"],
                "timeMs": exec_res["timeMs"],
                "memoryKb": exec_res["memoryKb"],
            }
        )

    return {
        "testCasesPassed": passed_count,
        "totalTestCases": len(test_cases),
        "executionStatus": "Accepted" if test_cases and passed_count == len(test_cases) else last_status,
        "executionTime": max_time_ms or None,
        "memoryUsage": max_mem_kb or None,
        "stderr": combined_stderr,
        "results": results,
    }
