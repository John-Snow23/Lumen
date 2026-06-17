from fastapi import FastAPI

app = FastAPI(title="Lumen")


@app.get("/health")
def health():
    return {"status": "ok"}
