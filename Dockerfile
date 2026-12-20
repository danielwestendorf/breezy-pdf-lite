FROM node:26-alpine

RUN apk add --no-cache chromium chromium-swiftshader font-noto-emoji font-wqy-zenhei tini ttf-freefont \
    && npm install --global yarn@1.22.22 \
    && npm cache clean --force \
    && mkdir -p /usr/src/app \
    && chown node:node /usr/src/app

ENV CHROME_PATH=/usr/bin/chromium-browser
ENV NODE_ENV=production
WORKDIR /usr/src/app
USER node

# Install app dependencies
COPY package.json yarn.lock ./
RUN yarn install --production=true --frozen-lockfile && yarn cache clean

# Bundle app source
COPY index.js ./
COPY lib ./lib

ENTRYPOINT ["tini", "--", "docker-entrypoint.sh"]
CMD [ "node", "index.js" ]
