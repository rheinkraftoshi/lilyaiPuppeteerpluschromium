# LilyAi Browser MCP: Node.js gateway + Puppeteer driving a real Chromium.
FROM node:22-bookworm-slim

# Chromium from Debian plus the libraries/fonts it needs. procps provides `ps`,
# which the service uses to measure Chromium's total memory.
# fonts-noto-core covers Arabic/Hebrew/Thai/Indic/Cyrillic; fonts-noto-cjk covers Chinese/Japanese/Korean.
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      chromium \
      ca-certificates \
      dumb-init \
      procps \
      fontconfig \
      fonts-liberation \
      fonts-noto-color-emoji \
      fonts-noto-core \
      fonts-noto-cjk \
 && fc-cache -f \
 && rm -rf /var/lib/apt/lists/*

ENV NODE_ENV=production \
    LANG=C.UTF-8 \
    LC_ALL=C.UTF-8 \
    PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
    CHROMIUM_NO_SANDBOX=true \
    HOST=0.0.0.0

WORKDIR /app

# Install all dependencies (vite/tsx/typescript are needed to build and to run the TS server).
COPY package.json ./
RUN NODE_ENV=development npm install --no-audit --no-fund

COPY . .
RUN npm run build

# Run as an unprivileged user. /app must be writable for the auto-generated .runtime-api-key.
RUN useradd --create-home --uid 10001 lily && chown -R lily:lily /app
USER lily

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

# dumb-init forwards SIGTERM so Render deploys shut Chromium down cleanly.
ENTRYPOINT ["dumb-init", "--"]
CMD ["node_modules/.bin/tsx", "server.ts"]
