import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const awsJson = vi.fn()
vi.mock('../src/search/awsRest', () => ({ awsJson: (...args: unknown[]) => awsJson(...args) }))

const ENV = { ...process.env }

describe('ensurePaymentSecrets', () => {
  beforeEach(() => {
    vi.resetModules()
    awsJson.mockReset()
    delete process.env.STRIPE_SECRET_KEY
    delete process.env.STRIPE_WEBHOOK_SECRET
  })
  afterEach(() => {
    process.env = { ...ENV }
  })

  it('does nothing without an SSM prefix', async () => {
    delete process.env.STRIPE_SSM_PREFIX
    const { ensurePaymentSecrets } = await import('../src/lib/runtimeSecrets')
    await ensurePaymentSecrets()
    expect(awsJson).not.toHaveBeenCalled()
  })

  it('loads the parameters once', async () => {
    process.env.STRIPE_SSM_PREFIX = '/demo/cms'
    awsJson.mockImplementation(async (opts: { body: { Name: string } }) => ({
      Parameter: { Value: opts.body.Name.endsWith('secret_key') ? 'sk_test_from_ssm' : 'whsec_from_ssm' },
    }))
    const { ensurePaymentSecrets } = await import('../src/lib/runtimeSecrets')
    await ensurePaymentSecrets()
    await ensurePaymentSecrets()
    expect(process.env.STRIPE_SECRET_KEY).toBe('sk_test_from_ssm')
    expect(process.env.STRIPE_WEBHOOK_SECRET).toBe('whsec_from_ssm')
    expect(awsJson).toHaveBeenCalledTimes(5)
  })

  it('treats a missing parameter as not configured', async () => {
    process.env.STRIPE_SSM_PREFIX = '/demo/cms'
    awsJson.mockRejectedValue(new Error('ParameterNotFound'))
    const { ensurePaymentSecrets } = await import('../src/lib/runtimeSecrets')
    await ensurePaymentSecrets()
    expect(process.env.STRIPE_SECRET_KEY).toBeUndefined()
  })
})
