import { useEffect, useState } from 'react'

import { Label } from '../ui/label'
import {
  getBarangays,
  getCities,
  getProvinces,
  getRegions,
  type PsgcItem,
} from '../../services/psgc'

export interface AddressSelection {
  regionCode: string
  regionName: string
  provinceCode: string
  provinceName: string
  cityCode: string
  cityName: string
  barangayCode: string
  barangayName: string
}

const EMPTY: AddressSelection = {
  regionCode: '',
  regionName: '',
  provinceCode: '',
  provinceName: '',
  cityCode: '',
  cityName: '',
  barangayCode: '',
  barangayName: '',
}

const SELECT_CLASS =
  'h-11 w-full rounded-none border border-border bg-background px-3 text-xs uppercase tracking-widest'

export function AddressPicker({
  value,
  onChange,
}: {
  value: AddressSelection
  onChange: (value: AddressSelection) => void
}) {
  const [regions, setRegions] = useState<PsgcItem[]>([])
  const [provinces, setProvinces] = useState<PsgcItem[]>([])
  const [cities, setCities] = useState<PsgcItem[]>([])
  const [barangays, setBarangays] = useState<PsgcItem[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getRegions()
      .then(setRegions)
      .catch(() => setError('Could not load PSGC regions'))
  }, [])

  const chooseRegion = async (code: string) => {
    const region = regions.find((item) => item.code === code)
    onChange({ ...EMPTY, regionCode: code, regionName: region?.name ?? '' })
    setProvinces([])
    setCities([])
    setBarangays([])
    if (!code) return
    try {
      const nextProvinces = await getProvinces(code)
      setProvinces(nextProvinces)
      if (nextProvinces.length === 0) setCities(await getCities(code))
    } catch {
      setError('Could not load PSGC provinces')
    }
  }

  const chooseProvince = async (code: string) => {
    const province = provinces.find((item) => item.code === code)
    onChange({
      ...value,
      provinceCode: code,
      provinceName: province?.name ?? '',
      cityCode: '',
      cityName: '',
      barangayCode: '',
      barangayName: '',
    })
    setCities([])
    setBarangays([])
    if (!code) return
    try {
      setCities(await getCities(value.regionCode, code))
    } catch {
      setError('Could not load PSGC cities')
    }
  }

  const chooseCity = async (code: string) => {
    const city = cities.find((item) => item.code === code)
    onChange({
      ...value,
      cityCode: code,
      cityName: city?.name ?? '',
      barangayCode: '',
      barangayName: '',
    })
    setBarangays([])
    if (!code) return
    try {
      setBarangays(await getBarangays(code))
    } catch {
      setError('Could not load PSGC barangays')
    }
  }

  const chooseBarangay = (code: string) => {
    const barangay = barangays.find((item) => item.code === code)
    onChange({
      ...value,
      barangayCode: code,
      barangayName: barangay?.name ?? '',
    })
  }

  return (
    <div className="space-y-4">
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div>
        <Label htmlFor="address-region" className="text-[10px] uppercase tracking-widest">Region</Label>
        <select id="address-region" className={`${SELECT_CLASS} mt-2`} value={value.regionCode} onChange={(event) => void chooseRegion(event.target.value)}>
          <option value="">Select region</option>
          {regions.map((region) => (
            <option key={region.code} value={region.code}>
              {region.regionName ?? region.name}
            </option>
          ))}
        </select>
      </div>

      {provinces.length > 0 && (
        <div>
          <Label htmlFor="address-province" className="text-[10px] uppercase tracking-widest">Province</Label>
          <select id="address-province" className={`${SELECT_CLASS} mt-2`} value={value.provinceCode} onChange={(event) => void chooseProvince(event.target.value)}>
            <option value="">Select province</option>
            {provinces.map((province) => (
              <option key={province.code} value={province.code}>
                {province.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div>
        <Label htmlFor="address-city" className="text-[10px] uppercase tracking-widest">City / municipality</Label>
        <select
          id="address-city"
          className={`${SELECT_CLASS} mt-2`}
          value={value.cityCode}
          disabled={!value.regionCode || (provinces.length > 0 && !value.provinceCode)}
          onChange={(event) => void chooseCity(event.target.value)}
        >
          <option value="">Select city</option>
          {cities.map((city) => (
            <option key={city.code} value={city.code}>
              {city.name}
            </option>
          ))}
        </select>
      </div>

      <div>
        <Label htmlFor="address-barangay" className="text-[10px] uppercase tracking-widest">Barangay</Label>
        <select
          id="address-barangay"
          className={`${SELECT_CLASS} mt-2`}
          value={value.barangayCode}
          disabled={!value.cityCode}
          onChange={(event) => chooseBarangay(event.target.value)}
        >
          <option value="">Select barangay</option>
          {barangays.map((barangay) => (
            <option key={barangay.code} value={barangay.code}>
              {barangay.name}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}
