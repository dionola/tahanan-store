export interface PsgcItem {
  code: string
  name: string
  regionName?: string
}

const BASE = 'https://psgc.gitlab.io/api'
const cache = new Map<string, Promise<PsgcItem[]>>()

async function load(path: string): Promise<PsgcItem[]> {
  const existing = cache.get(path)
  if (existing) return existing
  const request = fetch(`${BASE}${path}`)
    .then((response) => {
      if (!response.ok) throw new Error('Could not load PSGC data')
      return response.json() as Promise<PsgcItem[]>
    })
    .catch((error) => {
      cache.delete(path)
      throw error
    })
  cache.set(path, request)
  return request
}

export function getRegions(): Promise<PsgcItem[]> {
  return load('/regions/')
}

export function getProvinces(regionCode: string): Promise<PsgcItem[]> {
  return load(`/regions/${regionCode}/provinces/`)
}

export function getCities(regionCode: string, provinceCode?: string): Promise<PsgcItem[]> {
  if (provinceCode) return load(`/provinces/${provinceCode}/cities-municipalities/`)
  return load(`/regions/${regionCode}/cities-municipalities/`)
}

export function getBarangays(cityCode: string): Promise<PsgcItem[]> {
  return load(`/cities-municipalities/${cityCode}/barangays/`)
}
