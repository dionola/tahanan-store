# AWS serverless with CDK: S3 + CloudFront, Lambda, Aurora Serverless v2

## What it is
- **CDK** is infrastructure as TypeScript that compiles to CloudFormation.
- **S3 + CloudFront** serve the static storefront; a **Lambda container** runs Next.js/Payload.
- **Lambda** runs code on demand. The **Lambda Web Adapter** lets a normal web server
  (uvicorn) run inside it, and a **Function URL** gives it HTTPS, including streaming responses.
- **Aurora Serverless v2** is Postgres that scales in ACUs and can pause at 0 when nobody is
  connected.

## Why it's used here
A small shop has long idle periods. Everything here costs (almost) nothing when idle, and
CDK keeps it reproducible and testable in CI.

## Gotchas learned
- **Lambdas outside a VPC have no fixed egress IPs,** so the database must be publicly
  reachable (with TLS), or you pay for a NAT/proxy.
- **Aurora won't pause while any connection is open:** keep pools tiny, close idle sessions,
  and avoid polling and DB health checks.
- **The Lambda Python base image runs handlers, not web servers;** use a plain image + Web
  Adapter.
- **Some models exist in a region only through cross-region or global inference profiles,**
  and IAM must allow both the profile and the underlying model.
- **CloudFormation can't create SSM SecureStrings,** so create them with a script.
- **RDS certificates aren't in Node's default trust store;** supply the CA bundle.

## Alternatives
- Hosting: ECS Fargate or App Runner (always on), Amplify Hosting, Vercel or Cloudflare.
- Database: RDS (always on), Neon (scale to zero, pooled).
- IaC: Terraform, Pulumi, SST.

## Cloud equivalents
| | AWS | Azure | GCP |
|---|---|---|---|
| Static/SSR hosting | S3 + CloudFront + Lambda | Static Web Apps | Firebase Hosting |
| Container functions | Lambda + Web Adapter | Container Apps (scale to 0) | Cloud Run |
| Scale-to-zero Postgres | Aurora Serverless v2 (0 ACU) | (Flexible Server can be stopped manually) | (Cloud SQL can be stopped manually) |
| Secrets | SSM Parameter Store / Secrets Manager | Key Vault | Secret Manager |
| Budget alerts | AWS Budgets | Cost Management budgets | Cloud Billing budgets |
| IaC | CDK / CloudFormation | Bicep / Terraform | Terraform / Deployment Manager |

## AIP-C01 domain
- **Implementation and integration:** deploying GenAI apps with serverless compute, IAM for
  Bedrock, guardrails.
- **Cost optimization:** scale to zero, budgets, small models.

## Interview questions
1. **How does your CMS reach a database when the host has no VPC?**
   - A public Aurora endpoint with TLS forced, CA verification, random passwords and
     least-privilege roles.
   - It's a conscious trade-off against NAT and RDS Proxy costs, written down in an ADR.
2. **Why might a scale-to-zero database never scale to zero?**
   - Idle pooled connections, frequent health checks or jobs, an RDS Proxy, or replication.
   - Fix: small pools, idle timeouts, shallow health checks, queues instead of polling.
3. **How do you give a Lambda least-privilege Bedrock access through an inference profile?**
   - Allow invoke on the profile ARN, plus the foundation model with a
     `bedrock:InferenceProfileArn` condition.
4. **Why keep secrets out of Lambda environment variables?**
   - Anyone who can read the function configuration sees them.
   - Load from SSM SecureString at cold start with a scoped `GetParametersByPath`.
5. **How do you test infrastructure code without deploying?**
   - Synthesize, then assert on the CloudFormation template: resource properties, IAM scope,
     and absence of NAT or secrets.
