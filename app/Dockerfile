FROM node:24.11.1-bookworm-slim

WORKDIR /app

# Install deps based on package metadata so code changes don't bust the cache
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy the app code (routes, middleware, UI assets)
COPY . ./
RUN chown -R node:node /app

USER node

EXPOSE 3000

CMD ["node", "app.js"]
