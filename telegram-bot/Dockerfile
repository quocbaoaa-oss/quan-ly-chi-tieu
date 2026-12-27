FROM node:22-alpine
WORKDIR /app
COPY package.json bot.js ./
RUN mkdir -p /app/data
ENV DATA_DIR=/app/data
CMD ["node", "bot.js"]
