from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    # Database
    db_host: str
    db_port: int
    db_name: str
    db_user: str
    db_password: SecretStr

    # JWT authentication
    jwt_secret_key: SecretStr
    openai_api_key: SecretStr | None = None
    access_token_expire_minutes: int = 15
    refresh_token_expire_days: int = 14

    # Object storage
    storage_provider: str = "local"
    files_directory: str = "files"

    storage_bucket_name: str = ""

    storage_signed_url_expire_seconds: int = 900

    # Cloudflare R2
    r2_account_id: str = ""
    r2_access_key_id: str = ""
    r2_secret_access_key: SecretStr | None = None
    r2_bucket_name: str = ""
    r2_endpoint_url: str = ""

    # Local AI models (downloaded GGUF files and in-process inference)
    local_models_directory: str = "models"
    local_model_allowed_hosts: str = "huggingface.co,hf.co"
    local_model_max_bytes: int = 8 * 1024 * 1024 * 1024
    local_model_context_size: int = 4096
    local_model_threads: int | None = None

    # Server-side speech synthesis (eSpeak NG) used for tutor lip-sync
    tts_enabled: bool = True
    tts_rate_wpm: int = 150
    tts_max_chars: int = 1500

    # Backblaze B2 (S3-compatible)
    b2_endpoint_url: str = ""
    b2_region: str = "us-west-004"
    b2_access_key_id: str = ""
    b2_secret_access_key: SecretStr | None = None
    b2_bucket_name: str = ""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )


settings = Settings()
