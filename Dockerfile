FROM node:24-bookworm-slim AS protected
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-noto-cjk ca-certificates
COPY package.json package-lock.json ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi && npm ci --omit=dev --no-audit --fetch-retries=1 --fetch-timeout=20000
COPY *.js ./
COPY public ./public
COPY migrations ./migrations
RUN chmod a+r *.js package*.json && chmod -R a+rX public migrations
USER node
ENV NODE_ENV=production
CMD ["node","protected.js"]
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node tour ./tour

# 預設只建置展示站。受保護系統可另外使用 --target protected。
FROM node:24-bookworm-slim AS showcase
WORKDIR /srv
COPY --chmod=0644 package.json package-lock.json ./
RUN --mount=type=secret,id=build_ca if [ -f /run/secrets/build_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/build_ca; fi && npm ci --omit=dev --omit=optional --ignore-scripts --no-audit --fetch-retries=2 --fetch-timeout=30000 && npm cache clean --force
COPY --chown=node:node online.js tour-app.js tour-ai.js tour-line.js tour-video.js tour-catalog.js showcase-db.js ./
COPY --chown=node:node scripts/lessons.js ./scripts/
COPY --chown=node:node scripts/media ./scripts/media
COPY --chown=node:node public/mark.svg public/icons.svg public/app.webmanifest public/icon*.png public/offline.html public/sw.js public/lucide-LICENSE.txt ./public/
COPY --chown=node:node tour ./tour
USER node
ENV NODE_ENV=production
EXPOSE 10000
HEALTHCHECK --interval=15s --timeout=3s --start-period=10s --retries=3 CMD ["node","-e","fetch('http://127.0.0.1:'+(process.env.PORT||10000)+'/api/health',{signal:AbortSignal.timeout(2000)}).then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"]
CMD ["node","online.js"]
