FROM node:20-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY backend ./backend
COPY public ./public
RUN mkdir -p uploads/images uploads/audio
EXPOSE 3000
CMD ["npm", "start"]
