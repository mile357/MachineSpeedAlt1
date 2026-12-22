FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HOST=0.0.0.0 \
    PORT=8000 \
    DATA_DIR=/app/data

RUN groupadd -g 10001 appuser \
    && useradd -u 10001 -g 10001 -M -s /usr/sbin/nologin appuser \
    && mkdir -p /app /app/data \
    && chown -R 10001:10001 /app

WORKDIR /app

COPY --chown=10001:10001 server.py /app/server.py
COPY --chown=10001:10001 server /app/server
COPY --chown=10001:10001 public /app/public

USER 10001:10001

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=2).read()"

CMD ["python3", "server.py"]
