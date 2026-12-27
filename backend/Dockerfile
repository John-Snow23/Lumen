FROM python:3.13-slim
WORKDIR /app
ENV HF_HOME=/models PYTHONUNBUFFERED=1
# Without this, transformers fetches BGE-M3 a second time in another file format (2 GB more).
ENV DISABLE_SAFETENSORS_CONVERSION=1

COPY requirements.txt .
# CPU build of PyTorch first: the default Linux wheel pulls in several GB of CUDA libraries.
RUN pip install --no-cache-dir --index-url https://download.pytorch.org/whl/cpu \
      "$(grep '^torch==' requirements.txt)" \
 && pip install --no-cache-dir -r requirements.txt

COPY app ./app
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
