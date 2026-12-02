import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const endpoint = 'https://livingatlas.esri.in/server/rest/services/IAB2024/Village_Demographics_2024/MapServer/0/query';
const outputPath = resolve(process.cwd(), 'mobile', 'src', 'data', 'andhraDirectory.json');
const pageSize = 1000;
const attributes = 'lgd_villagecode,lgd_villagename,lgd_subdistrictcode,subdistrict,lgd_districtcode,district,lgd_statecode,state';
const villages = [];

for (let offset = 0; ; ) {
  const params = new URLSearchParams({
    where: "state='Andhra Pradesh'",
    outFields: attributes,
    orderByFields: 'lgd_villagecode ASC',
    returnGeometry: 'false',
    resultOffset: String(offset),
    resultRecordCount: String(pageSize),
    f: 'json',
  });
  const response = await fetch(`${endpoint}?${params}`);
  if (!response.ok) throw new Error(`Directory request failed with ${response.status}`);
  const body = await response.json();
  const rows = (body.features || []).map((feature) => feature.attributes).filter((row) => row.lgd_villagecode && row.lgd_villagename && row.subdistrict && row.district);
  villages.push(...rows.map((row) => ({
    villageCode: String(row.lgd_villagecode),
    village: row.lgd_villagename,
    subdistrictCode: String(row.lgd_subdistrictcode),
    subdistrict: row.subdistrict,
    districtCode: String(row.lgd_districtcode),
    district: row.district,
  })));
  console.log(`Downloaded ${villages.length} Andhra Pradesh locations`);
  if (!rows.length) break;
  offset += rows.length;
}

const unique = new Map(villages.map((village) => [village.villageCode, village]));
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, `${JSON.stringify({ source: 'India Living Atlas LGD village directory', state: 'Andhra Pradesh', villages: [...unique.values()] })}\n`);
console.log(`Wrote ${unique.size} locations to ${outputPath}`);
