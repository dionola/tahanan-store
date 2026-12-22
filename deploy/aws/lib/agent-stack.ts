import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

import * as cdk from 'aws-cdk-lib'
import * as bedrock from 'aws-cdk-lib/aws-bedrock'
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch'
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as scheduler from 'aws-cdk-lib/aws-scheduler'
import * as targets from 'aws-cdk-lib/aws-scheduler-targets'
import * as sqs from 'aws-cdk-lib/aws-sqs'
import type { Construct } from 'constructs'

import { type DeployConfig, ssmPath } from './config.js'

const here = path.dirname(fileURLToPath(import.meta.url))

// Same text the agent's local guard uses (agent/app/safety/__init__.py), so shoppers see one message.
export const BLOCKED_MESSAGE =
  "Sorry, I can't help with that. I can help you find products, check orders or answer shop questions."

/** Agent Lambda (streaming Function URL), Bedrock guardrail, Meta reply queue and job Lambdas. */
export class AgentStack extends cdk.Stack {
  readonly agentUrl: string
  readonly webhookQueue: sqs.Queue

  constructor(scope: Construct, id: string, config: DeployConfig, props?: cdk.StackProps) {
    super(scope, id, props)
    const guardrail = this.guardrail(config)
    const agent = this.agentFunction(config, guardrail)
    const url = agent.addFunctionUrl({
      // Browsers call it directly, so IAM auth isn't possible. Every chat needs a signed CMS
      // identity, and rate limits, the daily budget and the kill switch apply (ADR 0014).
      authType: lambda.FunctionUrlAuthType.NONE,
      invokeMode: lambda.InvokeMode.RESPONSE_STREAM,
    })
    this.agentUrl = url.url

    const deadLetter = new sqs.Queue(this, 'WebhookDlq', {
      retentionPeriod: cdk.Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    })
    this.webhookQueue = new sqs.Queue(this, 'WebhookQueue', {
      visibilityTimeout: cdk.Duration.seconds(360), // 6 × the consumer timeout (AWS guidance)
      deadLetterQueue: { queue: deadLetter, maxReceiveCount: 5 },
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      enforceSSL: true,
    })
    this.jobFunctions(config)
    this.alarms(agent, deadLetter)
    new cdk.CfnOutput(this, 'AgentUrl', { value: url.url })
    new cdk.CfnOutput(this, 'WebhookQueueUrl', { value: this.webhookQueue.queueUrl })
    new cdk.CfnOutput(this, 'GuardrailId', { value: guardrail.attrGuardrailId })
  }

  private guardrail(config: DeployConfig): bedrock.CfnGuardrail {
    const filter = (type: string, input = 'MEDIUM', output = 'MEDIUM') => ({ type, inputStrength: input, outputStrength: output })
    return new bedrock.CfnGuardrail(this, 'Guardrail', {
      name: `${config.prefix}-shop-assistant`,
      blockedInputMessaging: BLOCKED_MESSAGE,
      blockedOutputsMessaging: BLOCKED_MESSAGE,
      contentPolicyConfig: {
        filtersConfig: [
          filter('HATE'),
          filter('INSULTS'),
          filter('SEXUAL'),
          filter('VIOLENCE'),
          filter('MISCONDUCT'),
          filter('PROMPT_ATTACK', 'HIGH', 'NONE'),
        ],
      },
      sensitiveInformationPolicyConfig: {
        piiEntitiesConfig: [{ type: 'CREDIT_DEBIT_CARD_NUMBER', action: 'BLOCK' }],
      },
    })
  }

  private agentFunction(config: DeployConfig, guardrail: bedrock.CfnGuardrail): lambda.DockerImageFunction {
    const guardrailVersion = new bedrock.CfnGuardrailVersion(this, 'GuardrailV1', {
      guardrailIdentifier: guardrail.attrGuardrailId,
      description: 'deployed with the stack',
    })
    const agent = new lambda.DockerImageFunction(this, 'Agent', {
      code: lambda.DockerImageCode.fromImageAsset(path.join(here, '../../../agent'), {
        platform: ecrAssets.Platform.LINUX_ARM64,
      }),
      architecture: lambda.Architecture.ARM_64,
      memorySize: 1024,
      timeout: cdk.Duration.seconds(120),
      reservedConcurrentExecutions: config.agentReservedConcurrency,
      logGroup: new logs.LogGroup(this, 'AgentLogs', { retention: logs.RetentionDays.ONE_WEEK }),
      // No secrets and no reserved keys (AWS_REGION is set by Lambda). Secrets, CMS_URL and
      // CLIENT_URL come from SSM under SSM_PARAMETER_PREFIX at cold start.
      environment: {
        SSM_PARAMETER_PREFIX: ssmPath(config, 'agent'),
        APP_ENVIRONMENT: 'production',
        LLM_PROVIDER: 'bedrock',
        LLM_MODEL: config.llmModel,
        LLM_PRICE_INPUT_PER_MTOK: config.llmPriceInputPerMtok,
        LLM_PRICE_OUTPUT_PER_MTOK: config.llmPriceOutputPerMtok,
        // The guardrail runs inside the Converse call (BEDROCK_GUARDRAIL_*), not as a separate check.
        SAFETY_PROVIDER: 'none',
        BEDROCK_GUARDRAIL_ID: guardrail.attrGuardrailId,
        BEDROCK_GUARDRAIL_VERSION: guardrailVersion.attrVersion,
        TRUSTED_PROXY_HOPS: '1',
        // Abuse caps (agent/app/config.py). The daily budget is the wallet cap for the whole shop agent.
        DAILY_BUDGET_USD: String(config.agentDailyBudgetUsd),
        AI_MONTHLY_BUDGET_USD: String(config.aiMonthlyBudgetUsd),
        // $0.15 content filters + $0.10 card-number check per 1,000 text units (Singapore, December 2026).
        GUARDRAIL_PRICE_PER_UNIT: '0.00025',
        RATE_LIMIT_IP_PER_MINUTE: '10',
        DB_POOL_MAX: '2',
      },
    })
    this.grantBedrock(agent, config, guardrail)
    this.grantParameters(agent, ssmPath(config, 'agent'))
    return agent
  }

  /** Least privilege: one inference profile, its model in any destination Region, one guardrail. */
  private grantBedrock(fn: lambda.IFunction, config: DeployConfig, guardrail: bedrock.CfnGuardrail): void {
    const profileArn = `arn:aws:bedrock:${this.region}:${this.account}:inference-profile/${config.llmModel}`
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'InvokeViaProfile',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [profileArn],
      }),
    )
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        sid: 'ProfileDestinationModels',
        actions: ['bedrock:InvokeModel', 'bedrock:InvokeModelWithResponseStream'],
        resources: [
          `arn:aws:bedrock:*::foundation-model/${config.foundationModel}*`,
          `arn:aws:bedrock:::foundation-model/${config.foundationModel}*`,
        ],
        conditions: { StringLike: { 'bedrock:InferenceProfileArn': profileArn } },
      }),
    )
    fn.addToRolePolicy(
      new iam.PolicyStatement({ sid: 'Guardrail', actions: ['bedrock:ApplyGuardrail'], resources: [guardrail.attrGuardrailArn] }),
    )
  }

  private grantParameters(fn: lambda.IFunction, prefix: string): void {
    const base = `arn:aws:ssm:${this.region}:${this.account}:parameter${prefix.replace(/\/$/, '')}`
    fn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParametersByPath', 'ssm:GetParameter'],
        resources: [base, `${base}/*`],
      }),
    )
  }

  /** SQS consumer for Meta replies + a daily job; both call CMS job endpoints (ADR 0014). */
  private jobFunctions(config: DeployConfig): void {
    const common = {
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      code: lambda.Code.fromAsset(path.join(here, '../lambda')),
      memorySize: 256,
      environment: {
        CMS_URL_PARAM: ssmPath(config, 'agent', 'cms_url'),
        JOBS_SECRET_PARAM: ssmPath(config, 'jobs', 'jobs_secret'),
      },
    }
    const consumer = new lambda.Function(this, 'ChannelConsumer', {
      ...common,
      handler: 'jobs.channelHandler',
      timeout: cdk.Duration.seconds(60),
      logGroup: new logs.LogGroup(this, 'ConsumerLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    })
    consumer.addEventSource(
      new SqsEventSource(this.webhookQueue, { batchSize: 5, reportBatchItemFailures: true, maxConcurrency: 2 }),
    )
    const daily = new lambda.Function(this, 'DailyJobs', {
      ...common,
      handler: 'jobs.dailyHandler',
      timeout: cdk.Duration.seconds(300),
      logGroup: new logs.LogGroup(this, 'DailyLogs', { retention: logs.RetentionDays.ONE_WEEK }),
    })
    for (const fn of [consumer, daily]) {
      this.grantParameters(fn, ssmPath(config, 'agent'))
      this.grantParameters(fn, ssmPath(config, 'jobs'))
    }
    // Once a day, so Aurora isn't woken more than needed (design: no frequent DB jobs).
    new scheduler.Schedule(this, 'DailySchedule', {
      schedule: scheduler.ScheduleExpression.cron({ hour: '3', minute: '0', timeZone: cdk.TimeZone.ASIA_MANILA }),
      target: new targets.LambdaInvoke(daily, {}),
    })
  }

  private alarms(agent: lambda.Function, deadLetter: sqs.Queue): void {
    const period = cdk.Duration.minutes(5)
    new cloudwatch.Alarm(this, 'AgentErrors', {
      metric: agent.metricErrors({ period }),
      threshold: 5,
      evaluationPeriods: 2,
      alarmDescription: 'Agent Lambda errors',
    })
    new cloudwatch.Alarm(this, 'AgentThrottles', {
      metric: agent.metricThrottles({ period }),
      threshold: 5,
      evaluationPeriods: 2,
      alarmDescription: 'Agent Lambda throttles',
    })
    new cloudwatch.Alarm(this, 'DlqDepth', {
      metric: deadLetter.metricApproximateNumberOfMessagesVisible(),
      threshold: 1,
      evaluationPeriods: 1,
      alarmDescription: 'A Meta reply failed 5 times and is in the DLQ',
    })
  }
}
