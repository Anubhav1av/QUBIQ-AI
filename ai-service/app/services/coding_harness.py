import re
from typing import Dict, List, Optional, Tuple

from app.schemas.models import FunctionParameterSchema, FunctionSignatureSchema

CANONICAL_TYPE_ALIASES = {
    "int": "int",
    "integer": "int",
    "number": "int",
    "long": "long",
    "int64": "long",
    "long long": "long",
    "float": "double",
    "double": "double",
    "bool": "boolean",
    "boolean": "boolean",
    "str": "string",
    "string": "string",
    "char": "string",
    "void": "void",
    "none": "void",
    "int[]": "int[]",
    "integer[]": "int[]",
    "number[]": "int[]",
    "list[int]": "int[]",
    "list[integer]": "int[]",
    "vector<int>": "int[]",
    "list<integer>": "int[]",
    "array<int>": "int[]",
    "long[]": "long[]",
    "list[long]": "long[]",
    "vector<long long>": "long[]",
    "list<long>": "long[]",
    "double[]": "double[]",
    "float[]": "double[]",
    "list[float]": "double[]",
    "vector<double>": "double[]",
    "list<double>": "double[]",
    "string[]": "string[]",
    "str[]": "string[]",
    "list[str]": "string[]",
    "list[string]": "string[]",
    "vector<string>": "string[]",
    "list<string>": "string[]",
    "int[][]": "int[][]",
    "list[list[int]]": "int[][]",
    "vector<vector<int>>": "int[][]",
    "list<list<integer>>": "int[][]",
}

STDIN_STARTER_CODE: Dict[str, str] = {
    "java": (
        "import java.util.*;\n\n"
        "public class Main {\n"
        "    public static void main(String[] args) {\n"
        "        // Write your code here\n"
        "    }\n"
        "}\n"
    ),
    "python": (
        "import sys\n\n"
        "def solve():\n"
        "    # Write your code here\n"
        "    pass\n\n"
        "if __name__ == '__main__':\n"
        "    solve()\n"
    ),
    "javascript": (
        "function solve(input) {\n"
        "    // Write your code here\n"
        "}\n\n"
        "const fs = require('fs');\n"
        "const input = fs.readFileSync(0, 'utf-8').trim();\n"
        "solve(input);\n"
    ),
    "cpp": (
        "#include <bits/stdc++.h>\n"
        "using namespace std;\n\n"
        "int main() {\n"
        "    // Write your code here\n"
        "    return 0;\n"
        "}\n"
    ),
    "c": (
        "#include <stdio.h>\n"
        "#include <stdlib.h>\n\n"
        "int main() {\n"
        "    // Write your code here\n"
        "    return 0;\n"
        "}\n"
    ),
}

_SAFE_BOILERPLATE_MARKERS = (
    "if __name__ == '__main__':",
    'if __name__ == "__main__":',
)

_FORBIDDEN_LOGIC_PATTERNS = [
    re.compile(r"\b(?:for|while)\s*\(", re.IGNORECASE),
    re.compile(r"(?m)^\s*(?:for|while)\s+[a-zA-Z_]\w*\s+in\b"),
    re.compile(r"(?m)^\s*(?:if|else\s+if|elif|switch)\s*[\(\s]"),
    re.compile(
        r"\b(?:HashMap|HashSet|LinkedHashMap|TreeMap|TreeSet|PriorityQueue|ArrayDeque|"
        r"unordered_map|unordered_set|defaultdict|Counter|deque|dp\[|memo\[|Arrays\.sort|Collections\.sort)\b"
    ),
    re.compile(r"\bnew\s+(?:Map|Set)\s*\("),
    re.compile(r"(?://|#)\s*(?:Hint|Solution|Algorithm|Approach)\s*:", re.IGNORECASE),
]


def normalize_type(raw_type: str) -> str:
    cleaned = re.sub(r"\s+", " ", (raw_type or "int").strip()).lower()
    return CANONICAL_TYPE_ALIASES.get(cleaned, "int" if "int" in cleaned else "string")


def sanitize_identifier(name: str, fallback: str = "solve") -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9_]", "", (name or "").strip())
    if not cleaned or cleaned[0].isdigit():
        return fallback
    return cleaned


def normalize_signature(sig: Optional[FunctionSignatureSchema], fallback_title: str = "") -> FunctionSignatureSchema:
    if sig and sig.functionName:
        fn = sanitize_identifier(sig.functionName, "solve")
        params = [
            FunctionParameterSchema(
                name=sanitize_identifier(p.name, f"arg{i}"),
                type=normalize_type(p.type),
            )
            for i, p in enumerate(sig.parameters or [])
        ]
        ret = normalize_type(sig.returnType)
        return FunctionSignatureSchema(functionName=fn, parameters=params, returnType=ret)

    words = [w for w in re.findall(r"[a-zA-Z0-9]+", fallback_title or "") if w]
    if words:
        fn = words[0].lower() + "".join(w.capitalize() for w in words[1:3])
    else:
        fn = "solveProblem"
    fn = sanitize_identifier(fn, "solveProblem")
    return FunctionSignatureSchema(
        functionName=fn,
        parameters=[FunctionParameterSchema(name="nums", type="int[]")],
        returnType="int",
    )


def contains_solution_logic(code: str, function_name: str = "") -> bool:
    """Detect loops, conditionals, algorithmic data structures, hints, or recursion inside starter code."""
    if not code or not code.strip():
        return False

    filtered_lines = []
    for line in code.splitlines():
        stripped = line.strip()
        if any(stripped == m for m in _SAFE_BOILERPLATE_MARKERS):
            continue
        filtered_lines.append(line)
    cleaned = "\n".join(filtered_lines)

    for pattern in _FORBIDDEN_LOGIC_PATTERNS:
        if pattern.search(cleaned):
            return True

    if function_name:
        calls = re.findall(rf"\b{re.escape(function_name)}\s*\(", cleaned)
        if len(calls) > 1:
            return True

    non_stub_lines = [
        ln.strip()
        for ln in cleaned.splitlines()
        if ln.strip()
        and not ln.strip().startswith(("//", "#", "/*", "*", "import ", "from ", "#include", "using ", "/**"))
        and ln.strip() not in ("{", "}", "};", "pass", "return;", "return 0;", "return 0.0;", "return false;", 'return "";', "return {};", "return NULL;", "return new int[0];", "return new String[0];", "return new int[0][0];", "return new ArrayList<>();")
    ]
    if len(non_stub_lines) > 10:
        return True

    return False


def normalize_code_for_comparison(code: str, language: str = "python") -> str:
    """Strip comments and all whitespace while preserving string literals."""
    if not code:
        return ""
    lang = (language or "").lower()
    if lang == "python":
        no_comments = re.sub(
            r'("""[\s\S]*?"""|\'\'\'[\s\S]*?\'\'\'|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|#[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    else:
        no_comments = re.sub(
            r'("(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|/\*[\s\S]*?\*/|//[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    return re.sub(r"\s+", "", no_comments)


def _is_empty_stub_body(norm_code: str, language: str) -> bool:
    """Return True if candidate code is only an empty declaration stub with pass/{}/trivial placeholder."""
    lang = (language or "").lower()
    if lang == "python":
        if norm_code.endswith(":pass") or norm_code.endswith(":..."):
            return True
    else:
        if re.search(r"\)\{\s*\}$", norm_code) or norm_code.endswith("){}return0;}") or norm_code.endswith("){}}"):
            if re.search(r"\)\{(return;|return0;|return0L;|return0\.0;|returnfalse;|return\"\";|return\{\};|returnNULL;|returnnewint\[0\];|returnnewint\[0\]\[0\];|returnnewString\[0\];)?\}(\};?)?$", norm_code):
                return True
    return False


def is_meaningful_implementation(
    candidate_code: str,
    starter_code: str,
    language: str,
    default_starter: str = "",
) -> bool:
    """Detect whether candidate code contains actual implementation beyond starter code/comments/whitespace."""
    norm_cand = normalize_code_for_comparison(candidate_code, language)
    if not norm_cand:
        return False

    norm_cand_canonical = norm_cand.replace("publicclassSolution", "classSolution")
    for ref in (starter_code, default_starter):
        if ref:
            norm_ref = normalize_code_for_comparison(ref, language).replace("publicclassSolution", "classSolution")
            if norm_cand_canonical == norm_ref:
                return False

    if _is_empty_stub_body(norm_cand_canonical, language):
        return False

    return True


def normalize_code_for_comparison(code: str, language: str = "python") -> str:
    """Strip comments and all whitespace while preserving string literals."""
    if not code:
        return ""
    lang = (language or "").lower()
    if lang == "python":
        no_comments = re.sub(
            r'("""[\s\S]*?"""|\'\'\'[\s\S]*?\'\'\'|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|#[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    else:
        no_comments = re.sub(
            r'("(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|/\*[\s\S]*?\*/|//[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    return re.sub(r"\s+", "", no_comments)


def _is_empty_stub_body(norm_code: str, language: str) -> bool:
    """Return True if candidate code is only an empty declaration stub with pass/{}/trivial placeholder."""
    lang = (language or "").lower()
    if lang == "python":
        # Check last class/def body ending only in pass or ...
        if norm_code.endswith(":pass") or norm_code.endswith(":..."):
            return True
    else:
        if re.search(r"\)\{\s*\}$", norm_code) or norm_code.endswith("){}return0;}") or norm_code.endswith("){}}"):
            # Simple empty braces `{}` immediately before closing class/EOF
            if re.search(r"\)\{(return;|return0;|return0L;|return0\.0;|returnfalse;|return\"\";|return\{\};|returnNULL;|returnnewint\[0\];|returnnewint\[0\]\[0\];|returnnewString\[0\];)?\}(\};?)?$", norm_code):
                return True
    return False


def is_meaningful_implementation(
    candidate_code: str,
    starter_code: str,
    language: str,
    default_starter: str = "",
) -> bool:
    """Detect whether candidate code contains actual implementation beyond starter code/comments/whitespace."""
    norm_cand = normalize_code_for_comparison(candidate_code, language)
    if not norm_cand:
        return False

    norm_cand_canonical = norm_cand.replace("publicclassSolution", "classSolution")
    for ref in (starter_code, default_starter):
        if ref:
            norm_ref = normalize_code_for_comparison(ref, language).replace("publicclassSolution", "classSolution")
            if norm_cand_canonical == norm_ref:
                return False

    if _is_empty_stub_body(norm_cand_canonical, language):
        return False

    return True


def _java_type(t: str) -> str:
    return {
        "int": "int",
        "long": "long",
        "double": "double",
        "boolean": "boolean",
        "string": "String",
        "void": "void",
        "int[]": "int[]",
        "long[]": "long[]",
        "double[]": "double[]",
        "string[]": "String[]",
        "int[][]": "int[][]",
    }.get(t, "String")


def _java_default_return(t: str) -> str:
    return {
        "int": "return 0;",
        "long": "return 0L;",
        "double": "return 0.0;",
        "boolean": "return false;",
        "string": 'return "";',
        "int[]": "return new int[0];",
        "long[]": "return new long[0];",
        "double[]": "return new double[0];",
        "string[]": "return new String[0];",
        "int[][]": "return new int[0][0];",
        "void": "return;",
    }.get(t, "return 0;")


def _py_type(t: str) -> str:
    return {
        "int": "int",
        "long": "int",
        "double": "float",
        "boolean": "bool",
        "string": "str",
        "void": "None",
        "int[]": "List[int]",
        "long[]": "List[int]",
        "double[]": "List[float]",
        "string[]": "List[str]",
        "int[][]": "List[List[int]]",
    }.get(t, "Any")


def _js_type(t: str) -> str:
    return {
        "int": "number",
        "long": "number",
        "double": "number",
        "boolean": "boolean",
        "string": "string",
        "void": "void",
        "int[]": "number[]",
        "long[]": "number[]",
        "double[]": "number[]",
        "string[]": "string[]",
        "int[][]": "number[][]",
    }.get(t, "any")


def _cpp_param_type(t: str) -> str:
    return {
        "int": "int",
        "long": "long long",
        "double": "double",
        "boolean": "bool",
        "string": "string",
        "int[]": "vector<int>&",
        "long[]": "vector<long long>&",
        "double[]": "vector<double>&",
        "string[]": "vector<string>&",
        "int[][]": "vector<vector<int>>&",
    }.get(t, "string")


def _cpp_return_type(t: str) -> str:
    return {
        "int": "int",
        "long": "long long",
        "double": "double",
        "boolean": "bool",
        "string": "string",
        "void": "void",
        "int[]": "vector<int>",
        "long[]": "vector<long long>",
        "double[]": "vector<double>",
        "string[]": "vector<string>",
        "int[][]": "vector<vector<int>>",
    }.get(t, "string")


def _cpp_default_return(t: str) -> str:
    return {
        "int": "return 0;",
        "long": "return 0;",
        "double": "return 0.0;",
        "boolean": "return false;",
        "string": 'return "";',
        "int[]": "return {};",
        "long[]": "return {};",
        "double[]": "return {};",
        "string[]": "return {};",
        "int[][]": "return {};",
        "void": "return;",
    }.get(t, "return 0;")


def _c_return_type(t: str) -> str:
    return {
        "int": "int",
        "long": "long long",
        "double": "double",
        "boolean": "bool",
        "string": "char*",
        "void": "void",
        "int[]": "int*",
        "long[]": "long long*",
        "double[]": "double*",
        "string[]": "char**",
        "int[][]": "int**",
    }.get(t, "int")


def _c_params_and_return_init(sig: FunctionSignatureSchema) -> Tuple[str, str]:
    c_params: List[str] = []
    for p in sig.parameters:
        pt = normalize_type(p.type)
        if pt == "int[]":
            c_params.extend([f"int* {p.name}", f"int {p.name}Size"])
        elif pt == "long[]":
            c_params.extend([f"long long* {p.name}", f"int {p.name}Size"])
        elif pt == "double[]":
            c_params.extend([f"double* {p.name}", f"int {p.name}Size"])
        elif pt == "string[]":
            c_params.extend([f"char** {p.name}", f"int {p.name}Size"])
        elif pt == "int[][]":
            c_params.extend([f"int** {p.name}", f"int {p.name}Size", f"int* {p.name}ColSize"])
        elif pt == "string":
            c_params.append(f"const char* {p.name}")
        elif pt == "long":
            c_params.append(f"long long {p.name}")
        elif pt == "double":
            c_params.append(f"double {p.name}")
        elif pt == "boolean":
            c_params.append(f"bool {p.name}")
        else:
            c_params.append(f"int {p.name}")

    ret = normalize_type(sig.returnType)
    if ret in ("int[]", "long[]", "double[]", "string[]"):
        c_params.append("int* returnSize")
        ret_stmt = "*returnSize = 0;\n    return NULL;"
    elif ret == "int[][]":
        c_params.extend(["int* returnSize", "int** returnColumnSizes"])
        ret_stmt = "*returnSize = 0;\n    return NULL;"
    elif ret == "boolean":
        ret_stmt = "return false;"
    elif ret == "double":
        ret_stmt = "return 0.0;"
    elif ret == "string":
        ret_stmt = 'return "";'
    elif ret == "void":
        ret_stmt = "return;"
    else:
        ret_stmt = "return 0;"

    return ", ".join(c_params) if c_params else "void", ret_stmt


def build_starter_templates(
    sig: Optional[FunctionSignatureSchema],
    execution_mode: str = "function",
    fallback_title: str = "",
) -> Dict[str, str]:
    """Generate clean LeetCode-style unsolved starter code across all supported languages."""
    if execution_mode == "stdin":
        return dict(STDIN_STARTER_CODE)

    norm_sig = normalize_signature(sig, fallback_title=fallback_title)
    fn = norm_sig.functionName
    ret = norm_sig.returnType

    # Java
    java_params = ", ".join(f"{_java_type(p.type)} {p.name}" for p in norm_sig.parameters)
    java_ret_stmt = _java_default_return(ret)
    java_code = (
        "import java.util.*;\n\n"
        "class Solution {\n"
        f"    public {_java_type(ret)} {fn}({java_params}) {{\n"
        "        // Write your code here\n\n"
        f"        {java_ret_stmt}\n"
        "    }\n"
        "}\n"
    )

    # Python
    py_params = ", ".join(
        ["self"] + [f"{p.name}: {_py_type(p.type)}" for p in norm_sig.parameters]
    )
    py_code = (
        "from typing import List, Optional, Any\n\n"
        "class Solution:\n"
        f"    def {fn}({py_params}) -> {_py_type(ret)}:\n"
        "        # Write your code here\n"
        "        pass\n"
    )

    # JavaScript
    js_doc_lines = "\n".join(
        f" * @param {{{_js_type(p.type)}}} {p.name}" for p in norm_sig.parameters
    )
    if js_doc_lines:
        js_doc_lines += "\n"
    js_params = ", ".join(p.name for p in norm_sig.parameters)
    js_code = (
        "/**\n"
        f"{js_doc_lines}"
        f" * @return {{{_js_type(ret)}}}\n"
        " */\n"
        f"function {fn}({js_params}) {{\n"
        "    // Write your code here\n\n"
        "}\n"
    )

    # C++
    cpp_params = ", ".join(f"{_cpp_param_type(p.type)} {p.name}" for p in norm_sig.parameters)
    cpp_code = (
        "#include <bits/stdc++.h>\n"
        "using namespace std;\n\n"
        "class Solution {\n"
        "public:\n"
        f"    {_cpp_return_type(ret)} {fn}({cpp_params}) {{\n"
        "        // Write your code here\n"
        f"        {_cpp_default_return(ret)}\n"
        "    }\n"
        "};\n"
    )

    # C
    c_params_str, c_ret_stmt = _c_params_and_return_init(norm_sig)
    c_code = (
        "#include <stdio.h>\n"
        "#include <stdlib.h>\n"
        "#include <stdbool.h>\n"
        "#include <string.h>\n\n"
        f"{_c_return_type(ret)} {fn}({c_params_str}) {{\n"
        "    // Write your code here\n"
        f"    {c_ret_stmt}\n"
        "}\n"
    )

    return {
        "java": java_code,
        "python": py_code,
        "javascript": js_code,
        "cpp": cpp_code,
        "c": c_code,
    }


def build_driver_templates(
    sig: Optional[FunctionSignatureSchema],
    execution_mode: str = "function",
    fallback_title: str = "",
) -> Dict[str, str]:
    """Build hidden backend test-harness drivers for executing function-based solutions on Judge0."""
    if execution_mode == "stdin":
        return {}

    norm_sig = normalize_signature(sig, fallback_title=fallback_title)
    fn = norm_sig.functionName
    ret = norm_sig.returnType
    param_types = [normalize_type(p.type) for p in norm_sig.parameters]
    param_names = [p.name for p in norm_sig.parameters]

    # Python driver
    py_driver = (
        "\n\nif __name__ == '__main__':\n"
        "    import json, re, sys\n"
        "    _raw = sys.stdin.read().strip()\n"
        "    _tokens = []\n"
        "    if _raw:\n"
        "        for _line in _raw.splitlines():\n"
        "            _s = _line.strip()\n"
        "            if not _s:\n"
        "                continue\n"
        "            if '=' in _s and not _s.startswith(('[', '{', '\"')):\n"
        "                _parts = re.split(r',\\s*(?=[a-zA-Z_]\\w*\\s*=)', _s)\n"
        "                for _p in _parts:\n"
        "                    _rhs = _p.split('=', 1)[1].strip()\n"
        "                    try:\n"
        "                        _tokens.append(json.loads(_rhs))\n"
        "                    except Exception:\n"
        "                        _tokens.append(_rhs.strip('\"\\''))\n"
        "            else:\n"
        "                try:\n"
        "                    _tokens.append(json.loads(_s))\n"
        "                except Exception:\n"
        "                    _tokens.append(_s)\n"
        f"    _sol = Solution()\n"
        f"    _fn = getattr(_sol, '{fn}')\n"
        f"    _res = _fn(*_tokens[:{len(param_types)}])\n"
        "    if _res is None:\n"
        "        _res = _tokens[0] if _tokens else None\n"
        "    if isinstance(_res, bool):\n"
        "        print('true' if _res else 'false')\n"
        "    elif isinstance(_res, str):\n"
        "        print(_res)\n"
        "    elif isinstance(_res, (list, dict)):\n"
        "        print(json.dumps(_res, separators=(',', ':')))\n"
        "    elif _res is not None:\n"
        "        print(_res)\n"
    )

    # JavaScript driver
    js_driver = (
        "\n\n;(function() {\n"
        "  const fs = require('fs');\n"
        "  const raw = fs.readFileSync(0, 'utf-8').trim();\n"
        "  const args = [];\n"
        "  if (raw) {\n"
        "    for (const line of raw.split(/\\r?\\n/)) {\n"
        "      const s = line.trim();\n"
        "      if (!s) continue;\n"
        "      if (s.includes('=') && !/^[\\[\\{\"]/.test(s)) {\n"
        "        const parts = s.split(/,\\s*(?=[a-zA-Z_]\\w*\\s*=)/);\n"
        "        for (const p of parts) {\n"
        "          const rhs = p.split('=').slice(1).join('=').trim();\n"
        "          try { args.push(JSON.parse(rhs)); } catch (_) { args.push(rhs.replace(/^['\"]|['\"]$/g, '')); }\n"
        "        }\n"
        "      } else {\n"
        "        try { args.push(JSON.parse(s)); } catch (_) { args.push(s); }\n"
        "      }\n"
        "    }\n"
        "  }\n"
        f"  const targetFn = typeof {fn} === 'function' ? {fn} : (typeof Solution === 'function' ? new Solution()['{fn}'].bind(new Solution()) : null);\n"
        "  if (!targetFn) { throw new Error('Solution function not found'); }\n"
        f"  let res = targetFn(...args.slice(0, {len(param_types)}));\n"
        "  if (res === undefined) res = args[0];\n"
        "  if (typeof res === 'string') console.log(res);\n"
        "  else if (res !== undefined) console.log(JSON.stringify(res));\n"
        "})();\n"
    )

    # Java driver (self-contained JSON/line parser inside public class Main)
    java_arg_decls = []
    java_call_args = []
    for idx, pt in enumerate(param_types):
        vname = f"arg{idx}"
        jtype = _java_type(pt)
        parser_call = {
            "int": f"Integer.parseInt(_tok({idx}))",
            "long": f"Long.parseLong(_tok({idx}))",
            "double": f"Double.parseDouble(_tok({idx}))",
            "boolean": f'Boolean.parseBoolean(_tok({idx}).toLowerCase())',
            "string": f"_unquote(_tok({idx}))",
            "int[]": f"_parseIntArr(_tok({idx}))",
            "long[]": f"_parseLongArr(_tok({idx}))",
            "double[]": f"_parseDoubleArr(_tok({idx}))",
            "string[]": f"_parseStrArr(_tok({idx}))",
            "int[][]": f"_parseInt2D(_tok({idx}))",
        }.get(pt, f"_unquote(_tok({idx}))")
        java_arg_decls.append(f"        {jtype} {vname} = {parser_call};")
        java_call_args.append(vname)

    call_expr = f"sol.{fn}({', '.join(java_call_args)})"
    if ret == "void":
        java_invoke = f"        {call_expr};\n" + (
            f"        System.out.println(_formatOut(arg0));" if param_types else ""
        )
    else:
        java_invoke = f"        System.out.println(_formatOut({call_expr}));"

    java_driver = (
        "\npublic class Main {\n"
        "    private static final List<String> _TOKENS = new ArrayList<>();\n"
        "    private static String _tok(int i) { return i < _TOKENS.size() ? _TOKENS.get(i) : \"\"; }\n"
        "    private static String _unquote(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.length() >= 2 && s.startsWith(\"\\\"\") && s.endsWith(\"\\\"\")) return s.substring(1, s.length() - 1);\n"
        "        return s;\n"
        "    }\n"
        "    private static int[] _parseIntArr(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.startsWith(\"[\") && s.endsWith(\"]\")) s = s.substring(1, s.length() - 1).trim();\n"
        "        if (s.isEmpty()) return new int[0];\n"
        "        String[] parts = s.split(\"[,\\\\s]+\");\n"
        "        int[] out = new int[parts.length];\n"
        "        for (int i = 0; i < parts.length; i++) out[i] = Integer.parseInt(parts[i].trim());\n"
        "        return out;\n"
        "    }\n"
        "    private static long[] _parseLongArr(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.startsWith(\"[\") && s.endsWith(\"]\")) s = s.substring(1, s.length() - 1).trim();\n"
        "        if (s.isEmpty()) return new long[0];\n"
        "        String[] parts = s.split(\"[,\\\\s]+\");\n"
        "        long[] out = new long[parts.length];\n"
        "        for (int i = 0; i < parts.length; i++) out[i] = Long.parseLong(parts[i].trim());\n"
        "        return out;\n"
        "    }\n"
        "    private static double[] _parseDoubleArr(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.startsWith(\"[\") && s.endsWith(\"]\")) s = s.substring(1, s.length() - 1).trim();\n"
        "        if (s.isEmpty()) return new double[0];\n"
        "        String[] parts = s.split(\"[,\\\\s]+\");\n"
        "        double[] out = new double[parts.length];\n"
        "        for (int i = 0; i < parts.length; i++) out[i] = Double.parseDouble(parts[i].trim());\n"
        "        return out;\n"
        "    }\n"
        "    private static String[] _parseStrArr(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.startsWith(\"[\") && s.endsWith(\"]\")) s = s.substring(1, s.length() - 1).trim();\n"
        "        if (s.isEmpty()) return new String[0];\n"
        "        String[] parts = s.split(\",\");\n"
        "        String[] out = new String[parts.length];\n"
        "        for (int i = 0; i < parts.length; i++) out[i] = _unquote(parts[i]);\n"
        "        return out;\n"
        "    }\n"
        "    private static int[][] _parseInt2D(String s) {\n"
        "        s = s.trim();\n"
        "        if (s.equals(\"[]\")) return new int[0][0];\n"
        "        List<int[]> rows = new ArrayList<>();\n"
        "        int depth = 0, start = -1;\n"
        "        for (int i = 1; i < s.length() - 1; i++) {\n"
        "            char c = s.charAt(i);\n"
        "            if (c == '[') { if (depth == 0) start = i; depth++; }\n"
        "            else if (c == ']') { depth--; if (depth == 0 && start != -1) rows.add(_parseIntArr(s.substring(start, i + 1))); }\n"
        "        }\n"
        "        return rows.toArray(new int[0][]);\n"
        "    }\n"
        "    private static String _formatOut(int v) { return String.valueOf(v); }\n"
        "    private static String _formatOut(long v) { return String.valueOf(v); }\n"
        "    private static String _formatOut(double v) { return String.valueOf(v); }\n"
        "    private static String _formatOut(boolean v) { return String.valueOf(v); }\n"
        "    private static String _formatOut(String v) { return v == null ? \"\" : v; }\n"
        "    private static String _formatOut(int[] arr) { return Arrays.toString(arr).replace(\", \", \",\"); }\n"
        "    private static String _formatOut(long[] arr) { return Arrays.toString(arr).replace(\", \", \",\"); }\n"
        "    private static String _formatOut(double[] arr) { return Arrays.toString(arr).replace(\", \", \",\"); }\n"
        "    private static String _formatOut(String[] arr) {\n"
        "        StringBuilder sb = new StringBuilder(\"[\");\n"
        "        for (int i = 0; i < arr.length; i++) { if (i > 0) sb.append(','); sb.append('\"').append(arr[i]).append('\"'); }\n"
        "        return sb.append(']').toString();\n"
        "    }\n"
        "    private static String _formatOut(int[][] mat) { return Arrays.deepToString(mat).replace(\", \", \",\"); }\n"
        "    public static void main(String[] args) throws Exception {\n"
        "        BufferedReader br = new BufferedReader(new InputStreamReader(System.in));\n"
        "        String line;\n"
        "        while ((line = br.readLine()) != null) {\n"
        "            String t = line.trim();\n"
        "            if (t.isEmpty()) continue;\n"
        "            if (t.contains(\"=\") && !t.startsWith(\"[\") && !t.startsWith(\"{\") && !t.startsWith(\"\\\"\")) {\n"
        "                for (String p : t.split(\",\\\\s*(?=[a-zA-Z_]\\\\w*\\\\s*=)\")) {\n"
        "                    int eq = p.indexOf('=');\n"
        "                    if (eq >= 0) _TOKENS.add(p.substring(eq + 1).trim());\n"
        "                }\n"
        "            } else {\n"
        "                _TOKENS.add(t);\n"
        "            }\n"
        "        }\n"
        + "\n".join(java_arg_decls)
        + "\n        Solution sol = new Solution();\n"
        + java_invoke
        + "\n    }\n"
        "}\n"
    )

    # C++ driver
    cpp_arg_decls = []
    cpp_call_args = []
    for idx, pt in enumerate(param_types):
        vname = f"arg{idx}"
        base_type = _cpp_return_type(pt)
        parser_call = {
            "int": f"stoi(_tok({idx}))",
            "long": f"stoll(_tok({idx}))",
            "double": f"stod(_tok({idx}))",
            "boolean": f'(_tok({idx}) == "true" || _tok({idx}) == "1")',
            "string": f"_unquote(_tok({idx}))",
            "int[]": f"_parseIntVec(_tok({idx}))",
            "long[]": f"_parseLongVec(_tok({idx}))",
            "double[]": f"_parseDoubleVec(_tok({idx}))",
            "string[]": f"_parseStrVec(_tok({idx}))",
            "int[][]": f"_parseInt2D(_tok({idx}))",
        }.get(pt, f"_unquote(_tok({idx}))")
        cpp_arg_decls.append(f"    {base_type} {vname} = {parser_call};")
        cpp_call_args.append(vname)

    cpp_call = f"_sol.{fn}({', '.join(cpp_call_args)})"
    if ret == "void":
        cpp_invoke = f"    {cpp_call};\n" + (f"    _printOut(arg0);\n" if param_types else "")
    else:
        cpp_invoke = f"    _printOut({cpp_call});\n"

    cpp_driver = (
        "static vector<string> _TOKENS;\n"
        "static string _tok(size_t i) { return i < _TOKENS.size() ? _TOKENS[i] : \"\"; }\n"
        "static string _trim(const string& s) { size_t a = s.find_first_not_of(\" \\t\\r\\n\"), b = s.find_last_not_of(\" \\t\\r\\n\"); return a == string::npos ? \"\" : s.substr(a, b - a + 1); }\n"
        "static string _unquote(string s) { s = _trim(s); if (s.size() >= 2 && s.front() == '\"' && s.back() == '\"') return s.substr(1, s.size() - 2); return s; }\n"
        "static void _push_line_tokens(const string& raw_line) {\n"
        "    string line = _trim(raw_line);\n"
        "    if (line.empty()) return;\n"
        "    if (line.find('=') != string::npos && line[0] != '[' && line[0] != '{' && line[0] != '\"') {\n"
        "        size_t i = 0, n = line.size();\n"
        "        while (i < n) {\n"
        "            size_t eq = line.find('=', i);\n"
        "            if (eq == string::npos) break;\n"
        "            size_t val_start = eq + 1;\n"
        "            int depth = 0; bool in_str = false; char q = 0;\n"
        "            size_t j = val_start;\n"
        "            while (j < n) {\n"
        "                char c = line[j];\n"
        "                if (in_str) { if (c == q && (j == 0 || line[j-1] != '\\\\')) in_str = false; }\n"
        "                else {\n"
        "                    if (c == '\"' || c == '\\'') { in_str = true; q = c; }\n"
        "                    else if (c == '[' || c == '{' || c == '(') depth++;\n"
        "                    else if (c == ']' || c == '}' || c == ')') depth--;\n"
        "                    else if (c == ',' && depth == 0) {\n"
        "                        size_t rest = line.find('=', j + 1);\n"
        "                        if (rest != string::npos) break;\n"
        "                    }\n"
        "                }\n"
        "                j++;\n"
        "            }\n"
        "            _TOKENS.push_back(_trim(line.substr(val_start, j - val_start)));\n"
        "            i = (j < n && line[j] == ',') ? j + 1 : j;\n"
        "        }\n"
        "    } else {\n"
        "        _TOKENS.push_back(line);\n"
        "    }\n"
        "}\n"
        "static vector<int> _parseIntVec(string s) { s = _trim(s); if (s.size() >= 2 && s.front()=='[' && s.back()==']') s = s.substr(1, s.size()-2); vector<int> v; stringstream ss(s); string item; while (getline(ss, item, ',')) { item = _trim(item); if (!item.empty()) v.push_back(stoi(item)); } return v; }\n"
        "static vector<long long> _parseLongVec(string s) { s = _trim(s); if (s.size() >= 2 && s.front()=='[' && s.back()==']') s = s.substr(1, s.size()-2); vector<long long> v; stringstream ss(s); string item; while (getline(ss, item, ',')) { item = _trim(item); if (!item.empty()) v.push_back(stoll(item)); } return v; }\n"
        "static vector<double> _parseDoubleVec(string s) { s = _trim(s); if (s.size() >= 2 && s.front()=='[' && s.back()==']') s = s.substr(1, s.size()-2); vector<double> v; stringstream ss(s); string item; while (getline(ss, item, ',')) { item = _trim(item); if (!item.empty()) v.push_back(stod(item)); } return v; }\n"
        "static vector<string> _parseStrVec(string s) { s = _trim(s); if (s.size() >= 2 && s.front()=='[' && s.back()==']') s = s.substr(1, s.size()-2); vector<string> v; stringstream ss(s); string item; while (getline(ss, item, ',')) { item = _unquote(item); if (!item.empty()) v.push_back(item); } return v; }\n"
        "static vector<vector<int>> _parseInt2D(string s) { vector<vector<int>> res; int d=0, st=-1; for (int i=1; i+1<(int)s.size(); i++) { if (s[i]=='['){ if(d==0) st=i; d++; } else if (s[i]==']'){ d--; if(d==0 && st!=-1) res.push_back(_parseIntVec(s.substr(st, i-st+1))); } } return res; }\n"
        "static void _printOut(int x) { cout << x << '\\n'; }\n"
        "static void _printOut(long long x) { cout << x << '\\n'; }\n"
        "static void _printOut(double x) { cout << x << '\\n'; }\n"
        "static void _printOut(bool x) { cout << (x ? \"true\" : \"false\") << '\\n'; }\n"
        "static void _printOut(const string& x) { cout << x << '\\n'; }\n"
        "static void _printOut(const vector<int>& v) { cout << '['; for(size_t i=0;i<v.size();i++){ if(i) cout<<','; cout<<v[i]; } cout << \"]\\n\"; }\n"
        "static void _printOut(const vector<long long>& v) { cout << '['; for(size_t i=0;i<v.size();i++){ if(i) cout<<','; cout<<v[i]; } cout << \"]\\n\"; }\n"
        "static void _printOut(const vector<double>& v) { cout << '['; for(size_t i=0;i<v.size();i++){ if(i) cout<<','; cout<<v[i]; } cout << \"]\\n\"; }\n"
        "static void _printOut(const vector<string>& v) { cout << '['; for(size_t i=0;i<v.size();i++){ if(i) cout<<','; cout<<'\"'<<v[i]<<'\"'; } cout << \"]\\n\"; }\n"
        "static void _printOut(const vector<vector<int>>& m) { cout << '['; for(size_t i=0;i<m.size();i++){ if(i) cout<<','; cout<<'['; for(size_t j=0;j<m[i].size();j++){ if(j) cout<<','; cout<<m[i][j]; } cout<<']'; } cout << \"]\\n\"; }\n"
        "int main() {\n"
        "    ios::sync_with_stdio(false); cin.tie(nullptr);\n"
        "    string line;\n"
        "    while (getline(cin, line)) {\n"
        "        _push_line_tokens(line);\n"
        "    }\n"
        + "\n".join(cpp_arg_decls)
        + "\n    Solution _sol;\n"
        + cpp_invoke
        + "    return 0;\n"
        "}\n"
    )

    # Lightweight C driver covering scalar, string, and int[] parameters
    c_lines = [
        "\nstatic char _BUF[65536];",
        "static int* _c_parse_int_arr(const char* s, int* out_n) {",
        "    int cap = 64, n = 0; int* arr = (int*)malloc(sizeof(int) * cap);",
        "    const char* p = s; char* end;",
        "    while (*p) {",
        "        if ((*p >= '0' && *p <= '9') || (*p == '-' && p[1] >= '0' && p[1] <= '9')) {",
        "            long v = strtol(p, &end, 10);",
        "            if (n >= cap) { cap *= 2; arr = (int*)realloc(arr, sizeof(int) * cap); }",
        "            arr[n++] = (int)v; p = end;",
        "        } else { p++; }",
        "    }",
        "    *out_n = n; return arr;",
        "}",
        "int main(void) {",
        "    char lines[16][4096]; int lc = 0; char raw[4096];",
        "    while (lc < 16 && fgets(raw, sizeof(raw), stdin)) {",
        "        size_t L = strlen(raw);",
        "        while (L > 0 && (raw[L-1] == '\\n' || raw[L-1] == '\\r' || raw[L-1] == ' ' || raw[L-1] == '\\t')) raw[--L] = '\\0';",
        "        char* s = raw; while (*s == ' ' || *s == '\\t') s++;",
        "        if (!*s) continue;",
        "        if (strchr(s, '=') && s[0] != '[' && s[0] != '{' && s[0] != '\"') {",
        "            char* p = s;",
        "            while (*p && lc < 16) {",
        "                char* eq = strchr(p, '='); if (!eq) break;",
        "                char* vs = eq + 1; while (*vs == ' ' || *vs == '\\t') vs++;",
        "                int depth = 0, in_s = 0; char q = 0; char* e = vs;",
        "                while (*e) {",
        "                    if (in_s) { if (*e == q && e > vs && e[-1] != '\\\\') in_s = 0; }",
        "                    else {",
        "                        if (*e == '\"' || *e == '\\'') { in_s = 1; q = *e; }",
        "                        else if (*e == '[' || *e == '{' || *e == '(') depth++;",
        "                        else if (*e == ']' || *e == '}' || *e == ')') depth--;",
        "                        else if (*e == ',' && depth == 0 && strchr(e + 1, '=')) break;",
        "                    }",
        "                    e++;",
        "                }",
        "                size_t tok_len = (size_t)(e - vs);",
        "                while (tok_len > 0 && (vs[tok_len-1] == ' ' || vs[tok_len-1] == '\\t')) tok_len--;",
        "                if (tok_len >= sizeof(lines[0])) tok_len = sizeof(lines[0]) - 1;",
        "                memcpy(lines[lc], vs, tok_len); lines[lc][tok_len] = '\\0'; lc++;",
        "                p = (*e == ',') ? e + 1 : e;",
        "            }",
        "        } else {",
        "            strncpy(lines[lc], s, sizeof(lines[0]) - 1); lines[lc][sizeof(lines[0]) - 1] = '\\0'; lc++;",
        "        }",
        "    }",
    ]
    c_call_args: List[str] = []
    for idx, pt in enumerate(param_types):
        if pt == "int[]":
            c_lines.append(f"    int _sz{idx} = 0; int* _a{idx} = _c_parse_int_arr(lc > {idx} ? lines[{idx}] : \"\", &_sz{idx});")
            c_call_args.extend([f"_a{idx}", f"_sz{idx}"])
        elif pt == "long":
            c_lines.append(f"    long long _a{idx} = lc > {idx} ? atoll(lines[{idx}]) : 0;")
            c_call_args.append(f"_a{idx}")
        elif pt == "double":
            c_lines.append(f"    double _a{idx} = lc > {idx} ? atof(lines[{idx}]) : 0.0;")
            c_call_args.append(f"_a{idx}")
        elif pt == "boolean":
            c_lines.append(f"    bool _a{idx} = lc > {idx} && (strcmp(lines[{idx}], \"true\") == 0 || strcmp(lines[{idx}], \"1\") == 0);")
            c_call_args.append(f"_a{idx}")
        elif pt == "string":
            c_lines.append(f"    char* _a{idx} = lc > {idx} ? lines[{idx}] : \"\";")
            c_lines.append(f"    if (_a{idx}[0] == '\"') {{ size_t _l = strlen(_a{idx}); if (_l >= 2) {{ _a{idx}[_l-1] = '\\0'; _a{idx}++; }} }}")
            c_call_args.append(f"_a{idx}")
        else:
            c_lines.append(f"    int _a{idx} = lc > {idx} ? atoi(lines[{idx}]) : 0;")
            c_call_args.append(f"_a{idx}")

    if ret in ("int[]", "long[]", "double[]", "string[]"):
        c_lines.append("    int _retSize = 0;")
        c_call_args.append("&_retSize")
        if ret == "int[]":
            c_lines.append(f"    int* _res = {fn}({', '.join(c_call_args)});")
            c_lines.append("    printf(\"[\"); for (int i = 0; i < _retSize; i++) { if (i) printf(\",\"); printf(\"%d\", _res[i]); } printf(\"]\\n\");")
        else:
            c_lines.append(f"    (void){fn}({', '.join(c_call_args)});")
    elif ret == "boolean":
        c_lines.append(f"    bool _res = {fn}({', '.join(c_call_args)}); printf(\"%s\\n\", _res ? \"true\" : \"false\");")
    elif ret == "double":
        c_lines.append(f"    printf(\"%g\\n\", {fn}({', '.join(c_call_args)}));")
    elif ret == "long":
        c_lines.append(f"    printf(\"%lld\\n\", {fn}({', '.join(c_call_args)}));")
    elif ret == "string":
        c_lines.append(f"    printf(\"%s\\n\", {fn}({', '.join(c_call_args)}));")
    elif ret == "void":
        c_lines.append(f"    {fn}({', '.join(c_call_args)});")
    else:
        c_lines.append(f"    printf(\"%d\\n\", {fn}({', '.join(c_call_args)}));")

    c_lines.append("    return 0;\n}\n")
    c_driver = "\n".join(c_lines)

    return {
        "java": java_driver,
        "python": py_driver,
        "javascript": js_driver,
        "cpp": cpp_driver,
        "c": c_driver,
    }


def _has_user_entrypoint(language: str, code: str) -> bool:
    if language == "java":
        return bool(re.search(r"\bpublic\s+static\s+void\s+main\s*\(", code))
    if language == "python":
        return "__name__" in code and "__main__" in code
    if language == "javascript":
        return "fs.readFileSync" in code or "process.stdin" in code
    if language in ("c", "cpp"):
        return bool(re.search(r"\bint\s+main\s*\(", code))
    return False


def normalize_code_for_comparison(code: str, language: str = "python") -> str:
    """Strip comments and all whitespace while preserving string literals."""
    if not code:
        return ""
    lang = (language or "").lower()
    if lang == "python":
        no_comments = re.sub(
            r'("""[\s\S]*?"""|\'\'\'[\s\S]*?\'\'\'|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|#[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    else:
        no_comments = re.sub(
            r'("(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\')|/\*[\s\S]*?\*/|//[^\n]*',
            lambda m: m.group(1) or "",
            code,
        )
    return re.sub(r"\s+", "", no_comments)


def _is_empty_stub_body(norm_code: str, language: str) -> bool:
    """Return True if candidate code is only an empty declaration stub with pass/{}/trivial placeholder."""
    lang = (language or "").lower()
    if lang == "python":
        # Check last class/def body ending only in pass or ...
        if norm_code.endswith(":pass") or norm_code.endswith(":..."):
            return True
    else:
        if re.search(r"\)\{\s*\}$", norm_code) or norm_code.endswith("){}return0;}") or norm_code.endswith("){}}"):
            # Simple empty braces `{}` immediately before closing class/EOF
            if re.search(r"\)\{(return;|return0;|return0L;|return0\.0;|returnfalse;|return\"\";|return\{\};|returnNULL;|returnnewint\[0\];|returnnewint\[0\]\[0\];|returnnewString\[0\];)?\}(\};?)?$", norm_code):
                return True
    return False


def is_meaningful_implementation(
    candidate_code: str,
    starter_code: str,
    language: str,
    default_starter: str = "",
) -> bool:
    """Detect whether candidate code contains actual implementation beyond starter code/comments/whitespace."""
    norm_cand = normalize_code_for_comparison(candidate_code, language)
    if not norm_cand:
        return False

    norm_cand_canonical = norm_cand.replace("publicclassSolution", "classSolution")
    for ref in (starter_code, default_starter):
        if ref:
            norm_ref = normalize_code_for_comparison(ref, language).replace("publicclassSolution", "classSolution")
            if norm_cand_canonical == norm_ref:
                return False

    if _is_empty_stub_body(norm_cand_canonical, language):
        return False

    return True


def combine_candidate_code_with_driver(
    language: str,
    candidate_code: str,
    driver_code: Optional[str],
    execution_mode: str = "function",
) -> str:
    """Combine candidate solution class/function with the hidden language-specific driver harness."""
    code = candidate_code or ""
    if execution_mode == "stdin" or not driver_code or not driver_code.strip():
        return code

    if _has_user_entrypoint(language, code):
        return code

    if language == "java":
        imports = ["import java.util.*;", "import java.io.*;"]
        body_lines = []
        for line in code.splitlines():
            stripped = line.strip()
            if stripped.startswith("import "):
                if stripped not in imports:
                    imports.append(stripped)
            else:
                body_lines.append(line)
        body = "\n".join(body_lines)
        body = re.sub(r"\bpublic\s+class\s+Solution\b", "class Solution", body)
        return "\n".join(imports) + "\n\n" + body.strip() + "\n" + driver_code

    if language == "python":
        prefix = "from typing import List, Optional, Dict, Set, Tuple, Any\n"
        if "from typing import" in code:
            prefix = ""
        return prefix + code.strip() + driver_code

    if language in ("cpp", "c"):
        includes = [
            "#include <stdio.h>",
            "#include <stdlib.h>",
            "#include <stdbool.h>",
            "#include <string.h>",
        ] if language == "c" else ["#include <bits/stdc++.h>", "using namespace std;"]
        body_lines = []
        for line in code.splitlines():
            stripped = line.strip()
            if stripped.startswith("#include ") or stripped == "using namespace std;":
                if stripped not in includes:
                    includes.append(stripped)
            else:
                body_lines.append(line)
        return "\n".join(includes) + "\n\n" + "\n".join(body_lines).strip() + "\n" + driver_code

    # JavaScript
    return code.strip() + driver_code
