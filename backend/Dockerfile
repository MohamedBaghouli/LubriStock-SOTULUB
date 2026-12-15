FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate
ENV NODE_ENV=production
USER node
EXPOSE 4000
CMD ["sh", "-c", "npx prisma migrate deploy && npm start"]
