import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

import * as cdk from 'aws-cdk-lib'
import * as acm from 'aws-cdk-lib/aws-certificatemanager'
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront'
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins'
import * as ecrAssets from 'aws-cdk-lib/aws-ecr-assets'
import * as iam from 'aws-cdk-lib/aws-iam'
import * as lambda from 'aws-cdk-lib/aws-lambda'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as route53 from 'aws-cdk-lib/aws-route53'
import * as targets from 'aws-cdk-lib/aws-route53-targets'
import * as s3 from 'aws-cdk-lib/aws-s3'
import * as s3vectors from 'aws-cdk-lib/aws-s3vectors'
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment'
import type * as sqs from 'aws-cdk-lib/aws-sqs'
import * as ssm from 'aws-cdk-lib/aws-ssm'
import type { Construct } from 'constructs'

import { type DeployConfig, ssmPath } from './config.js'

const here = path.dirname(fileURLToPath(import.meta.url))
type WebProps = cdk.StackProps & { agentUrl: string; webhookQueue: sqs.IQueue }

/** Names of the environment variables the CMS needs; values come from the deploy shell (see runbook). */
const CMS_ENV = [
  'DATABASE_URL',
  'PAYLOAD_SECRET',
  'CUSTOMER_SESSION_SECRET',
  'CHAT_IDENTITY_SECRET',
  'AGENT_SERVICE_TOKEN',
  'JOBS_SECRET',
]

const SPA_REWRITE = `function handler(event) {
  var r = event.request;
  if (r.uri.indexOf('.') === -1) r.uri = '/index.html';
  return r;
}`

/**
 * Cheapest hosting, no GitHub needed: the storefront is static files on S3, Payload CMS is a
 * container on Lambda behind a function URL, and one CloudFront distribution serves both on one
 * origin (storefront at /, CMS at /api, /admin and its assets).
 */
export class WebStack extends cdk.Stack {
  constructor(scope: Construct, id: string, config: DeployConfig, props: WebProps) {
    super(scope, id, props)
    const publicUrl = this.node.tryGetContext('publicUrl') as string | undefined
    const media = new s3.Bucket(this, 'Media', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })
    const site = new s3.Bucket(this, 'Storefront', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    })

    // Semantic search: vectors live in S3 Vectors (pay per use, nothing idle); Cohere multilingual
    // embeds English, Tagalog and Taglish into the same space.
    const vectorBucket = new s3vectors.CfnVectorBucket(this, 'VectorBucket', { vectorBucketName: `tahanan-search-${this.account}` })
    const vectorIndex = new s3vectors.CfnIndex(this, 'VectorIndex', {
      vectorBucketName: vectorBucket.vectorBucketName,
      indexName: 'chunks',
      dataType: 'float32',
      dimension: 1024,
      distanceMetric: 'cosine',
    })

    vectorIndex.addDependency(vectorBucket)

    const env: Record<string, string> = {
      NODE_ENV: 'production',
      NEXT_PUBLIC_SERVER_URL: publicUrl ?? 'https://placeholder.invalid',
      CLIENT_URL: publicUrl ?? 'https://placeholder.invalid',
      AGENT_URL: props.agentUrl,
      MEDIA_STORAGE: 's3',
      S3_BUCKET: media.bucketName,
      CHANNEL_QUEUE: 'sqs',
      WEBHOOK_QUEUE_URL: props.webhookQueue.queueUrl,
      DB_POOL_MAX: '3',
      // The image trusts only the RDS CA. Any other Postgres (the demo runs on Neon) needs that switched off, so the
      // public CAs apply; its DATABASE_URL carries sslmode=verify-full.
      ...(process.env.DATABASE_URL && !process.env.DATABASE_URL.includes('.rds.amazonaws.com')
        ? { DATABASE_SSL_CA_FILE: '' }
        : {}),
      // Demo switches are opt-in per deploy (`-c demoMode=true`); the default is production-safe.
      PAYMENTS_MODE: config.demoMode ? 'mock' : 'live',
      ...(config.demoMode
        ? { ALLOW_MOCK_PAYMENTS: 'true', ALLOW_MOCK_AUTH: 'true', DEMO_MODE: 'true', TURNSTILE_DISABLED: 'true' }
        : {}),
      // Payment keys are read from SSM SecureStrings at runtime (<prefix>/{stripe,paymongo}_{secret_key,webhook_secret}, payments_provider).
      STRIPE_SSM_PREFIX: `/${config.prefix}/cms`,
      // Query expansion for natural-language searches (cms/src/search/rewrite.ts); same small model as the agent.
      QUERY_REWRITE_MODEL: config.llmModel,
      AI_MONTHLY_BUDGET_USD: String(config.aiMonthlyBudgetUsd),
      LLM_PRICE_INPUT_PER_MTOK: config.llmPriceInputPerMtok,
      LLM_PRICE_OUTPUT_PER_MTOK: config.llmPriceOutputPerMtok,
      EMBEDDING_PROVIDER: 'bedrock-cohere',
      EMBEDDING_MODEL: 'cohere.embed-multilingual-v3',
      EMBEDDING_STRONG_SIMILARITY: '0.55',
      VECTOR_STORE: 's3vectors',
      S3_VECTORS_INDEX: 'chunks',
      S3_VECTORS_BUCKET: `tahanan-search-${this.account}`,
    }
    for (const name of CMS_ENV) env[name] = process.env[name] ?? 'set-at-deploy'

    const cms = new lambda.DockerImageFunction(this, 'Cms', {
      code: lambda.DockerImageCode.fromImageAsset(path.join(here, '../../..'), {
        file: 'deploy/aws/cms-lambda.Dockerfile',
        platform: ecrAssets.Platform.LINUX_ARM64,
        buildArgs: { NEXT_PUBLIC_SERVER_URL: env.NEXT_PUBLIC_SERVER_URL, CLIENT_URL: env.CLIENT_URL },
      }),
      architecture: lambda.Architecture.ARM_64,
      memorySize: 1536,
      timeout: cdk.Duration.seconds(60),
      logGroup: new logs.LogGroup(this, 'CmsLogs', { retention: logs.RetentionDays.ONE_WEEK }),
      environment: env,
    })
    media.grantReadWrite(cms)
    props.webhookQueue.grantSendMessages(cms)
    cms.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel', 'bedrock:Rerank'],
        resources: [`arn:aws:bedrock:${this.region}::foundation-model/cohere.embed-multilingual-v3`],
      }),
    )
    const rewriteProfile = `arn:aws:bedrock:${this.region}:${this.account}:inference-profile/${config.llmModel}`
    cms.addToRolePolicy(
      new iam.PolicyStatement({ actions: ['bedrock:InvokeModel'], resources: [rewriteProfile] }),
    )
    cms.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          `arn:aws:bedrock:*::foundation-model/${config.foundationModel}*`,
          `arn:aws:bedrock:::foundation-model/${config.foundationModel}*`,
        ],
        conditions: { StringLike: { 'bedrock:InferenceProfileArn': rewriteProfile } },
      }),
    )
    cms.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['ssm:GetParameter'],
        resources: ['stripe_*', 'paymongo_*', 'payments_provider'].map(
          (name) => `arn:aws:ssm:${this.region}:${this.account}:parameter/${config.prefix}/cms/${name}`,
        ),
      }),
    )
    cms.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['s3vectors:PutVectors', 's3vectors:DeleteVectors', 's3vectors:QueryVectors', 's3vectors:GetVectors'],
        resources: [vectorIndex.attrIndexArn],
      }),
    )
    const cmsUrl = cms.addFunctionUrl({ authType: lambda.FunctionUrlAuthType.NONE })
    const cmsOrigin = new origins.FunctionUrlOrigin(cmsUrl)
    const cmsBehavior = {
      origin: cmsOrigin,
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
      cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
      originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    }
    const spa = new cloudfront.Function(this, 'SpaRewrite', {
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(SPA_REWRITE),
    })
    const imageCache = new cloudfront.CachePolicy(this, 'ImageCache', {
      queryStringBehavior: cloudfront.CacheQueryStringBehavior.all(),
      defaultTtl: cdk.Duration.days(7),
      minTtl: cdk.Duration.hours(1),
      maxTtl: cdk.Duration.days(30),
      enableAcceptEncodingGzip: true,
    })
    // Optional custom domain, off by default (the repo stays generic): -c domain=shop.example.com
    // -c certificateArn=<us-east-1 ACM cert> -c hostedZoneId=Z... -c hostedZoneName=example.com
    // Pair it with -c publicUrl=https://shop.example.com so the CMS, CORS and the agent use that origin.
    const domain = this.node.tryGetContext('domain') as string | undefined
    const certificateArn = this.node.tryGetContext('certificateArn') as string | undefined
    const hostedZoneId = this.node.tryGetContext('hostedZoneId') as string | undefined
    const hostedZoneName = this.node.tryGetContext('hostedZoneName') as string | undefined
    const customDomain = domain && certificateArn
    const cdn = new cloudfront.Distribution(this, 'Cdn', {
      ...(customDomain
        ? { domainNames: [domain], certificate: acm.Certificate.fromCertificateArn(this, 'DomainCert', certificateArn) }
        : {}),
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
      defaultRootObject: 'index.html',
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(site),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        compress: true,
        functionAssociations: [{ function: spa, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }],
      },
      additionalBehaviors: {
        // H&M rate-limits repeat fetches from AWS addresses, so cache proxied images at the edge.
        '/api/store/image*': { ...cmsBehavior, cachePolicy: imageCache },
        // Catalog photos copied into the media bucket under mirror/ (the source blocks AWS addresses).
        '/mirror/*': {
          origin: origins.S3BucketOrigin.withOriginAccessControl(media),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          compress: false,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        '/api/*': cmsBehavior,
        '/admin*': cmsBehavior,
        '/_next/*': { ...cmsBehavior, cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED },
        '/media/*': cmsBehavior,
      },
    })
    if (customDomain && hostedZoneId && hostedZoneName) {
      const zone = route53.HostedZone.fromHostedZoneAttributes(this, 'Zone', { hostedZoneId, zoneName: hostedZoneName })
      const target = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(cdn))
      new route53.ARecord(this, 'AliasA', { zone, recordName: domain, target })
      new route53.AaaaRecord(this, 'AliasAaaa', { zone, recordName: domain, target })
    }
    const clientDist = path.join(here, '../../../client/dist')
    new s3deploy.BucketDeployment(this, 'StorefrontFiles', {
      sources: [s3deploy.Source.asset(clientDist)],
      destinationBucket: site,
      distribution: cdn,
      distributionPaths: ['/*'],
    })

    const url = publicUrl ?? `https://${cdn.distributionDomainName}`
    new ssm.StringParameter(this, 'CmsUrlParam', { parameterName: ssmPath(config, 'agent', 'cms_url'), stringValue: url })
    new ssm.StringParameter(this, 'ClientUrlParam', { parameterName: ssmPath(config, 'agent', 'client_url'), stringValue: url })
    new cdk.CfnOutput(this, 'SiteUrl', { value: url })
    new cdk.CfnOutput(this, 'CmsFunction', { value: cms.functionName })
    new cdk.CfnOutput(this, 'VectorBucketName', { value: `tahanan-search-${this.account}` })
    new cdk.CfnOutput(this, 'MediaBucket', { value: media.bucketName })
  }
}
