# Refresh this digest with `docker buildx imagetools inspect node:26-alpine`.
# Refresh CHROMIUM_VERSION with `docker run --rm node:26-alpine sh -c 'apk update && apk policy chromium'`.
FROM node:26-alpine@sha256:5f34ae846dc28d3666d2929d94301a3cf79ca946c36f467525ee869dfb171e33

ARG CHROMIUM_VERSION=159.0.8154.58-r0

RUN apk add --no-cache chromium=${CHROMIUM_VERSION} chromium-swiftshader font-noto-emoji font-wqy-zenhei tini ttf-freefont \
    && npm install --global yarn@1.22.22 \
    && npm cache clean --force \
    && mkdir -p /usr/src/app \
    && chown node:node /usr/src/app

ENV CHROME_PATH=/usr/bin/chromium
ENV NODE_ENV=production
WORKDIR /usr/src/app
USER node

# Install app dependencies
COPY package.json yarn.lock ./
RUN yarn install --production=true --frozen-lockfile && yarn cache clean

# Bundle app source
COPY index.js ./
COPY lib ./lib

ENTRYPOINT ["tini", "--"]
CMD ["node", "index.js"]
