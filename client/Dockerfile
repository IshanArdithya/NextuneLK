
# Base image
FROM node:24-alpine AS base

# Install dependencies only when needed
FROM base AS deps

RUN apk add --no-cache libc6-compat
WORKDIR /app

# Install dependencies
COPY package.json package-lock.json* ./
RUN npm ci --legacy-peer-deps

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Pass environment variables during build
ARG NEXT_PUBLIC_API_BASE_URL
ENV NEXT_PUBLIC_API_BASE_URL=$NEXT_PUBLIC_API_BASE_URL

# Where Next forwards /api when a request reaches it rather than the reverse
# proxy; rewrites are fixed at build time.
ARG API_INTERNAL_URL=http://server:8001
ENV API_INTERNAL_URL=$API_INTERNAL_URL

ARG NEXT_PUBLIC_ADMIN_URI_PATH
ENV NEXT_PUBLIC_ADMIN_URI_PATH=$NEXT_PUBLIC_ADMIN_URI_PATH

# Where the usage page's connection check reaches the server directly, past
# Cloudflare (e.g. https://ping.nextune.live:2053). Empty: through the site.
ARG NEXT_PUBLIC_PING_URL
ENV NEXT_PUBLIC_PING_URL=$NEXT_PUBLIC_PING_URL

# Disable telemetry during build
ENV NEXT_TELEMETRY_DISABLED=1

RUN npm run build

# Production image, copy all the files and run next
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# The server also calls the API itself at runtime (the setup guides), so the
# in-network address is needed here too, not only for the build's rewrites.
ARG API_INTERNAL_URL=http://server:8001
ENV API_INTERNAL_URL=$API_INTERNAL_URL

RUN addgroup --system --gid 1001 nodejs
RUN adduser --system --uid 1001 nextjs

# Set up proper permissions
COPY --from=builder /app/public ./public

# Automatically leverage output traces to reduce image size
# https://nextjs.org/docs/advanced-features/output-file-tracing
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs

EXPOSE 3000

ENV PORT=3000
# set hostname to localhost
ENV HOSTNAME="0.0.0.0"

# /usage is the one page that is always public, whatever NEXT_PUBLIC_PUBLIC_PAGES says.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/usage').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "server.js"]
