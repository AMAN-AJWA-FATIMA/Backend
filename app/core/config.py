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
