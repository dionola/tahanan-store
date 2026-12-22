import assert from 'node:assert/strict'
import { test } from 'node:test'

import * as cdk from 'aws-cdk-lib'
import { Match, Template } from 'aws-cdk-lib/assertions'

import { buildApp } from '../bin/app.js'

const app = buildApp(new cdk.App({ context: { budgetEmail: 'ops@example.com' } }))
const template = (name: string) => Template.fromStack(app.node.findChild(`Tahanan-${name}`) as cdk.Stack)

test('a budget with alerts exists before anything else', () => {
  const budget = template('Budget')
  budget.hasResourceProperties('AWS::Budgets::Budget', {
    Budget: { BudgetLimit: { Amount: 10, Unit: 'USD' }, TimeUnit: 'MONTHLY' },
    NotificationsWithSubscribers: Match.arrayWith([
      Match.objectLike({ Subscribers: [{ SubscriptionType: 'EMAIL', Address: 'ops@example.com' }] }),
    ]),
  })
})

test('budget e-mail is required', () => {
  assert.throws(() => buildApp(new cdk.App()), /budgetEmail/)
})

test('Aurora Serverless v2 scales to zero, forces TLS and has no NAT gateway', () => {
  const data = template('Data')
  data.hasResourceProperties('AWS::RDS::DBCluster', {
    Engine: 'aurora-postgresql',
    EngineVersion: Match.stringLikeRegexp('^17\\.'),
    ServerlessV2ScalingConfiguration: { MinCapacity: 0, MaxCapacity: 2, SecondsUntilAutoPause: 300 },
    StorageEncrypted: true,
    DeletionProtection: true,
  })
  data.hasResourceProperties('AWS::RDS::DBClusterParameterGroup', {
    Parameters: Match.objectLike({ 'rds.force_ssl': '1' }),
  })
  // Free Parameter Store instead of a paid secret; the username is fixed for the life of the database.
  data.resourceCountIs('AWS::SecretsManager::Secret', 0)
  data.hasResourceProperties('AWS::RDS::DBCluster', {
    MasterUsername: 'tahanan_admin',
    MasterUserPassword: '{{resolve:ssm-secure:/tahanan/data/db_admin_password:1}}',
  })
  data.resourceCountIs('AWS::EC2::NatGateway', 0)
  data.resourceCountIs('AWS::RDS::DBProxy', 0)
})

test('agent: arm64, streaming URL, no secrets or reserved keys in its environment', () => {
  const agent = template('Agent')
  const functions = agent.findResources('AWS::Lambda::Function', { Properties: { PackageType: 'Image' } })
  const [fn] = Object.values(functions) as Array<{ Properties: Record<string, any> }>
  assert.deepEqual(fn.Properties.Architectures, ['arm64'])
  const env = fn.Properties.Environment.Variables as Record<string, unknown>
  for (const key of ['AWS_REGION', 'DATABASE_URL', 'AGENT_SERVICE_TOKEN', 'CHAT_IDENTITY_SECRET']) {
    assert.equal(key in env, false, `${key} must not be in the Lambda environment`)
  }
  assert.equal(env.SSM_PARAMETER_PREFIX, '/tahanan/agent/')
  assert.equal(env.LLM_MODEL, 'global.anthropic.claude-haiku-5-5')
  agent.hasResourceProperties('AWS::Lambda::Url', { InvokeMode: 'RESPONSE_STREAM' })
  agent.hasResourceProperties('AWS::Logs::LogGroup', { RetentionInDays: 7 })
})

test('agent IAM is limited to one inference profile, its model and one guardrail', () => {
  const agent = template('Agent')
  const policies = agent.findResources('AWS::IAM::Policy')
  const statements = Object.values(policies).flatMap(
    (p: any) => p.Properties.PolicyDocument.Statement as Array<Record<string, any>>,
  )
  const bedrock = statements.filter((s) => [s.Action].flat().some((a: string) => a.startsWith('bedrock:')))
  assert.ok(bedrock.length >= 3)
  for (const statement of bedrock) {
    const resources = JSON.stringify(statement.Resource)
    assert.ok(!resources.includes('"*"'), 'no wildcard resource')
    assert.ok(!resources.includes('foundation-model/*'), 'no all-models wildcard')
  }
  const destination = bedrock.find((s) => s.Sid === 'ProfileDestinationModels')
  assert.ok(destination?.Condition?.StringLike?.['bedrock:InferenceProfileArn'])
  agent.hasResourceProperties('AWS::Bedrock::Guardrail', {
    ContentPolicyConfig: {
      FiltersConfig: Match.arrayWith([{ Type: 'PROMPT_ATTACK', InputStrength: 'HIGH', OutputStrength: 'NONE' }]),
    },
  })
})

test('Meta replies: SQS with DLQ, partial batch failures, daily job in Manila time', () => {
  const agent = template('Agent')
  agent.hasResourceProperties('AWS::SQS::Queue', {
    VisibilityTimeout: 360,
    RedrivePolicy: Match.objectLike({ maxReceiveCount: 5 }),
  })
  agent.hasResourceProperties('AWS::Lambda::EventSourceMapping', {
    FunctionResponseTypes: ['ReportBatchItemFailures'],
    ScalingConfig: { MaximumConcurrency: 2 },
  })
  agent.hasResourceProperties('AWS::Scheduler::Schedule', {
    ScheduleExpression: 'cron(0 3 * * ? *)',
    ScheduleExpressionTimezone: 'Asia/Manila',
  })
  agent.resourceCountIs('AWS::CloudWatch::Alarm', 3)
})

test('web: CloudFront + S3 storefront + CMS container, no secrets in the template', () => {
  const web = template('Web')
  web.resourceCountIs('AWS::CloudFront::Distribution', 1)
  web.hasResourceProperties('AWS::Lambda::Function', { PackageType: 'Image', Architectures: ['arm64'] })
  const text = JSON.stringify(web.toJSON())
  // Secret values come from the deploy shell; with none set the template holds only placeholders.
  for (const secret of ['postgresql://', 'sk_live', 'BEGIN PRIVATE KEY']) {
    assert.ok(!text.includes(secret), `${secret} must not be in the template`)
  }
  web.hasResourceProperties('AWS::SSM::Parameter', { Name: '/tahanan/agent/cms_url' })
  web.hasResourceProperties('AWS::S3Vectors::Index', { Dimension: 1024, DistanceMetric: 'cosine' })
})

const cmsEnv = (demo: boolean) => {
  const demoApp = buildApp(new cdk.App({ context: { budgetEmail: 'ops@example.com', demoMode: String(demo) } }))
  const web = Template.fromStack(demoApp.node.findChild('Tahanan-Web') as cdk.Stack)
  const fn = Object.values(web.findResources('AWS::Lambda::Function', { Properties: { PackageType: 'Image' } }))[0] as {
    Properties: { Environment: { Variables: Record<string, string> } }
  }
  return fn.Properties.Environment.Variables
}

test('demo switches are OFF by default and only ON with -c demoMode=true', () => {
  const off = cmsEnv(false)
  for (const key of ['DEMO_MODE', 'ALLOW_MOCK_AUTH', 'ALLOW_MOCK_PAYMENTS', 'TURNSTILE_DISABLED']) {
    assert.equal(key in off, false, `${key} must not be set by default`)
  }
  assert.equal(off.PAYMENTS_MODE, 'live')
  const on = cmsEnv(true)
  assert.equal(on.DEMO_MODE, 'true')
  assert.equal(on.ALLOW_MOCK_AUTH, 'true')
  assert.equal(on.ALLOW_MOCK_PAYMENTS, 'true')
  assert.equal(on.PAYMENTS_MODE, 'mock')
})

test('agent env values are ones the agent accepts (agent/app/config.py)', async () => {
  const { readFileSync } = await import('node:fs')
  const configPy = readFileSync(new URL('../../../agent/app/config.py', import.meta.url), 'utf8')
  const literal = (match: RegExpMatchArray | null) => [...(match?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1])
  const agent = template('Agent')
  const fn = Object.values(agent.findResources('AWS::Lambda::Function', { Properties: { PackageType: 'Image' } }))[0] as {
    Properties: { Environment: { Variables: Record<string, string> } }
  }
  const env = fn.Properties.Environment.Variables
  const safety = literal(configPy.match(/safety_provider: Literal\[([^\]]+)\]/))
  assert.ok(safety.includes(env.SAFETY_PROVIDER), `SAFETY_PROVIDER=${env.SAFETY_PROVIDER}`)
  const providers = literal(configPy.match(/ProviderName = Literal\[([^\]]+)\]/))
  assert.ok(providers.includes(env.LLM_PROVIDER), `LLM_PROVIDER=${env.LLM_PROVIDER}`)
})

test('spend guard attaches a Bedrock/Transcribe deny to the named roles only', () => {
  const guarded = buildApp(
    new cdk.App({ context: { budgetEmail: 'ops@example.com', guardedRoles: 'RoleA,RoleB' } }),
  )
  const t = Template.fromStack(guarded.node.findChild('Tahanan-Budget') as cdk.Stack)
  t.hasResourceProperties('AWS::Budgets::BudgetsAction', {
    ActionType: 'APPLY_IAM_POLICY',
    ApprovalModel: 'AUTOMATIC',
    NotificationType: 'ACTUAL',
    ActionThreshold: { Type: 'PERCENTAGE', Value: 90 },
    Definition: { IamActionDefinition: Match.objectLike({ Roles: ['RoleA', 'RoleB'] }) },
  })
  t.hasResourceProperties('AWS::IAM::ManagedPolicy', {
    PolicyDocument: Match.objectLike({
      Statement: [Match.objectLike({ Effect: 'Deny', Action: Match.arrayWith(['bedrock:InvokeModel*']) })],
    }),
  })
})

test('no spend guard resources without guardedRoles', () => {
  template('Budget').resourceCountIs('AWS::Budgets::BudgetsAction', 0)
})

test('the CMS reads Stripe keys from SSM at runtime and can read only those parameters', () => {
  const web = template('Web')
  web.hasResourceProperties('AWS::Lambda::Function', {
    Environment: { Variables: Match.objectLike({ STRIPE_SSM_PREFIX: '/tahanan/cms' }) },
  })
  web.hasResourceProperties('AWS::IAM::Policy', {
    PolicyDocument: {
      Statement: Match.arrayWith([
        Match.objectLike({
          Action: 'ssm:GetParameter',
          Resource: Match.arrayWith([Match.objectLike({ 'Fn::Join': Match.anyValue() })]),
        }),
      ]),
    },
  })
  assert.doesNotMatch(JSON.stringify(web.toJSON()), /sk_(test|live)_/)
})

test('search and the assistant get the same monthly AI budget and model prices', () => {
  const custom = buildApp(new cdk.App({ context: { budgetEmail: 'ops@example.com', aiMonthlyBudgetUsd: '7' } }))
  for (const stack of ['Agent', 'Web']) {
    const t = Template.fromStack(custom.node.findChild(`Tahanan-${stack}`) as cdk.Stack)
    t.hasResourceProperties('AWS::Lambda::Function', {
      Environment: {
        Variables: Match.objectLike({
          AI_MONTHLY_BUDGET_USD: '7',
          LLM_PRICE_INPUT_PER_MTOK: '0.10',
          LLM_PRICE_OUTPUT_PER_MTOK: '0.50',
        }),
      },
    })
  }
})
