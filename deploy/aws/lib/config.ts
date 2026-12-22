import type { App } from 'aws-cdk-lib'

/** Everything a deploy can vary, read from CDK context (`-c key=value`) with lean defaults. */
export type DeployConfig = {
  prefix: string // resource and SSM path prefix
  region: string
  account?: string
  budgetEmail: string
  monthlyBudgetUsd: number
  repository: string
  branch: string
  llmModel: string // Bedrock model or inference-profile id
  foundationModel: string // the model behind the profile, for IAM
  llmPriceInputPerMtok: string
  llmPriceOutputPerMtok: string
  agentReservedConcurrency?: number
  /** Hard daily model spend for the whole shop agent (it refuses chats past this). */
  agentDailyBudgetUsd: number
  /** Monthly AI budget for the whole store until the owner saves another one in the admin. */
  aiMonthlyBudgetUsd: number
  auroraMaxAcu: number
  /** Public-demo switches (mock payments, demo sign-in, no Turnstile). OFF unless `-c demoMode=true`. */
  demoMode: boolean
  /** Existing Lambda role names the spend guard may cut off from Bedrock/Transcribe (`-c guardedRoles=a,b`). */
  guardedRoles: string[]
  /** Percent of the monthly budget (ACTUAL spend) at which the guard fires. */
  guardPercent: number
}

export function readConfig(app: App): DeployConfig {
  const ctx = (key: string) => app.node.tryGetContext(key) as string | undefined
  const budgetEmail = ctx('budgetEmail')
  if (!budgetEmail) throw new Error('Pass -c budgetEmail=you@example.com (budget alerts go there)')
  const reserved = ctx('agentReservedConcurrency')
  return {
    prefix: ctx('prefix') ?? 'tahanan',
    region: ctx('region') ?? process.env.CDK_DEFAULT_REGION ?? 'ap-southeast-1',
    account: process.env.CDK_DEFAULT_ACCOUNT,
    budgetEmail,
    monthlyBudgetUsd: Number(ctx('monthlyBudgetUsd') ?? 10),
    repository: ctx('repository') ?? 'https://github.com/tahanan/ecommerce',
    branch: ctx('branch') ?? 'v2',
    // Haiku 5.5 is served in Singapore only through the global profile (ADR 0014).
    llmModel: ctx('llmModel') ?? 'global.anthropic.claude-haiku-5-5',
    foundationModel: ctx('foundationModel') ?? 'anthropic.claude-haiku-5-5',
    llmPriceInputPerMtok: ctx('llmPriceInputPerMtok') ?? '0.10',
    llmPriceOutputPerMtok: ctx('llmPriceOutputPerMtok') ?? '0.50',
    agentDailyBudgetUsd: Number(ctx('agentDailyBudgetUsd') ?? 0.25),
    aiMonthlyBudgetUsd: Number(ctx('aiMonthlyBudgetUsd') ?? 3),
    agentReservedConcurrency: reserved ? Number(reserved) : undefined,
    auroraMaxAcu: Number(ctx('auroraMaxAcu') ?? 2),
    demoMode: String(ctx('demoMode') ?? 'false') === 'true',
    guardedRoles: (ctx('guardedRoles') ?? '').split(',').map((r) => r.trim()).filter(Boolean),
    guardPercent: Number(ctx('guardPercent') ?? 90),
  }
}

export const ssmPath = (config: DeployConfig, scope: 'agent' | 'jobs', name = '') =>
  `/${config.prefix}/${scope}/${name}`

/** SecureString holding the Aurora admin password. */
export const dbAdminPasswordParameter = (config: DeployConfig) => `/${config.prefix}/data/db_admin_password`
