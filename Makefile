COMPOSE_DEV=docker compose -f docker-compose.dev.yml
COMPOSE_PROD=docker compose -f docker-compose.prod.yml
HOST_FRONTEND_PORT ?= 5174
DEV_PROJECT ?= ai-circuit-lab-dev
PROD_PROJECT ?= ai-circuit-lab-prod

.PHONY: up-dev down-dev logs-dev ps-dev build-dev
.PHONY: up-prod down-prod logs-prod ps-prod build-prod

up-dev:
	@if lsof -n -iTCP:$(HOST_FRONTEND_PORT) -sTCP:LISTEN >/dev/null 2>&1; then \
		echo "Port $(HOST_FRONTEND_PORT) is in use. Run: HOST_FRONTEND_PORT=5174 make up-dev"; \
		exit 1; \
	fi
	HOST_FRONTEND_PORT=$(HOST_FRONTEND_PORT) $(COMPOSE_DEV) -p $(DEV_PROJECT) up --build -d

down-dev:
	$(COMPOSE_DEV) -p $(DEV_PROJECT) down

logs-dev:
	$(COMPOSE_DEV) -p $(DEV_PROJECT) logs -f --tail=150

ps-dev:
	$(COMPOSE_DEV) -p $(DEV_PROJECT) ps

build-dev:
	$(COMPOSE_DEV) -p $(DEV_PROJECT) build

up-prod:
	@if lsof -n -iTCP:$(HOST_FRONTEND_PORT) -sTCP:LISTEN >/dev/null 2>&1; then \
		echo "Port $(HOST_FRONTEND_PORT) is in use. Run: HOST_FRONTEND_PORT=5174 make up-prod"; \
		exit 1; \
	fi
	HOST_FRONTEND_PORT=$(HOST_FRONTEND_PORT) $(COMPOSE_PROD) -p $(PROD_PROJECT) up --build -d

down-prod:
	$(COMPOSE_PROD) -p $(PROD_PROJECT) down

logs-prod:
	$(COMPOSE_PROD) -p $(PROD_PROJECT) logs -f --tail=150

ps-prod:
	$(COMPOSE_PROD) -p $(PROD_PROJECT) ps

build-prod:
	$(COMPOSE_PROD) -p $(PROD_PROJECT) build
