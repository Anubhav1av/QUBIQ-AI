from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    port: int = 8000
    internal_service_secret: str = "dev-internal-secret-change-in-production"

    # MongoDB
    mongodb_uri: str = "mongodb://127.0.0.1:27017/ai_mock_interview"
    mongodb_db_name: str = "ai_mock_interview"

    # JWT & CORS
    jwt_secret: str = "local-dev-jwt-secret-2026-ai-mock-interview"
    jwt_refresh_secret: str = "local-dev-refresh-secret-2026-ai-mock-interview"
    jwt_expires_minutes: int = 120
    jwt_refresh_days: int = 7
    frontend_url: str = "http://localhost:5173"

    # AI Providers & Reliability (Gemini Primary -> Groq Secondary Fallback)
    llm_provider_order: str = "gemini,groq"
    llm_provider: str = "gemini"  # gemini | groq
    llm_api_key: str = ""
    llm_model: str = "gemini-3.5-flash-lite"
    llm_fallback_models: str = "gemma-4-31b-it,gemma-4-26b-a4b-it,gemini-flash-lite-latest"
    llm_base_url: str = ""

    groq_api_key: str = ""
    groq_model: str = "openai/gpt-oss-120b"
    groq_fallback_models: str = "openai/gpt-oss-20b,qwen/qwen3.8-27b"
    groq_base_url: str = "https://api.groq.com/openai/v1"

    llm_timeout_seconds: int = 20
    llm_max_total_seconds: int = 60
    llm_max_retries: int = 1
    llm_provider_cooldown_seconds: int = 300
    llm_circuit_breaker_threshold: int = 3
    similarity_threshold: float = 0.72
    log_level: str = "INFO"

    # Judge0 Code Execution
    code_execution_api_url: str = "https://ce.judge0.com"
    code_execution_api_key: str = ""
    code_execution_api_host: str = ""

    # Speech & Email
    speech_api_key: str = ""
    speech_provider: str = "browser"
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_pass: str = ""
    email_from: str = "noreply@aimockinterview.local"


settings = Settings()
