import * as cdk from 'aws-cdk-lib'
import * as budgets from 'aws-cdk-lib/aws-budgets'
import * as iam from 'aws-cdk-lib/aws-iam'
import type { Construct } from 'constructs'

import type { DeployConfig } from './config.js'

/** Deployed first: a monthly cost budget with e-mail alerts before anything billable exists. */
export class BudgetStack extends cdk.Stack {
  constructor(scope: Construct, id: string, config: DeployConfig, props?: cdk.StackProps) {
    super(scope, id, props)
    const subscribers = [{ subscriptionType: 'EMAIL', address: config.budgetEmail }]
    const alert = (threshold: number, notificationType: 'ACTUAL' | 'FORECASTED') => ({
      notification: { comparisonOperator: 'GREATER_THAN', notificationType, threshold, thresholdType: 'PERCENTAGE' },
      subscribers,
    })
    const monthly = new budgets.CfnBudget(this, 'Monthly', {
      budget: {
        budgetName: `${config.prefix}-monthly`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: config.monthlyBudgetUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [alert(50, 'ACTUAL'), alert(80, 'ACTUAL'), alert(100, 'FORECASTED')],
    })

    this.spendGuard(config, monthly, subscribers)
  }

  /**
   * Hard stop: when ACTUAL spend passes `guardPercent` of the budget, attach a deny policy for
   * Bedrock and Transcribe to the named Lambda roles. Lift it by detaching the policy (docs/SECURITY.md).
   * Only the listed roles are ever touched. Cost data lags up to about a day, so this is a backstop,
   * the app-level rate limits and daily caps are the first line.
   */
  private spendGuard(
    config: DeployConfig,
    monthly: budgets.CfnBudget,
    subscribers: { subscriptionType: string; address: string }[],
  ): void {
    if (config.guardedRoles.length === 0) return
    const deny = new iam.ManagedPolicy(this, 'SpendDeny', {
      managedPolicyName: `${config.prefix}-spend-deny`,
      description: 'Attached by the budget action when spend passes the limit. Detach to restore AI calls.',
      statements: [
        new iam.PolicyStatement({
          effect: iam.Effect.DENY,
          actions: [
            'bedrock:InvokeModel*',
            'bedrock:Converse*',
            'bedrock:ApplyGuardrail',
            'transcribe:StartStreamTranscription*',
            'transcribe:StartTranscriptionJob',
          ],
          resources: ['*'],
        }),
      ],
    })
    const roleArns = config.guardedRoles.map((r) => `arn:aws:iam::${this.account}:role/${r}`)
    const executionRole = new iam.Role(this, 'GuardExecution', {
      assumedBy: new iam.ServicePrincipal('budgets.amazonaws.com'),
      description: 'Lets AWS Budgets attach/detach the spend-deny policy on the guarded roles only',
    })
    executionRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['iam:AttachRolePolicy', 'iam:DetachRolePolicy'],
        resources: roleArns,
        conditions: { ArnEquals: { 'iam:PolicyARN': deny.managedPolicyArn } },
      }),
    )
    executionRole.addToPolicy(
      new iam.PolicyStatement({ actions: ['iam:ListAttachedRolePolicies'], resources: roleArns }),
    )
    const action = new budgets.CfnBudgetsAction(this, 'DenyAiAtLimit', {
      budgetName: `${config.prefix}-monthly`,
      actionType: 'APPLY_IAM_POLICY',
      approvalModel: 'AUTOMATIC',
      executionRoleArn: executionRole.roleArn,
      notificationType: 'ACTUAL',
      actionThreshold: { type: 'PERCENTAGE', value: config.guardPercent },
      definition: { iamActionDefinition: { policyArn: deny.managedPolicyArn, roles: config.guardedRoles } },
      subscribers: subscribers.map((s) => ({ type: s.subscriptionType, address: s.address })),
    })
    action.addDependency(monthly)
    action.node.addDependency(executionRole)
  }
}
