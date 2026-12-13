FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM ghcr.io/static-web-server/static-web-server:2
COPY --from=build /app/dist /public
ENV SERVER_ROOT=/public SERVER_PORT=8080 SERVER_HEALTH=true
