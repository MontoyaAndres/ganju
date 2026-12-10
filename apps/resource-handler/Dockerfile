FROM node:25-alpine
WORKDIR /repo

# Chromium + dependencies for playwright in alpine
RUN apk add --no-cache \
    chromium \
    nss \
    freetype \
    harfbuzz \
    ca-certificates \
    ttf-freefont \
    font-noto-emoji
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium-browser

# Workspace skeleton — every workspace package.json is needed for npm install
COPY package.json package-lock.json ./
COPY packages/tsconfig packages/tsconfig
COPY packages/db/package.json packages/db/
COPY packages/ui/package.json packages/ui/
COPY packages/utils/package.json packages/utils/
COPY apps/api/package.json apps/api/
COPY apps/mcp/package.json apps/mcp/
COPY apps/web/package.json apps/web/
COPY apps/resource-handler/package.json apps/resource-handler/

RUN npm install --no-audit --no-fund

# Sources we actually need to build
COPY packages/db packages/db
COPY packages/utils packages/utils
COPY apps/resource-handler apps/resource-handler

RUN npm --workspace @ganju/utils run build
RUN npm --workspace @ganju/db run build
RUN npm --workspace @ganju/resource-handler run build

WORKDIR /repo/apps/resource-handler
ENV NODE_ENV=production
ENV PORT=8082
EXPOSE 8082
CMD ["node", "dist/server.js"]
