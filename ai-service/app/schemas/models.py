from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field


class ResumeAnalyzeRequest(BaseModel):
    fileName: str
    contentBase64: Optional[str] = None
    rawText: Optional[str] = None


class ResumeAnalyzeResponse(BaseModel):
    extractedText: str
    extractedSkills: List[str] = Field(default_factory=list)
    programmingLanguages: List[str] = Field(default_factory=list)
    projects: List[Dict[str, Any]] = Field(default_factory=list)
    experience: List[Dict[str, Any]] = Field(default_factory=list)
    internships: List[Dict[str, Any]] = Field(default_factory=list)
    certifications: List[str] = Field(default_factory=list)
    education: List[str] = Field(default_factory=list)


class QuestionHistoryItem(BaseModel):
    questionText: str
    normalizedQuestion: Optional[str] = None
    questionFingerprint: Optional[str] = None
    topic: Optional[str] = None


class GenerateQuestionsRequest(BaseModel):
    field: str
    category: str
    difficulty: str
    numberOfQuestions: Literal[3, 5, 10] = 5
    candidateSkills: List[str] = Field(default_factory=list)
    resumeSummary: Optional[Dict[str, Any]] = None
    weakTopics: List[str] = Field(default_factory=list)
    previousQuestions: List[QuestionHistoryItem] = Field(default_factory=list)


class TestCaseSchema(BaseModel):
    input: str
    expectedOutput: str
    explanation: Optional[str] = None


class FunctionParameterSchema(BaseModel):
    name: str
    type: str


class FunctionSignatureSchema(BaseModel):
    functionName: str
    parameters: List[FunctionParameterSchema] = Field(default_factory=list)
    returnType: str = "int"


class GeneratedQuestionSchema(BaseModel):
    questionId: str
    questionText: str
    questionType: Literal[
        "conceptual",
        "technical",
        "coding",
        "scenario",
        "problem-solving",
        "behavioral",
        "resume-based",
        "debugging",
        "system-design",
    ]
    topic: str
    difficulty: str
    expectedConcepts: List[str] = Field(default_factory=list)
    expectedAnswer: str
    evaluationRubric: List[str] = Field(default_factory=list)
    maxMarks: int = 100
    suggestedTimeSeconds: int = 180
    problemTitle: Optional[str] = None
    inputFormat: Optional[str] = None
    outputFormat: Optional[str] = None
    constraints: List[str] = Field(default_factory=list)
    suggestedLanguage: Optional[str] = None
    executionMode: Literal["function", "stdin"] = "function"
    functionSignature: Optional[FunctionSignatureSchema] = None
    expectedTimeComplexity: str = ""
    expectedSpaceComplexity: str = ""
    referenceSolution: str = ""
    sampleTestCases: List[TestCaseSchema] = Field(default_factory=list)
    hiddenTestCases: List[TestCaseSchema] = Field(default_factory=list)
    starterCode: Dict[str, str] = Field(default_factory=dict)
    driverCode: Dict[str, str] = Field(default_factory=dict)
    aiProvider: str = ""
    aiModel: str = ""
    normalizedQuestion: str = ""
    questionFingerprint: str = ""


class GenerateQuestionsResponse(BaseModel):
    questions: List[GeneratedQuestionSchema]


class CheckDuplicatesRequest(BaseModel):
    candidateQuestions: List[str]
    historicalQuestions: List[str] = Field(default_factory=list)
    threshold: Optional[float] = None


class DuplicateCheckResult(BaseModel):
    question: str
    normalizedQuestion: str
    questionFingerprint: str
    isDuplicate: bool
    maxSimilarity: float
    matchedQuestion: Optional[str] = None


class CheckDuplicatesResponse(BaseModel):
    results: List[DuplicateCheckResult]


class EvaluateAnswerRequest(BaseModel):
    questionText: str
    questionType: str
    topic: str
    difficulty: str
    expectedConcepts: List[str] = Field(default_factory=list)
    referenceAnswer: str
    evaluationRubric: List[str] = Field(default_factory=list)
    candidateAnswer: str
    originalTranscript: Optional[str] = None
    speechMetrics: Optional[Dict[str, Any]] = None


class EvaluateCodeRequest(BaseModel):
    questionText: str
    problemTitle: Optional[str] = None
    topic: str
    difficulty: str
    constraints: List[str] = Field(default_factory=list)
    expectedConcepts: List[str] = Field(default_factory=list)
    referenceAnswer: str = ""
    programmingLanguage: str
    sourceCode: str
    explanation: str = ""
    testCasesPassed: int = Field(ge=0)
    totalTestCases: int = Field(ge=0)
    executionStatus: str = "Unknown"
    executionTimeMs: Optional[float] = None
    memoryKb: Optional[float] = None
    stderr: Optional[str] = None


class EvaluationResponse(BaseModel):
    overallScore: float = Field(ge=0, le=100)
    parameterScores: Dict[str, float]
    correctConcepts: List[str] = Field(default_factory=list)
    incorrectConcepts: List[str] = Field(default_factory=list)
    missingConcepts: List[str] = Field(default_factory=list)
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    feedback: str
    suggestedImprovement: str
    referenceAnswer: str
    recommendedTopics: List[str] = Field(default_factory=list)
    communicationAnalysis: Optional[Dict[str, Any]] = None
    evaluationStatus: Literal["completed", "failed", "pending"] = "completed"
    aiProvider: str = ""
    aiModel: str = ""


class AnalyzeCommunicationRequest(BaseModel):
    transcript: str
    durationSeconds: Optional[float] = None
    pauseCount: Optional[int] = None
    longPauseCount: Optional[int] = None


class AnalyzeCommunicationResponse(BaseModel):
    available: bool
    communicationScore: Optional[float] = None
    wordCount: int = 0
    wordsPerMinute: Optional[float] = None
    fillerWordCount: int = 0
    fillerWordsDetected: Dict[str, int] = Field(default_factory=dict)
    longPauses: Optional[int] = None
    repetitionScore: Optional[float] = None
    claritySummary: str = ""


class GenerateFeedbackRequest(BaseModel):
    field: str
    category: str
    difficulty: str
    questionEvaluations: List[Dict[str, Any]]


class GenerateReportRequest(BaseModel):
    field: str
    category: str
    difficulty: str
    overallScore: float
    technicalScore: Optional[float] = None
    codingScore: Optional[float] = None
    communicationScore: Optional[float] = None
    topicWiseScores: Dict[str, float] = Field(default_factory=dict)
    questionSummaries: List[Dict[str, Any]] = Field(default_factory=list)


class GenerateReportResponse(BaseModel):
    strengths: List[str] = Field(default_factory=list)
    weaknesses: List[str] = Field(default_factory=list)
    executiveFeedback: str
    improvementPlan: Dict[str, Any]
    aiProvider: str = ""
    aiModel: str = ""


class RecommendTopicsRequest(BaseModel):
    field: Optional[str] = None
    topicScores: Dict[str, float] = Field(default_factory=dict)
    missedConcepts: List[str] = Field(default_factory=list)
    recentScores: List[float] = Field(default_factory=list)


class RecommendTopicsResponse(BaseModel):
    weakTopics: List[Dict[str, Any]] = Field(default_factory=list)
    recommendations: List[Dict[str, Any]] = Field(default_factory=list)
