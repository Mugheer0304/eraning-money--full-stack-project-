.PHONY: help setup infra dev migrate up down logs psql typecheck test build smoke clean

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

setup: ## Install all dependencies (server + client)
	npm run setup

infra: ## Start dev infrastructure (Postgres + Redis in Docker)
	docker compose -f docker-compose.dev.yml up -d

dev: infra ## Run dev servers (API :8080, client :5173)
	@echo "Starting dev servers…  client http://localhost:5173  api http://localhost:8080"
	@trap 'kill 0' INT TERM; \
	(npm --prefix server run dev) & \
	(npm --prefix client run dev) & \
	wait

migrate: ## Create/apply dev database migrations
	npm --prefix server run prisma:migrate

up: ## Build & start the production stack
	docker compose up -d --build

down: ## Stop the production stack
	docker compose down

logs: ## Tail production logs
	docker compose logs -f --tail=100

psql: ## Open a psql shell against the production database
	docker compose exec db psql -U creator -d creator_dash

typecheck: ## Typecheck server + client
	npm run typecheck

test: ## Run all unit tests
	npm run test

build: ## Build server + client locally
	npm run build

smoke: ## Run the end-to-end API smoke test (requires infra + migrated DB + built server)
	bash scripts/smoke-test.sh

clean: ## Remove node_modules and build artifacts
	rm -rf server/node_modules client/node_modules server/dist client/dist
