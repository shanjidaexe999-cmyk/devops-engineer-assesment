FROM node:22-alpine

ENV NODE_ENV=production

WORKDIR /app

COPY package*.json ./

RUN npm ci --omit=dev && npm cache clean --force && rm -rf /usr/local/lib/node_modules/npm

COPY --chown=node:node src ./src

USER 1000:1000

EXPOSE 3000

CMD ["node", "src/server.js"]
