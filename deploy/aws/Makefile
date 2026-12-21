# AWS deploy runbook (README.md). Every target that creates, changes or deletes cloud
# resources needs the owner's explicit approval first.
CDK = pnpm exec cdk
CTX = -c budgetEmail=$(BUDGET_EMAIL)
# Public demo only: DEMO=true turns on mock payments and demo sign-in (default off, see README).
ifeq ($(DEMO),true)
CTX += -c demoMode=true
endif
ifneq ($(PUBLIC_URL),)
CTX += -c publicUrl=$(PUBLIC_URL)
endif

check-email:
	@test -n "$(BUDGET_EMAIL)" || (echo "set BUDGET_EMAIL=you@example.com" && exit 1)

synth: check-email
	$(CDK) synth $(CTX) -q

diff: check-email
	$(CDK) diff $(CTX)

deploy-budget: check-email   ## 1. before anything billable
	$(CDK) deploy Tahanan-Budget $(CTX)

deploy-data: check-email     ## 2. Aurora (then run sql/roles.sql and scripts/secrets.sh)
	$(CDK) deploy Tahanan-Data $(CTX)

deploy-agent: check-email    ## 3. agent Lambda, guardrail, SQS, job Lambdas (Docker needed)
	$(CDK) deploy Tahanan-Agent $(CTX)

deploy-web: check-email      ## 4. CloudFront, storefront bucket, CMS Lambda (build client first; needs CMS env vars)
	$(CDK) deploy Tahanan-Web $(CTX)

smoke:                       ## 5. timings for docs/deploy/results
	../common/smoke.sh

destroy: check-email         ## Web + Agent only; the database is kept (deletion protection)
	$(CDK) destroy Tahanan-Web Tahanan-Agent $(CTX)

.PHONY: check-email synth diff deploy-budget deploy-data deploy-agent deploy-web smoke destroy
