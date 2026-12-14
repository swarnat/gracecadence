.PHONY: start

start:
	@test -r .env || { echo 'Lege zuerst eine .env aus .env.example an und passe sie an (siehe README.md).' >&2; exit 1; }
	pnpm install --frozen-lockfile
	docker compose up -d --wait
	pnpm db:migrate
	pnpm db:seed
	pnpm dev
