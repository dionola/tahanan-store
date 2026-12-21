import * as cdk from 'aws-cdk-lib'
import * as budgets from 'aws-cdk-lib/aws-budgets'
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
    new budgets.CfnBudget(this, 'Monthly', {
      budget: {
        budgetName: `${config.prefix}-monthly`,
        budgetType: 'COST',
        timeUnit: 'MONTHLY',
        budgetLimit: { amount: config.monthlyBudgetUsd, unit: 'USD' },
      },
      notificationsWithSubscribers: [alert(50, 'ACTUAL'), alert(80, 'ACTUAL'), alert(100, 'FORECASTED')],
    })
  }
}
