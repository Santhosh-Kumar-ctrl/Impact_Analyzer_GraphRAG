import logging
import re
import threading
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4

from config import DOCS_FOLDER

logger = logging.getLogger(__name__)
MAX_UPLOAD_BYTES = 25 * 1024 * 1024


class DocumentService:
    def __init__(self, documents_directory: str | Path = DOCS_FOLDER) -> None:
        self.root = Path(documents_directory).resolve()
        self._lock = threading.RLock()
        self._jobs: dict[str, dict[str, str | None]] = {}
        self._latest_job_by_document: dict[str, str] = {}

    def list_documents(self) -> list[dict]:
        documents = []
        if not self.root.exists():
            return documents

        with self._lock:
            jobs = {
                document_id: self._jobs[job_id].copy()
                for document_id, job_id in self._latest_job_by_document.items()
                if job_id in self._jobs
            }

        for path in sorted(self.root.rglob("*")):
            if not path.is_file() or path.suffix.lower() != ".pdf":
                continue
            resolved_path = path.resolve()
            if not resolved_path.is_relative_to(self.root):
                continue

            document_id = path.relative_to(self.root).as_posix()
            job = jobs.get(document_id)
            stat = path.stat()
            documents.append(
                {
                    "document_id": document_id,
                    "filename": path.name,
                    "size_bytes": stat.st_size,
                    "modified_at": datetime.fromtimestamp(
                        stat.st_mtime, timezone.utc
                    ).isoformat(),
                    "ingestion_status": job["status"] if job else "not_started",
                    "job_id": job["job_id"] if job else None,
                    "error": job["error"] if job else None,
                }
            )
        return documents

    def save_upload(self, filename: str, content: bytes) -> dict[str, str | None]:
        normalized_filename = filename.replace("\\", "/").rsplit("/", 1)[-1]
        if not normalized_filename.lower().endswith(".pdf"):
            raise ValueError("Only PDF documents can be uploaded.")
        if not content.startswith(b"%PDF-"):
            raise ValueError("The uploaded file is not a valid PDF.")
        if len(content) > MAX_UPLOAD_BYTES:
            raise ValueError("The PDF exceeds the 25 MB upload limit.")
        if not normalized_filename.strip():
            raise ValueError("A filename is required.")

        safe_name = re.sub(r"[^A-Za-z0-9._-]+", "_", normalized_filename).strip("._")
        if not safe_name:
            safe_name = "document.pdf"
        upload_directory = self.root / "uploads"
        upload_directory.mkdir(parents=True, exist_ok=True)
        document_id = f"uploads/{uuid4().hex}_{safe_name}"
        path = (self.root / document_id).resolve()
        if not path.is_relative_to(self.root):
            raise ValueError("Invalid document filename.")
        path.write_bytes(content)

        job_id = uuid4().hex
        job = {
            "job_id": job_id,
            "document_id": document_id,
            "filename": safe_name,
            "status": "queued",
            "error": None,
            "path": str(path),
        }
        with self._lock:
            self._jobs[job_id] = job
            self._latest_job_by_document[document_id] = job_id
        return {key: value for key, value in job.items() if key != "path"}

    def get_job(self, job_id: str) -> dict | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            return {key: value for key, value in job.items() if key != "path"}

    def ingest(self, job_id: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return
            job["status"] = "processing"
            path = job["path"]

        try:
            from Ingestion_pipeline import advanced_ingestion_pipeline

            advanced_ingestion_pipeline([path])
        except Exception:
            logger.exception("Document ingestion failed for job %s", job_id)
            with self._lock:
                job["status"] = "failed"
                job["error"] = "Ingestion failed. Check the backend logs for details."
        else:
            with self._lock:
                job["status"] = "completed"

