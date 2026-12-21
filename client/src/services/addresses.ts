import { cmsFetch } from '../lib/cms'

export interface SavedAddress {
  id?: string
  label?: string
  recipient: string
  phone: string
  region: string
  province?: string
  city: string
  barangay: string
  street: string
  postalCode?: string
  landmark?: string
  regionCode?: string
  provinceCode?: string
  cityCode?: string
  barangayCode?: string
  isDefault?: boolean
}

export async function getAddresses(): Promise<SavedAddress[]> {
  const data = await cmsFetch<{ addresses: SavedAddress[] }>('/api/store/addresses')
  return data.addresses
}

export async function saveAddress(address: SavedAddress): Promise<SavedAddress[]> {
  const data = await cmsFetch<{ addresses: SavedAddress[] }>('/api/store/addresses', {
    method: 'POST',
    body: JSON.stringify(address),
  })
  return data.addresses
}

export async function deleteAddress(addressId: string): Promise<SavedAddress[]> {
  const data = await cmsFetch<{ addresses: SavedAddress[] }>(
    `/api/store/addresses/${encodeURIComponent(addressId)}`,
    { method: 'DELETE' },
  )
  return data.addresses
}
