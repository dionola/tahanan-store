import * as cdk from 'aws-cdk-lib'

import { AgentStack } from '../lib/agent-stack.js'
import { BudgetStack } from '../lib/budget-stack.js'
import { readConfig } from '../lib/config.js'
import { DataStack } from '../lib/data-stack.js'
import { WebStack } from '../lib/web-stack.js'

export function buildApp(app = new cdk.App()): cdk.App {
  const config = readConfig(app)
  const env = { account: config.account, region: config.region }
  const tags = { project: config.prefix, managedBy: 'cdk' }
  const name = (stack: string) => `${config.prefix[0].toUpperCase()}${config.prefix.slice(1)}-${stack}`

  new BudgetStack(app, name('Budget'), config, { env, tags })
  new DataStack(app, name('Data'), config, { env, tags })
  const agent = new AgentStack(app, name('Agent'), config, { env, tags })
  new WebStack(app, name('Web'), config, { env, tags, agentUrl: agent.agentUrl, webhookQueue: agent.webhookQueue })
  return app
}

if (process.argv[1]?.endsWith('app.ts')) buildApp().synth()
