FROM node:22-slim

WORKDIR /app

COPY plugin.json mcp_config.json ./
COPY src ./src
COPY assets ./assets
COPY skills ./skills

ENV ISDOU_ASSET_LIBRARY_DATA_DIR=/tmp/asset-library-data

CMD ["node", "src/server.mjs"]
