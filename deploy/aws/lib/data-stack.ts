import * as cdk from 'aws-cdk-lib'
import * as ec2 from 'aws-cdk-lib/aws-ec2'
import * as logs from 'aws-cdk-lib/aws-logs'
import * as rds from 'aws-cdk-lib/aws-rds'
import type { Construct } from 'constructs'

import { dbAdminPasswordParameter, type DeployConfig } from './config.js'

/**
 * Aurora PostgreSQL Serverless v2 that pauses at 0 ACU (ADR 0014).
 * Lambda functions here aren't in the VPC and has no fixed egress IPs, so the cluster has a
 * public endpoint: TLS is forced, the admin password is long and random, and there is no NAT Gateway or
 * RDS Proxy (both cost money while idle; a proxy would also keep Aurora awake).
 */
export class DataStack extends cdk.Stack {
  readonly cluster: rds.DatabaseCluster

  constructor(scope: Construct, id: string, config: DeployConfig, props?: cdk.StackProps) {
    super(scope, id, props)
    const vpc = new ec2.Vpc(this, 'Vpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [{ name: 'public', subnetType: ec2.SubnetType.PUBLIC, cidrMask: 24 }],
    })
    const securityGroup = new ec2.SecurityGroup(this, 'DbSg', { vpc, description: 'Aurora (TLS only)' })
    securityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(5432), 'Lambda has no fixed egress IPs; TLS + strong credentials')

    const engine = rds.DatabaseClusterEngine.auroraPostgres({ version: rds.AuroraPostgresEngineVersion.VER_17_9 })
    const parameterGroup = new rds.ParameterGroup(this, 'Params', {
      engine,
      parameters: { 'rds.force_ssl': '1', idle_session_timeout: '300000' },
    })
    this.cluster = new rds.DatabaseCluster(this, 'Db', {
      engine,
      parameterGroup,
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroups: [securityGroup],
      writer: rds.ClusterInstance.serverlessV2('writer', { publiclyAccessible: true }),
      serverlessV2MinCapacity: 0,
      serverlessV2MaxCapacity: config.auroraMaxAcu,
      serverlessV2AutoPauseDuration: cdk.Duration.minutes(5),
      // Parameter Store is free; Secrets Manager is $0.40 a month per secret and is only worth it with rotation.
      // Create the parameter before the first deploy (README). The username cannot change without replacing
      // the database, so it follows the prefix.
      credentials: rds.Credentials.fromPassword(
        `${config.prefix}_admin`,
        cdk.SecretValue.ssmSecure(dbAdminPasswordParameter(config), '1'),
      ),
      defaultDatabaseName: 'phcommerce',
      storageEncrypted: true,
      backup: { retention: cdk.Duration.days(7) },
      cloudwatchLogsExports: ['postgresql'],
      cloudwatchLogsRetention: logs.RetentionDays.ONE_WEEK,
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.SNAPSHOT,
    })
    // Deliberate (ADR 0014): public endpoint + TLS-only + generated credentials instead of a
    // NAT Gateway or RDS Proxy; `cdk synth` shows two expected warnings for it (W2508, W9011).
    // Database roles are least-privilege (sql/roles.sql).
    new cdk.CfnOutput(this, 'DbEndpoint', { value: this.cluster.clusterEndpoint.hostname })
    new cdk.CfnOutput(this, 'DbAdminPasswordParameter', { value: dbAdminPasswordParameter(config) })
  }
}
