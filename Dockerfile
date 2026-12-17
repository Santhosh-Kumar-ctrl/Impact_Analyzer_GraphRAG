FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_DEFAULT_TIMEOUT=180

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libgl1 \
        libglib2.0-0 \
        libmagic1 \
        libtesseract-dev \
        poppler-utils \
        tesseract-ocr \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN python -m pip install --no-cache-dir -r requirements.txt

RUN python -m pip install --no-cache-dir \
    --index-url https://download.pytorch.org/whl/cpu \
    "torch==2.15.0+cpu" \
    "torchvision==0.29.1+cpu"

RUN python -m pip install --no-cache-dir \
    "unstructured[pdf]==0.27.1" \
    unstructured-inference

COPY . ./

RUN useradd --create-home --uid 10001 app \
    && chown -R app:app /app

USER app

CMD ["python", "Retrieval.py"]
