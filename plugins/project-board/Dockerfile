FROM node:22-slim

WORKDIR /app

COPY plugin.json mcp_config.json ./
COPY src ./src
COPY dist ./dist
COPY assets ./assets
COPY skills ./skills

ENV PROJECT_BOARD_APP_HTML=/app/dist/project-board-app.html
ENV PROJECT_BOARD_DATA_DIR=/tmp/project-board-data

CMD ["node", "--no-warnings=ExperimentalWarning", "src/server.mjs"]
