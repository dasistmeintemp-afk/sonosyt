FROM python:3.12-slim

# yt-dlp needs a JavaScript runtime to read YouTube's player code reliably.
COPY --from=denoland/deno:bin /deno /usr/local/bin/deno

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

# PO-token provider (bgutil-ytdlp-pot-provider): proves to YouTube that the server is no
# bot, without any sign-in. sonosyt runs its server on 127.0.0.1:4416; the yt-dlp plugin
# finds it there by itself. Plugin and server use the same version.
ARG BGUTIL_VERSION=2.0.2
ENV SONOSYT_POT_HOME=/opt/bgutil DENO_DIR=/opt/bgutil/.deno DENO_NO_UPDATE_CHECK=1 DENO_NO_PROMPT=1
ADD https://github.com/Brainicism/bgutil-ytdlp-pot-provider/archive/refs/tags/${BGUTIL_VERSION}.tar.gz /tmp/bgutil.tar.gz
RUN mkdir -p /opt/bgutil \
    && tar -xzf /tmp/bgutil.tar.gz -C /opt/bgutil --strip-components=1 \
    && rm /tmp/bgutil.tar.gz \
    && cd /opt/bgutil/server \
    && deno install --allow-scripts=npm:canvas --frozen \
    && deno cache --frozen src/main.ts \
    && rm -rf "$DENO_DIR/npm" \
    && pip install --no-cache-dir "bgutil-ytdlp-pot-provider==${BGUTIL_VERSION}"

ARG VERSION=0.1.0
ENV PYTHONUNBUFFERED=1 SONOSYT_VERSION=${VERSION}
LABEL org.opencontainers.image.title="sonosyt" \
      org.opencontainers.image.description="YouTube-Ton auf Sonos-Lautsprechern" \
      org.opencontainers.image.source="https://github.com/dasistmeintemp-afk/sonosyt" \
      org.opencontainers.image.version="${VERSION}"
WORKDIR /app
COPY pyproject.toml README.md ./
COPY sonosyt ./sonosyt
RUN pip install --no-cache-dir .

VOLUME /cache
# Lets Docker (and the Unraid Docker tab) show whether the server answers.
HEALTHCHECK --interval=60s --timeout=6s --start-period=40s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:%s/api/ping' % (os.environ.get('SONOSYT_PORT') or '8327'), timeout=5)"
EXPOSE 8327
ENTRYPOINT ["sonosyt", "serve", "--cache-dir", "/cache", "--auto-update"]
