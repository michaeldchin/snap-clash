FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=4173

WORKDIR /app

COPY --chown=node:node package.json ./
COPY --chown=node:node server.js shared.js host.js player.js ./
COPY --chown=node:node index.html play.html styles.css player.css favicon.svg ./

USER node

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 4173) + '/api/info').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server.js"]
