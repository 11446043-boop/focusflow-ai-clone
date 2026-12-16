FROM node:24-bookworm-slim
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
CMD ["node","online.js"]
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node tour ./tour
