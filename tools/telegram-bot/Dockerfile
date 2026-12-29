# CITA Telegram bot. Runs under docker compose next to the website and Ollama.
# The docker CLI + compose and buildx plugins are included so the bot can rebuild the "web" service
# through the host's Docker socket (mounted in docker-compose.yaml).
FROM docker:29.8.1-cli AS dockercli

FROM python:3.12-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends git libgomp1 ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=dockercli /usr/local/libexec/docker/cli-plugins/docker-compose /usr/local/libexec/docker/cli-plugins/docker-compose
COPY --from=dockercli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
# The repo is mounted from the host and owned by another uid; let git work on it.
RUN git config --system --add safe.directory '*' \
 && mkdir -p /data && chmod 1777 /data

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .

# /data holds the background-removal model (~170 MB, downloaded on first use) and git's HOME.
# NUMBA_CACHE_DIR: rembg (via numba) caches compiled code and the bot is not root, so
# site-packages is read-only; /tmp is always writable (it is rebuilt in seconds).
ENV PYTHONUNBUFFERED=1 HOME=/data U2NET_HOME=/data/u2net NUMBA_CACHE_DIR=/tmp/numba
CMD ["python", "bot.py"]
