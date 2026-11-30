import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings


class ObjectStorageError(Exception):
    """Raised when object storage operations fail."""


class ObjectStorage:
    def __init__(self):
        self.provider = settings.storage_provider.lower()

        if self.provider == "r2":
            endpoint_url = (
                settings.r2_endpoint_url
                or f"https://{settings.r2_account_id}.r2.cloudflarestorage.com"
            )
            region_name = "auto"
            access_key = settings.r2_access_key_id
            secret_key = settings.r2_secret_access_key

            bucket_name = settings.r2_bucket_name or settings.storage_bucket_name

        elif self.provider == "b2":
            endpoint_url = settings.b2_endpoint_url
            region_name = settings.b2_region
            access_key = settings.b2_access_key_id
            secret_key = settings.b2_secret_access_key

            bucket_name = settings.b2_bucket_name or settings.storage_bucket_name

        else:
            raise ObjectStorageError("Unsupported storage provider. Use 'r2' or 'b2'.")

        if not endpoint_url or not access_key or not secret_key:
            raise ObjectStorageError("Object storage credentials are not configured.")

        if not bucket_name:
            raise ObjectStorageError("Object storage bucket name is not configured.")

        self.bucket_name = bucket_name

        self.client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            region_name=region_name,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key.get_secret_value(),
            config=Config(
                signature_version="s3v4",
                s3={"addressing_style": "path"},
            ),
        )

    def upload_file(
        self,
        file_bytes: bytes,
        object_key: str,
        content_type: str,
    ) -> None:
        try:
            self.client.put_object(
                Bucket=self.bucket_name,
                Key=object_key,
                Body=file_bytes,
                ContentType=content_type,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStorageError("File upload failed.") from exc

    def generate_signed_url(
        self,
        object_key: str,
        expires_seconds: int | None = None,
    ) -> str:
        expiration = expires_seconds or settings.storage_signed_url_expire_seconds

        try:
            return self.client.generate_presigned_url(
                ClientMethod="get_object",
                Params={
                    "Bucket": self.bucket_name,
                    "Key": object_key,
                },
                ExpiresIn=expiration,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStorageError("Could not generate signed URL.") from exc

    def delete_file(self, object_key: str) -> None:
        try:
            self.client.delete_object(
                Bucket=self.bucket_name,
                Key=object_key,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStorageError("File deletion failed.") from exc
