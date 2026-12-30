import type { NewTariffVersion } from '@viertelstunde/db';

/**
 * Net prices for 2026, entered by hand from the linked documents and approved by the
 * owner on 2026-12-30. They apply to a household with up to 6,000 kWh a year.
 */
export interface DemoSchedule {
  kind: 'supplier' | 'grid_operator' | 'taxes';
  name: string;
  version: NewTariffVersion;
}

const YEAR_2026 = { valid_from: '2026-01-01', valid_to: '2026-12-31', is_synthetic: false };
const LEVIES = 'https://www.netztransparenz.de/de-de/Erneuerbare-Energien-und-Umlagen';

export const CONCESSION_FEE_CODE = 'concession_fee';

export const BERLIN_GRID: DemoSchedule[] = [
  {
    kind: 'grid_operator',
    name: 'Stromnetz Berlin: grid usage',
    version: {
      ...YEAR_2026,
      source_url:
        'https://www.stromnetz.berlin/files/globalassets/dokumente/entgelte/zugang/entgelte-01-01-2026/nne-b-2026_20251218.pdf',
      components: [
        { code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '7.46' },
        { code: 'grid_base', category: 'fee', basis: 'year', eur_per_year: '33.36' },
        { code: CONCESSION_FEE_CODE, category: 'fee', basis: 'usage', ct_per_kwh: '0.11' },
      ],
    },
  },
  {
    kind: 'grid_operator',
    name: 'Stromnetz Berlin: metering',
    version: {
      ...YEAR_2026,
      source_url:
        'https://www.stromnetz.berlin/files/globalassets/dokumente/entgelte/messung/preisblatt-2026/entgelte-messstellenbetrieb-b-2026_20250929.pdf',
      components: [{ code: 'smart_meter', category: 'fee', basis: 'year', eur_per_year: '25.21' }],
    },
  },
];

export const MUNICH_GRID: DemoSchedule[] = [
  {
    kind: 'grid_operator',
    name: 'SWM Infrastruktur: grid usage',
    version: {
      ...YEAR_2026,
      source_url:
        'https://www.swm-infrastruktur.de/dam/swm-infrastruktur/dokumente/strom/netzzugang-netznutzungsentgelte/preisblaetter-2026/strom-preisblatt-2026.pdf',
      components: [
        { code: 'grid_energy', category: 'fee', basis: 'usage', ct_per_kwh: '6.47' },
        { code: 'grid_base', category: 'fee', basis: 'year', eur_per_year: '63.27' },
        { code: CONCESSION_FEE_CODE, category: 'fee', basis: 'usage', ct_per_kwh: '0.11' },
      ],
    },
  },
  {
    kind: 'grid_operator',
    name: 'SWM Infrastruktur: metering',
    version: {
      ...YEAR_2026,
      valid_from: '2026-04-01',
      source_url:
        'https://www.swm-infrastruktur.de/dam/swm-infrastruktur/dokumente/strom/messstellenbetrieb/preisblatt-messstellenbetrieb-2026-04.pdf',
      components: [{ code: 'smart_meter', category: 'fee', basis: 'year', eur_per_year: '25.21' }],
    },
  },
];

/** Each has its own source document, so each is its own schedule. */
export const LEVIES_AND_TAXES: DemoSchedule[] = [
  {
    kind: 'taxes',
    name: 'KWKG levy',
    version: {
      ...YEAR_2026,
      source_url: `${LEVIES}/KWKG/KWKG-Umlage/KWKG-Umlagen-%C3%9Cbersicht/KWKG-Umlage-2026`,
      components: [{ code: 'kwkg_levy', category: 'fee', basis: 'usage', ct_per_kwh: '0.446' }],
    },
  },
  {
    kind: 'taxes',
    name: 'Offshore grid levy',
    version: {
      ...YEAR_2026,
      source_url: `${LEVIES}/Sonstige-Umlagen/Offshore-Netzumlage`,
      components: [{ code: 'offshore_levy', category: 'fee', basis: 'usage', ct_per_kwh: '0.941' }],
    },
  },
  {
    kind: 'taxes',
    name: 'Special grid use surcharge',
    version: {
      ...YEAR_2026,
      source_url: `${LEVIES}/Sonstige-Umlagen/Aufschlag-f%C3%BCr-besondere-Netznutzung-19-StromNEV-Umlage`,
      components: [
        { code: 'special_grid_use_surcharge', category: 'fee', basis: 'usage', ct_per_kwh: '1.559' },
      ],
    },
  },
  {
    kind: 'taxes',
    name: 'Electricity tax',
    version: {
      ...YEAR_2026,
      source_url: 'https://www.gesetze-im-internet.de/stromstg/__3.html',
      components: [{ code: 'electricity_tax', category: 'tax', basis: 'usage', ct_per_kwh: '2.05' }],
    },
  },
  {
    kind: 'taxes',
    name: 'VAT',
    version: {
      ...YEAR_2026,
      source_url: 'https://www.gesetze-im-internet.de/ustg_1980/__12.html',
      components: [{ code: 'vat', category: 'tax', basis: 'net_amount', percent: '19' }],
    },
  },
];

/** Invented. It represents no real supplier. */
export const SYNTHETIC_SUPPLIER: DemoSchedule = {
  kind: 'supplier',
  name: 'Synthetic supplier',
  version: {
    ...YEAR_2026,
    is_synthetic: true,
    source_url: 'urn:viertelstunde:synthetic-supplier-tariff',
    components: [
      { code: 'supplier_base', category: 'fee', basis: 'month', eur_per_month: '4.90' },
      { code: 'supplier_markup', category: 'fee', basis: 'usage', ct_per_kwh: '1.80' },
    ],
  },
};
