import React, { useMemo, useState } from 'react';
import { ChevronDown, Image as ImageIcon, RotateCcw, Search } from 'lucide-react';
import {
  BANK_PICKER_OPTIONS,
  CAR_BRAND_PICKER_OPTIONS,
  CARD_NETWORK_PICKER_OPTIONS,
  INSURANCE_PICKER_OPTIONS,
  LogoPickerOption,
  REGION_PICKER_OPTIONS,
} from '../data/catalog';
import { PAYMENT_NETWORK_KEYS, PaymentNetworkLogo } from './BrandIcon';

export type LogoPickerGroup = 'all' | 'networks' | 'banks' | 'cars' | 'insurers' | 'regions' | 'services';

const SERVICE_PICKER_OPTIONS: LogoPickerOption[] = [
  { key: 'telepass', label: 'Telepass', provider: 'Telepass' },
  { key: 'icloud', label: 'iCloud', provider: 'Apple iCloud' },
  { key: 'paypal', label: 'PayPal', provider: 'PayPal' },
  { key: 'satispay', label: 'Satispay', provider: 'Satispay' },
];

const GROUP_TABS: { id: LogoPickerGroup; label: string }[] = [
  { id: 'all', label: 'Tutti' },
  { id: 'networks', label: 'Circuiti' },
  { id: 'banks', label: 'Banche' },
  { id: 'cars', label: 'Auto & Moto' },
  { id: 'insurers', label: 'Assicurazioni' },
  { id: 'regions', label: 'Regioni' },
  { id: 'services', label: 'Servizi' },
];

const FULL_BLEED_KEYS = new Set(['amex', 'telepass', 'reg_lombardia']);

interface SavedLogoPickerProps {
  selectedKey: string;
  onSelect: (option: LogoPickerOption) => void;
  onReset?: () => void;
  defaultGroup?: LogoPickerGroup;
  defaultOpen?: boolean;
  title?: string;
}

export const SavedLogoPicker: React.FC<SavedLogoPickerProps> = ({
  selectedKey,
  onSelect,
  onReset,
  defaultGroup = 'all',
  defaultOpen = false,
  title = 'Logo salvato nell’app',
}) => {
  const [open, setOpen] = useState(defaultOpen);
  const [group, setGroup] = useState<LogoPickerGroup>(defaultGroup);
  const [search, setSearch] = useState('');

  const allUnique = useMemo(() => {
    const map = new Map<string, LogoPickerOption>();
    for (const opt of [
      ...CARD_NETWORK_PICKER_OPTIONS,
      ...BANK_PICKER_OPTIONS,
      ...SERVICE_PICKER_OPTIONS,
      ...CAR_BRAND_PICKER_OPTIONS,
      ...INSURANCE_PICKER_OPTIONS,
      ...REGION_PICKER_OPTIONS,
    ]) {
      if (!map.has(opt.key)) map.set(opt.key, opt);
    }
    return Array.from(map.values());
  }, []);

  const visibleOptions = useMemo(() => {
    const pool =
      group === 'networks'
        ? CARD_NETWORK_PICKER_OPTIONS
        : group === 'banks'
          ? BANK_PICKER_OPTIONS
          : group === 'cars'
            ? CAR_BRAND_PICKER_OPTIONS
            : group === 'insurers'
              ? INSURANCE_PICKER_OPTIONS
              : group === 'regions'
                ? REGION_PICKER_OPTIONS
                : group === 'services'
                  ? SERVICE_PICKER_OPTIONS
                  : allUnique;

    const q = search.trim().toLowerCase();
    if (!q) return pool;
    return pool.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.provider.toLowerCase().includes(q) ||
        opt.key.toLowerCase().includes(q)
    );
  }, [group, search, allUnique]);

  const selectedOption = useMemo(
    () => allUnique.find((opt) => opt.key === selectedKey) || null,
    [allUnique, selectedKey]
  );

  return (
    <div className="rounded-2xl bg-[#F4F5F8] dark:bg-[#232830] overflow-hidden border border-transparent dark:border-[#2C333F]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {selectedOption ? (
            PAYMENT_NETWORK_KEYS.has(selectedOption.key) ? (
              <PaymentNetworkLogo networkKey={selectedOption.key} size="sm" />
            ) : (
              <img
                src={`/logos/${selectedOption.key}.png`}
                alt={selectedOption.label}
                className={`w-6 h-6 rounded-md shrink-0 ${
                  FULL_BLEED_KEYS.has(selectedOption.key)
                    ? 'object-cover'
                    : 'object-contain bg-white p-0.5'
                }`}
              />
            )
          ) : (
            <div className="w-6 h-6 rounded-md bg-white/80 dark:bg-[#1B1F26] flex items-center justify-center text-[#6E7681] dark:text-[#9AA3AF] shrink-0">
              <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs font-semibold text-[#1F2328] dark:text-[#F1F3F5] truncate">
              {title}
            </div>
            <div className="text-[10.5px] text-[#6E7681] dark:text-[#9AA3AF] truncate">
              {selectedOption ? selectedOption.provider : `Scegli tra ${allUnique.length} loghi salvati`}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[11px] font-semibold text-[#5A98C4]">
            {open ? 'Chiudi' : 'Scegli'}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-[#878F9A] transition-transform ${open ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </div>
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 space-y-2.5 border-t border-[#E3E7EE] dark:border-[#343C4A]">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-[#878F9A] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cerca banca, auto, assicurazione…"
                className="w-full min-h-[34px] pl-8 pr-3 rounded-xl bg-white dark:bg-[#1B1F26] text-xs text-[#1F2328] dark:text-[#F1F3F5] placeholder:text-[#878F9A] focus:outline-none border border-[#E3E7EE] dark:border-[#343C4A]"
              />
            </div>
            {onReset && selectedOption && (
              <button
                type="button"
                onClick={onReset}
                title="Usa icona automatica"
                className="min-h-[34px] px-2.5 rounded-xl bg-white dark:bg-[#1B1F26] border border-[#E3E7EE] dark:border-[#343C4A] text-[11px] font-semibold text-[#6E7681] dark:text-[#9AA3AF] inline-flex items-center gap-1 shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Auto</span>
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-1">
            {GROUP_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGroup(tab.id)}
                className={`min-h-[28px] px-2.5 rounded-lg text-[10.5px] font-semibold transition-colors ${
                  group === tab.id
                    ? 'bg-[#1F2328] dark:bg-[#F1F3F5] text-white dark:text-[#111317]'
                    : 'bg-white/70 dark:bg-[#1B1F26] text-[#6E7681] dark:text-[#9AA3AF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {visibleOptions.length === 0 ? (
            <p className="text-[11px] text-[#6E7681] dark:text-[#9AA3AF] text-center py-3">
              Nessun logo trovato.
            </p>
          ) : (
            <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
              {visibleOptions.map((opt) => {
                const selected = selectedKey === opt.key;
                const fullBleed = FULL_BLEED_KEYS.has(opt.key);
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => onSelect(opt)}
                    title={opt.provider}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-xl border transition-colors min-w-0 ${
                      selected
                        ? 'bg-white dark:bg-[#14171D] border-[#1F2328] dark:border-[#F1F3F5] shadow-xs'
                        : 'bg-white/75 dark:bg-[#1B1F26] border-transparent hover:border-[#CBD2DC] dark:hover:border-[#3A4352]'
                    }`}
                  >
                    {PAYMENT_NETWORK_KEYS.has(opt.key) ? (
                      <PaymentNetworkLogo networkKey={opt.key} size="sm" />
                    ) : (
                      <img
                        src={`/logos/${opt.key}.png`}
                        alt={opt.label}
                        loading="lazy"
                        className={`w-7 h-7 rounded-md shrink-0 ${
                          fullBleed ? 'object-cover' : 'object-contain bg-white p-0.5'
                        }`}
                      />
                    )}
                    <span className="text-[9.5px] font-medium text-[#1F2328] dark:text-[#E5E9F0] truncate w-full text-center leading-tight">
                      {opt.label}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
