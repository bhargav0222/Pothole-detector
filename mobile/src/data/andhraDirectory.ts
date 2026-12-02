import directory from './andhraDirectory.json';
import type { AdministrativeAreaOption, AdministrativeLevel } from '../lib/mapApi';

interface AndhraVillage {
  villageCode: string;
  village: string;
  subdistrictCode: string;
  subdistrict: string;
  districtCode: string;
  district: string;
}

const villages = directory.villages as AndhraVillage[];

function normalise(value: string) {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function matches(value: string, query: string) {
  return !query || normalise(value).startsWith(normalise(query));
}

function uniqueBy<T>(values: T[], key: (value: T) => string) {
  return Array.from(new Map(values.map((value) => [key(value), value])).values());
}

function option(id: string, name: string, detail: string, type: string): AdministrativeAreaOption {
  // Coordinates are resolved online only after the final locality is selected.
  return { id, name, detail, type, latitude: 0, longitude: 0 };
}

export function isAndhraPradesh(state: string) {
  return normalise(state) === 'andhra pradesh';
}

export function getAndhraDirectoryOptions(input: {
  level: AdministrativeLevel;
  district?: string;
  mandal?: string;
  query?: string;
}): AdministrativeAreaOption[] {
  const query = input.query || '';
  if (input.level === 'district') {
    return uniqueBy(villages, (item) => item.districtCode)
      .filter((item) => matches(item.district, query))
      .sort((left, right) => left.district.localeCompare(right.district))
      .slice(0, 30)
      .map((item) => option(`ap-district-${item.districtCode}`, item.district, 'Andhra Pradesh', 'district'));
  }

  const inDistrict = villages.filter((item) => normalise(item.district) === normalise(input.district || ''));
  if (input.level === 'mandal') {
    return uniqueBy(inDistrict, (item) => item.subdistrictCode)
      .filter((item) => matches(item.subdistrict, query))
      .sort((left, right) => left.subdistrict.localeCompare(right.subdistrict))
      .slice(0, 30)
      .map((item) => option(`ap-mandal-${item.subdistrictCode}`, item.subdistrict, `${item.district}, Andhra Pradesh`, 'mandal'));
  }

  return inDistrict
    .filter((item) => normalise(item.subdistrict) === normalise(input.mandal || ''))
    .filter((item) => matches(item.village, query))
    .sort((left, right) => left.village.localeCompare(right.village))
    .slice(0, 30)
    .map((item) => option(`ap-village-${item.villageCode}`, item.village, `${item.subdistrict}, ${item.district}`, 'village'));
}
