import base64
import hashlib
import hmac
import json
import time
from pathlib import Path, PurePosixPath

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError

from app.core.config import settings


class ObjectStorageError(Exception):
    """Raised when object storage operations fail."""


class ObjectStorage:
    def __init__(self):
        self.provider = settings.storage_provider.lower()
        self.root = None
        self.client = None
        self.bucket_name = None

        if self.provider == "local":
            self.root = Path(settings.files_directory).expanduser().resolve()

            try:
                self.root.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                raise ObjectStorageError(
                    "Local file storage directory is unavailable."
                ) from exc

            return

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
            raise ObjectStorageError(
                "Unsupported storage provider. Use 'local', 'b2', or 'r2'."
            )

        if not endpoint_url or not access_key or not secret_key:
            raise ObjectStorageError("Object storage credentials are not configured.")

        if not bucket_name:
            raise ObjectStorageError("Object storage bucket name is not configured.")

        self.bucket_name = bucket_name

        try:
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
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStorageError("Could not initialize object storage.") from exc

    def _file_path(self, object_key: str) -> Path:
        if not self.root or "\\" in object_key or "\x00" in object_key:
            raise ObjectStorageError("Invalid storage key.")

        key = PurePosixPath(object_key)

        if (
            key.is_absolute()
            or not key.parts
            or any(part in ("", ".", "..") for part in key.parts)
        ):
            raise ObjectStorageError("Invalid storage key.")

        path = self.root.joinpath(*key.parts).resolve()

        try:
            path.relative_to(self.root)
        except ValueError as exc:
            raise ObjectStorageError("Invalid storage path.") from exc

        return path

    def upload_file(
        self,
        file_bytes: bytes,
        object_key: str,
        content_type: str,
    ) -> None:
        if self.provider == "local":
            path = self._file_path(object_key)

            try:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_bytes(file_bytes)
            except OSError as exc:
                raise ObjectStorageError("File upload failed.") from exc

            return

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
        expiration = (
            expires_seconds
            if expires_seconds is not None
            else settings.storage_signed_url_expire_seconds
        )

        if expiration <= 0:
            raise ObjectStorageError("URL expiration must be positive.")

        if self.provider == "local":
            path = self._file_path(object_key)

            if not path.is_file():
                raise ObjectStorageError("Stored file does not exist.")

            payload = json.dumps(
                {
                    "key": object_key,
                    "exp": int(time.time()) + expiration,
                },
                separators=(",", ":"),
            ).encode()

            encoded = base64.urlsafe_b64encode(payload).rstrip(b"=").decode()
            secret = settings.jwt_secret_key.get_secret_value().encode()
            signature = hmac.new(
                secret,
                encoded.encode(),
                hashlib.sha256,
            ).digest()
            signature_text = base64.urlsafe_b64encode(signature).rstrip(b"=").decode()

            return f"/storage/files/{encoded}.{signature_text}"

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

    def get_file_path(self, token: str) -> Path:
        if self.provider != "local":
            raise ObjectStorageError(
                "File-token downloads are only used with local storage."
            )

        try:
            encoded, supplied_signature = token.split(".", 1)
            secret = settings.jwt_secret_key.get_secret_value().encode()

            expected_signature = hmac.new(
                secret,
                encoded.encode(),
                hashlib.sha256,
            ).digest()

            supplied_bytes = base64.urlsafe_b64decode(
                supplied_signature + "=" * (-len(supplied_signature) % 4)
            )

            if not hmac.compare_digest(expected_signature, supplied_bytes):
                raise ObjectStorageError("Invalid file link.")

            payload_bytes = base64.urlsafe_b64decode(
                encoded + "=" * (-len(encoded) % 4)
            )
            payload = json.loads(payload_bytes)

            if int(payload["exp"]) <= int(time.time()):
                raise ObjectStorageError("File link has expired.")

            path = self._file_path(payload["key"])

            if not path.is_file():
                raise ObjectStorageError("Stored file does not exist.")

            return path

        except ObjectStorageError:
            raise
        except (ValueError, KeyError, TypeError) as exc:
            raise ObjectStorageError("Invalid file link.") from exc

    def delete_file(self, object_key: str) -> None:
        if self.provider == "local":
            path = self._file_path(object_key)

            try:
                if path.is_file():
                    path.unlink()
            except OSError as exc:
                raise ObjectStorageError("File deletion failed.") from exc

            return

        try:
            self.client.delete_object(
                Bucket=self.bucket_name,
                Key=object_key,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStorageError("File deletion failed.") from exc
