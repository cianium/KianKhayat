FROM node:24-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && node -e "require('sharp')" && npm cache clean --force
COPY --chown=node:node studio/server.mjs studio/config.mjs studio/core.mjs studio/store.mjs studio/catalog.mjs studio/import-legacy.mjs studio/views.mjs studio/view-util.mjs studio/profile.mjs studio/projects.mjs studio/certificates.mjs studio/articles.mjs studio/article-format.mjs studio/video.mjs studio/portfolio.mjs studio/portfolio-export.mjs studio/blog-migration.mjs studio/blog.mjs studio/blog-index.mjs studio/blog-seo.mjs studio/backup.mjs studio/healthcheck.mjs studio/blog.css studio/blog-ui.js studio/studio.css studio/writer-ui.js studio/studio-ui.js ./
COPY --chown=node:node public/favicon.svg public/favicon-96x96.png public/favicon.ico public/apple-touch-icon.png ./brand/
RUN mkdir /data && chown node:node /data
USER node
ENV NODE_ENV=production NODE_OPTIONS=--max-old-space-size=256 MALLOC_ARENA_MAX=2 PORT=8080 STUDIO_DB=/data/studio.sqlite
EXPOSE 8080
CMD ["node","/app/server.mjs"]
