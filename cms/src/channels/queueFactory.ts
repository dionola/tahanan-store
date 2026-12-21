import { managedIdentityToken, STORAGE_RESOURCE } from '../lib/azureIdentity'
import { gcpAccessToken } from '../lib/gcpToken'
import { searchPool } from '../search/db'
import { azureQueue } from './azureQueue'
import { postgresQueue } from './pgQueue'
import { pubsubQueue } from './pubsubQueue'
import { type ChannelQueue, type PollingQueue, type SqsClient, sqsQueue } from './queue'

let sqsClient: SqsClient | null = null

/** Wire the AWS SDK SQS client here when it is installed (D41). */
export function setSqsClient(client: SqsClient | null): void {
  sqsClient = client
}

const kind = () => process.env.CHANNEL_QUEUE ?? 'postgres'

function sqs(): ChannelQueue {
  const url = process.env.WEBHOOK_QUEUE_URL
  if (!sqsClient || !url) throw new Error('CHANNEL_QUEUE=sqs needs WEBHOOK_QUEUE_URL and an SQS client')
  return sqsQueue(sqsClient, url)
}

function azure(): ChannelQueue {
  const url = process.env.AZURE_QUEUE_URL
  if (!url) throw new Error('CHANNEL_QUEUE=azure needs AZURE_QUEUE_URL')
  return azureQueue(url, managedIdentityToken(STORAGE_RESOURCE))
}

function pubsub(): ChannelQueue {
  const topic = process.env.PUBSUB_TOPIC
  if (!topic) throw new Error('CHANNEL_QUEUE=pubsub needs PUBSUB_TOPIC (projects/<id>/topics/<name>)')
  return pubsubQueue(topic, gcpAccessToken())
}

/** CHANNEL_QUEUE=postgres (default) | sqs (AWS) | azure (Storage Queue) | pubsub (GCP). */
export function channelQueue(): ChannelQueue {
  if (kind() === 'sqs') return sqs()
  if (kind() === 'azure') return azure()
  if (kind() === 'pubsub') return pubsub()
  return postgresQueue(searchPool())
}

/** The Postgres queue when it's the active one (serverless hosts drain it themselves). */
export function pollingChannelQueue(): PollingQueue | null {
  return kind() === 'postgres' ? postgresQueue(searchPool()) : null
}
