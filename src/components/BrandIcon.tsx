import React, { useEffect, useState } from 'react';
import {
  Building2,
  Car,
  Cloud,
  CreditCard,
  Droplets,
  Dumbbell,
  HeartPulse,
  Home,
  Landmark,
  Laptop,
  Receipt,
  Shield,
  Smartphone,
  Tv,
  Wifi,
  Zap,
} from 'lucide-react';
import { ExpenseCategory } from '../types/expense';

interface EcsyAvatarProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES = {
  sm: 'w-8 h-8 rounded-lg',
  md: 'w-10 h-10 rounded-xl',
  lg: 'w-14 h-14 rounded-2xl',
  xl: 'w-24 h-24 rounded-3xl',
};

export const EcsyAvatar: React.FC<EcsyAvatarProps> = ({ size = 'sm', className = '' }) => {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`${SIZE_CLASSES[size]} bg-[#9BA6CC] text-white font-display font-bold flex items-center justify-center shrink-0 select-none ${className}`}
        aria-label="Ecsy +"
      >
        E
      </div>
    );
  }

  return (
    <img
      src="/pwa-192x192.png?v=2"
      alt="Icona Ecsy + — cagnolino fumetto con banconote"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} object-cover shrink-0 shadow-sm ${className}`}
    />
  );
};

interface ProviderBadgeProps {
  iconKey: string;
  name: string;
  category: ExpenseCategory;
  provider?: string;
  logoDomain?: string;
  size?: 'sm' | 'md';
  /** 'bare' renders clean floating white glyphs on Bobby colored cards; 'boxed' adds a subtle container */
  surface?: 'bare' | 'boxed';
}

const GENERIC_ICON_KEYS = new Set([
  '',
  'receipt',
  'card',
  'bank',
  'car',
  'cloud',
  'laptop',
  'home',
  'building',
  'shield',
  'water',
  'dumbbell',
  'heart',
]);

function normalizeBrandKey(iconKey: string, provider?: string, name?: string): string {
  const lowerKey = (iconKey || '').toLowerCase();
  if (lowerKey && !GENERIC_ICON_KEYS.has(lowerKey)) return lowerKey;
  const text = `${provider || ''} ${name || ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  // Streaming & Cloud
  if (text.includes('netflix')) return 'netflix';
  if (text.includes('spotify')) return 'spotify';
  if (text.includes('amazon') || text.includes('prime')) return 'prime';
  if (text.includes('disney')) return 'disney';
  if (text.includes('youtube')) return 'youtube';
  if (text.includes('dazn')) return 'dazn';
  if (/\bsky\b/.test(text)) return 'sky';
  if (text.includes('icloud') || text.includes('apple')) return 'icloud';
  if (text.includes('google')) return 'google_one';
  if (text.includes('microsoft')) return 'microsoft';

  // Energia & Telefonia
  if (/\bnen\b/.test(text)) return 'nen';
  if (text.includes('enel')) return 'enel';
  if (text.includes('plenitude') || /\beni\b/.test(text)) return 'plenitude';
  if (text.includes('octopus')) return 'octopus';
  if (text.includes('a2a')) return 'a2a';
  if (text.includes('sorgenia')) return 'sorgenia';
  if (text.includes('edison')) return 'edison';
  if (text.includes('iliad')) return 'iliad';
  if (/\btim\b/.test(text)) return 'tim';
  if (text.includes('vodafone')) return 'vodafone';
  if (text.includes('fastweb')) return 'fastweb';
  if (text.includes('windtre') || text.includes('wind')) return 'windtre';
  if (text.includes('ho.')) return 'ho';
  if (text.includes('eolo')) return 'eolo';

  // Banche & Finanza
  if (text.includes('fideuram')) return 'fideuram';
  if (text.includes('intesa')) return 'intesa';
  if (text.includes('unicredit')) return 'unicredit';
  if (text.includes('fineco')) return 'fineco';
  if (text.includes('revolut')) return 'revolut';
  if (text.includes('n26')) return 'n26';
  if (text.includes('hype')) return 'hype';
  if (text.includes('amex') || text.includes('american express')) return 'amex';
  if (text.includes('findomestic')) return 'findomestic';
  if (text.includes('compass')) return 'compass';
  if (text.includes('bbva')) return 'bbva';
  if (/\bing\b/.test(text)) return 'ing';
  if (text.includes('poste') || text.includes('postepay') || text.includes('bancoposta')) return 'poste';
  if (text.includes('nexi')) return 'nexi';
  if (text.includes('paypal')) return 'paypal';
  if (text.includes('satispay')) return 'satispay';
  if (text.includes('deutsche')) return 'deutsche';
  if (text.includes('bper')) return 'bper';
  if (text.includes('banco bpm') || /\bbpm\b/.test(text) || text.includes('webank')) return 'bpm';
  if (/\bmps\b/.test(text) || text.includes('monte dei paschi')) return 'mps';
  if (/\bbnl\b/.test(text) || text.includes('bnp paribas')) return 'bnl';
  if (text.includes('mediolanum')) return 'mediolanum';
  if (text.includes('credem')) return 'credem';
  if (text.includes('widiba')) return 'widiba';
  if (text.includes('sella')) return 'sella';
  if (text.includes('illimity')) return 'illimity';
  if (text.includes('chebanca') || text.includes('mediobanca premier')) return 'chebanca';
  if (text.includes('credit agricole') || text.includes('credit-agricole')) return 'creditagricole';
  // Circuiti di pagamento
  if (text.includes('mastercard')) return 'mastercard';
  if (text.includes('maestro')) return 'maestro';
  if (text.includes('pagobancomat') || text.includes('bancomat')) return 'bancomat';
  if (text.includes('v pay') || text.includes('vpay')) return 'vpay';
  if (/\bvisa\b/.test(text)) return 'visa';
  if (text.includes('discover')) return 'discover';
  if (text.includes('diners')) return 'diners';
  if (/\bjcb\b/.test(text)) return 'jcb';
  if (text.includes('unionpay') || text.includes('union pay')) return 'unionpay';
  if (text.includes('apple pay') || text.includes('applepay')) return 'applepay';
  if (text.includes('google pay') || text.includes('googlepay') || text.includes('g pay')) return 'googlepay';

  if (text.includes('sondrio') || text.includes('popso')) return 'banca_pop_sondrio';

  // Assicurazioni (before car brands / generic)
  if (text.includes('allianz direct')) return 'allianzdirect';
  if (text.includes('allianz')) return 'allianz';
  if (text.includes('unipol')) return 'unipol';
  if (text.includes('genertel')) return 'genertel';
  if (text.includes('generali')) return 'generali';
  if (/\baxa\b/.test(text)) return 'axa';
  if (text.includes('zurich')) return 'zurich';
  if (/\bprima\b/.test(text) && (text.includes('assicur') || text.includes('rca') || text.includes('polizz') || text.includes('auto'))) return 'prima';
  if (text.includes('conte.it') || /\bconte\b/.test(text)) return 'conte';
  if (text.includes('linear')) return 'linear';
  if (/\bsara\b/.test(text)) return 'sara';
  if (text.includes('reale mutua') || text.includes('reale group')) return 'reale';
  if (text.includes('vittoria')) return 'vittoria';
  if (text.includes('cattolica')) return 'cattolica';
  if (text.includes('quixa')) return 'quixa';
  if (text.includes('verti')) return 'verti';
  if (/\baci\b/.test(text)) return 'aci';

  // Regioni Italiane (Bollo Auto)
  if (text.includes('abruzzo')) return 'reg_abruzzo';
  if (text.includes('basilicata')) return 'reg_basilicata';
  if (text.includes('calabria')) return 'reg_calabria';
  if (text.includes('campania')) return 'reg_campania';
  if (text.includes('emilia')) return 'reg_emiliaromagna';
  if (text.includes('friuli') || /\bfvg\b/.test(text)) return 'reg_fvg';
  if (text.includes('lazio')) return 'reg_lazio';
  if (text.includes('liguria')) return 'reg_liguria';
  if (text.includes('lombardia')) return 'reg_lombardia';
  if (text.includes('marche')) return 'reg_marche';
  if (text.includes('molise')) return 'reg_molise';
  if (text.includes('piemonte')) return 'reg_piemonte';
  if (text.includes('puglia')) return 'reg_puglia';
  if (text.includes('sardegna')) return 'reg_sardegna';
  if (text.includes('sicilia')) return 'reg_sicilia';
  if (text.includes('toscana')) return 'reg_toscana';
  if (text.includes('trentino') || text.includes('alto adige') || text.includes('bolzano') || text.includes('trento')) return 'reg_trentino';
  if (text.includes('umbria')) return 'reg_umbria';
  if (text.includes('aosta')) return 'reg_valledaosta';
  if (text.includes('veneto')) return 'reg_veneto';

  // Case automobilistiche & moto
  if (/\bbmw\b/.test(text)) return 'bmw';
  if (text.includes('mercedes')) return 'mercedes';
  if (/\baudi\b/.test(text)) return 'audi';
  if (text.includes('volkswagen') || /\bvw\b/.test(text)) return 'volkswagen';
  if (text.includes('porsche')) return 'porsche';
  if (/\bfiat\b/.test(text)) return 'fiat';
  if (text.includes('alfa romeo') || /\balfa\b/.test(text)) return 'alfa';
  if (text.includes('lancia')) return 'lancia';
  if (/\bjeep\b/.test(text)) return 'jeep';
  if (text.includes('tesla')) return 'tesla';
  if (text.includes('toyota')) return 'toyota';
  if (text.includes('peugeot')) return 'peugeot';
  if (text.includes('renault')) return 'renault';
  if (text.includes('citroen')) return 'citroen';
  if (/\bopel\b/.test(text)) return 'opel';
  if (/\bford\b/.test(text)) return 'ford';
  if (text.includes('nissan')) return 'nissan';
  if (text.includes('hyundai')) return 'hyundai';
  if (/\bkia\b/.test(text)) return 'kia';
  if (text.includes('volvo')) return 'volvo';
  if (/\bmini\b/.test(text)) return 'mini';
  if (text.includes('dacia')) return 'dacia';
  if (/\bseat\b/.test(text)) return 'seat';
  if (text.includes('cupra')) return 'cupra';
  if (text.includes('skoda')) return 'skoda';
  if (text.includes('suzuki')) return 'suzuki';
  if (text.includes('mazda')) return 'mazda';
  if (text.includes('honda')) return 'honda';
  if (text.includes('maserati')) return 'maserati';
  if (text.includes('ferrari')) return 'ferrari';
  if (text.includes('land rover') || text.includes('range rover')) return 'landrover';
  if (/\bsmart\b/.test(text)) return 'smart';
  if (/\bmg\b/.test(text)) return 'mg';
  if (/\bbyd\b/.test(text)) return 'byd';
  if (text.includes('yamaha')) return 'yamaha';
  if (text.includes('ducati')) return 'ducati';
  if (text.includes('piaggio') || text.includes('vespa')) return 'piaggio';

  if (text.includes('telepass')) return 'telepass';
  if (text.includes('parcheggi') || text.includes('sosta')) return 'parking';
  return lowerKey || 'receipt';
}

function renderBrandSvg(key: string, svgClass: string): React.ReactNode | null {
  switch (key) {
    case 'netflix':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <path d="M6.5 3h3.2l4.6 12.1V3h3.2v18h-3.1L9.7 8.9V21H6.5V3z" />
        </svg>
      );
    case 'spotify':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path d="M4.5 9.2c5.2-1.5 10.6-1.1 15 1.1" strokeWidth="2.4" />
          <path d="M6 13.4c4.1-1.1 8.4-.8 12 .9" strokeWidth="2.1" />
          <path d="M7.5 17.3c3.1-.8 6.4-.5 9.2.8" strokeWidth="1.8" />
        </svg>
      );
    case 'prime':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 14.5c4.2 3.2 10.8 3.2 15 0" strokeWidth="2.2" />
          <path d="M16.5 14l3.5.3-1.2 3.2" strokeWidth="2.2" />
          <circle cx="12" cy="8.5" r="2.6" strokeWidth="2" />
        </svg>
      );
    case 'youtube':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <rect x="3" y="6" width="18" height="12" rx="4" />
          <path d="M10.2 9.5l5 2.5-5 2.5v-5z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'disney':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
          <path d="M4.5 13.5c2.2-5.5 8-8 13-5.2" strokeWidth="1.9" />
          <text x="5.5" y="18.2" fill="currentColor" stroke="none" fontSize="9.5" fontWeight="700" fontFamily="Outfit, sans-serif">
            D+
          </text>
        </svg>
      );
    case 'dazn':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" aria-hidden="true">
          <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
          <text x="12" y="15.3" textAnchor="middle" fill="currentColor" stroke="none" fontSize="8.5" fontWeight="700" fontFamily="Outfit, sans-serif">
            DZ
          </text>
        </svg>
      );
    case 'sky':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.8" textAnchor="middle" fontSize="11" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.5">
            sky
          </text>
        </svg>
      );
    case 'microsoft':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <rect x="4" y="4" width="7.2" height="7.2" rx="1" />
          <rect x="12.8" y="4" width="7.2" height="7.2" rx="1" />
          <rect x="4" y="12.8" width="7.2" height="7.2" rx="1" />
          <rect x="12.8" y="12.8" width="7.2" height="7.2" rx="1" />
        </svg>
      );
    case 'google_one':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          <path d="M12 6.5v11" />
          <path d="M8.5 9.8L12 6.5" />
          <circle cx="12" cy="12" r="8.2" strokeWidth="1.6" opacity="0.65" />
        </svg>
      );
    case 'icloud':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M7 17h10a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 8.4 3.8 3.8 0 0 0 7 17z" />
        </svg>
      );
    case 'nen':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.4" textAnchor="middle" fontSize="9.4" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.3">
            NeN
          </text>
        </svg>
      );
    case 'enel':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="7.8" />
          <path d="M12.8 7.5L9.4 12.6h3.2L11.2 16.5l3.6-5h-3.1z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'plenitude':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none" />
          <path d="M12 3.8v2.7M12 17.5v2.7M3.8 12h2.7M17.5 12h2.7M6.2 6.2l1.9 1.9M15.9 15.9l1.9 1.9M17.8 6.2l-1.9 1.9M8.1 15.9l-1.9 1.9" />
        </svg>
      );
    case 'octopus':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="10" r="4.8" />
          <path d="M6.5 18c1.2-2.2 2.4-2.8 3.2-3.2M12 14.8V19M17.5 18c-1.2-2.2-2.4-2.8-3.2-3.2" />
        </svg>
      );
    case 'a2a':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.4" textAnchor="middle" fontSize="9.8" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.4">
            a2a
          </text>
        </svg>
      );
    case 'sorgenia':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
          <path d="M16 7.5c-1.2-1.4-6.8-2-7.3 1.4-.4 2.5 2.4 2.7 4 3.2 2 .6 3.5 1.4 3 3.8-.5 3.1-6.2 2.7-7.7 1" />
        </svg>
      );
    case 'edison':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 4a5.5 5.5 0 0 0-3.2 10c.7.6 1 1.4 1.1 2.2h4.2c.1-.8.4-1.6 1.1-2.2A5.5 5.5 0 0 0 12 4z" />
          <path d="M9.8 19.2h4.4" />
        </svg>
      );
    case 'iliad':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.4" textAnchor="middle" fontSize="9.8" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.5">
            iliad
          </text>
        </svg>
      );
    case 'tim':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <rect x="4" y="6.2" width="16" height="1.7" rx="0.85" />
          <text x="12" y="16.8" textAnchor="middle" fontSize="8.8" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="0.3">
            TIM
          </text>
        </svg>
      );
    case 'vodafone':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="8" />
          <path d="M12.3 7.6a3.5 3.5 0 0 0-3.2 3.8c0 2.3 1.7 4 3.7 4a3.1 3.1 0 0 0 2.8-2.6c-1.8.2-2.7-.8-2.5-2.1.1-.8.8-1.4 1.6-1.4-.4-1.1-1.3-1.7-2.4-1.7z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'fastweb':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.5" textAnchor="middle" fontSize="9.5" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.4">
            FW
          </text>
        </svg>
      );
    case 'windtre':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.6" textAnchor="middle" fontSize="9.6" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.4">
            W3
          </text>
        </svg>
      );
    case 'ho':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.6" textAnchor="middle" fontSize="11.2" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.4">
            ho.
          </text>
        </svg>
      );
    case 'eolo':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
          <path d="M8.5 8.5a5 5 0 0 1 7 0M5.8 5.8a8.8 8.8 0 0 1 12.4 0M8.5 15.5a5 5 0 0 0 7 0" />
        </svg>
      );
    case 'revolut':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <path d="M7 4h6.3c3.1 0 5.2 1.8 5.2 4.6 0 2.2-1.2 3.8-3.3 4.4L18.8 20h-3.4l-3.3-6.5H10V20H7V4zm3 6.8h3.1c1.5 0 2.4-.8 2.4-2.1 0-1.3-.9-2-2.4-2H10v4.1z" />
        </svg>
      );
    case 'n26':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M5 4.8h14M5 19.2h14" strokeLinecap="round" />
          <text x="12" y="15.3" textAnchor="middle" fill="currentColor" stroke="none" fontSize="9.2" fontWeight="700" fontFamily="Outfit, sans-serif">
            N26
          </text>
        </svg>
      );
    case 'unicredit':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8" />
          <path d="M12.5 7.5V16.5M10 9.5l2.5-2" />
        </svg>
      );
    case 'intesa':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4.5 19h15" />
          <path d="M6.5 19v-7a5.5 5.5 0 0 1 11 0v7" />
          <path d="M10 19v-5.5M14 19v-5.5" />
          <path d="M9.5 10.5h5" />
        </svg>
      );
    case 'fineco':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <path d="M7 4.5h10v3h-6.8v3.2h5.8v2.9h-5.8V20H7V4.5z" />
        </svg>
      );
    case 'hype':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <path d="M6.5 4.5h3v5.9h5V4.5h3v15h-3v-6.2h-5v6.2h-3v-15z" />
        </svg>
      );
    case 'amex':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
          <text x="12" y="14.5" textAnchor="middle" fill="currentColor" stroke="none" fontSize="6.5" fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="0.2">
            AMEX
          </text>
        </svg>
      );
    case 'findomestic':
    case 'compass':
    case 'bbva':
    case 'ing':
    case 'poste':
    case 'nexi':
    case 'telepass': {
      const labelMap: Record<string, string> = {
        findomestic: 'FD',
        compass: 'CP',
        bbva: 'BBVA',
        ing: 'ING',
        poste: 'PT',
        nexi: 'nexi',
        telepass: 'T',
      };
      const label = labelMap[key];
      const fontSize = label.length >= 4 ? '6.9' : label.length === 3 ? '8.4' : '11';
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="currentColor" aria-hidden="true">
          <text x="12" y="15.5" textAnchor="middle" fontSize={fontSize} fontWeight="700" fontFamily="Outfit, sans-serif" letterSpacing="-0.3">
            {label}
          </text>
        </svg>
      );
    }
    case 'paypal':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 19l1.2-7.5h4.2c2.5 0 4.1-1.3 4.4-3.4.3-2.2-1.1-3.6-3.7-3.6H8.6L6.5 19H8z" />
        </svg>
      );
    case 'satispay':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16.2 7.5a5 5 0 0 0-7.2 0c-1.8 1.9-1.2 4.1 1.4 4.8l3.2.9c2.6.7 3.2 2.9 1.4 4.8a5 5 0 0 1-7.2 0" />
        </svg>
      );
    case 'deutsche':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="1.5" />
          <path d="M7.5 16.5L16.5 7.5" strokeWidth="2.4" />
        </svg>
      );
    case 'bmw':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="8.2" />
          <circle cx="12" cy="12" r="5" />
          <path d="M12 7v5h5A5 5 0 0 0 12 7zM12 17v-5H7a5 5 0 0 0 5 5z" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'parking':
      return (
        <svg viewBox="0 0 24 24" className={svgClass} fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <rect x="4" y="4" width="16" height="16" rx="4" />
          <path d="M9.5 16.5V7.5h3.6a2.6 2.6 0 0 1 0 5.2H9.5" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" />
        </svg>
      );
    default:
      return null;
  }
}

const BRAND_DOMAINS: Record<string, string> = {
  netflix: 'netflix.com',
  spotify: 'spotify.com',
  prime: 'primevideo.com',
  disney: 'disneyplus.com',
  youtube: 'youtube.com',
  dazn: 'dazn.com',
  sky: 'sky.it',
  icloud: 'icloud.com',
  google_one: 'one.google.com',
  microsoft: 'microsoft.com',
  nen: 'nen.it',
  enel: 'enel.it',
  plenitude: 'eniplenitude.com',
  octopus: 'octopusenergy.it',
  a2a: 'a2aenergia.eu',
  sorgenia: 'sorgenia.it',
  edison: 'edisonenergia.it',
  iliad: 'iliad.it',
  tim: 'tim.it',
  vodafone: 'vodafone.it',
  fastweb: 'fastweb.it',
  windtre: 'windtre.it',
  ho: 'ho-mobile.it',
  eolo: 'eolo.it',
  intesa: 'intesasanpaolo.com',
  deutsche: 'db.com',
  bmw: 'bmw.it',
  unicredit: 'unicredit.it',
  fineco: 'finecobank.com',
  revolut: 'revolut.com',
  n26: 'n26.com',
  hype: 'hype.it',
  amex: 'americanexpress.com',
  findomestic: 'findomestic.it',
  compass: 'compass.it',
  bbva: 'bbva.it',
  ing: 'ing.it',
  poste: 'poste.it',
  nexi: 'nexi.it',
  paypal: 'paypal.com',
  satispay: 'satispay.com',
  telepass: 'telepass.com',
};

const FULL_BLEED_LOGOS = new Set(['amex', 'telepass', 'reg_lombardia']);

const LOCAL_LOGO_KEYS = [
  // Existing
  'amex', 'telepass', 'icloud',
  // Banche & Finanza
  'intesa', 'unicredit', 'fineco', 'revolut', 'n26', 'hype', 'findomestic', 'compass',
  'bbva', 'ing', 'poste', 'nexi', 'deutsche', 'paypal', 'satispay', 'bper', 'bpm', 'mps',
  'bnl', 'mediolanum', 'credem', 'fideuram', 'widiba', 'sella', 'illimity', 'chebanca',
  'creditagricole', 'banca_pop_sondrio',
  // Regioni Italiane (Bollo)
  'reg_abruzzo', 'reg_basilicata', 'reg_calabria', 'reg_campania', 'reg_emiliaromagna',
  'reg_fvg', 'reg_lazio', 'reg_liguria', 'reg_lombardia', 'reg_marche', 'reg_molise',
  'reg_piemonte', 'reg_puglia', 'reg_sardegna', 'reg_sicilia', 'reg_toscana',
  'reg_trentino', 'reg_umbria', 'reg_valledaosta', 'reg_veneto',
  // Case Automobilistiche & Moto
  'bmw', 'mercedes', 'audi', 'volkswagen', 'porsche', 'fiat', 'alfa', 'lancia', 'jeep',
  'tesla', 'toyota', 'peugeot', 'renault', 'citroen', 'opel', 'ford', 'nissan', 'hyundai',
  'kia', 'volvo', 'mini', 'dacia', 'seat', 'cupra', 'skoda', 'suzuki', 'mazda', 'honda',
  'maserati', 'ferrari', 'landrover', 'smart', 'mg', 'byd', 'yamaha', 'ducati', 'piaggio',
  // Assicurazioni & ACI
  'unipol', 'generali', 'allianz', 'allianzdirect', 'axa', 'zurich', 'prima', 'conte',
  'genertel', 'linear', 'sara', 'reale', 'vittoria', 'cattolica', 'quixa', 'verti', 'aci',
];

const LOCAL_LOGOS: Record<string, { src: string; fullBleed: boolean }> = LOCAL_LOGO_KEYS.reduce(
  (acc, key) => {
    acc[key] = { src: `/logos/${key}.png`, fullBleed: FULL_BLEED_LOGOS.has(key) };
    return acc;
  },
  {} as Record<string, { src: string; fullBleed: boolean }>
);

function renderNetworkBadge(key: string, boxDim: string): React.ReactNode | null {
  switch (key) {
    case 'visa':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 48 20" className="w-full h-auto" aria-hidden="true">
            <text
              x="24"
              y="15.2"
              textAnchor="middle"
              fill="#1A1F71"
              fontSize="15.5"
              fontWeight="900"
              fontStyle="italic"
              fontFamily="Outfit, system-ui, sans-serif"
              letterSpacing="-0.5"
            >
              VISA
            </text>
          </svg>
        </div>
      );
    case 'mastercard':
      return (
        <div
          className={`${boxDim} bg-[#14171D] flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.15)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 36 24" className="w-full h-auto" aria-hidden="true">
            <circle cx="13.5" cy="12" r="8.2" fill="#EB001B" />
            <circle cx="22.5" cy="12" r="8.2" fill="#F79E1B" fillOpacity="0.92" />
            <path d="M18 5.8a8.2 8.2 0 0 0 0 12.4 8.2 8.2 0 0 0 0-12.4z" fill="#FF5F00" />
          </svg>
        </div>
      );
    case 'maestro':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 36 24" className="w-full h-auto" aria-hidden="true">
            <circle cx="13.5" cy="12" r="8.2" fill="#EB001B" />
            <circle cx="22.5" cy="12" r="8.2" fill="#0099DF" fillOpacity="0.92" />
            <path d="M18 5.8a8.2 8.2 0 0 0 0 12.4 8.2 8.2 0 0 0 0-12.4z" fill="#6C6BBD" />
          </svg>
        </div>
      );
    case 'bancomat':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 40 24" className="w-full h-auto" aria-hidden="true">
            <rect x="2" y="4" width="36" height="16" rx="3" fill="#0B3E78" />
            <rect x="2" y="4" width="12" height="16" rx="3" fill="#00A8E0" />
            <text
              x="25.5"
              y="14.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="7.4"
              fontWeight="800"
              fontFamily="Outfit, system-ui, sans-serif"
              letterSpacing="0.2"
            >
              BMAT
            </text>
            <text
              x="8"
              y="14.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="6.8"
              fontWeight="800"
              fontFamily="Outfit, system-ui, sans-serif"
            >
              PB
            </text>
          </svg>
        </div>
      );
    case 'vpay':
      return (
        <div
          className={`${boxDim} bg-[#0E4C92] flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.15)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 42 22" className="w-full h-auto" aria-hidden="true">
            <text
              x="21"
              y="14.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10.2"
              fontWeight="900"
              fontStyle="italic"
              fontFamily="Outfit, system-ui, sans-serif"
              letterSpacing="0.3"
            >
              VPAY
            </text>
            <rect x="7" y="16.5" width="28" height="2" rx="1" fill="#F7B600" />
          </svg>
        </div>
      );
    case 'discover':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 42 20" className="w-full h-auto" aria-hidden="true">
            <text
              x="16.5"
              y="13.5"
              textAnchor="middle"
              fill="#1F2328"
              fontSize="7.4"
              fontWeight="900"
              fontFamily="Outfit, system-ui, sans-serif"
              letterSpacing="0.2"
            >
              DISC
            </text>
            <circle cx="30" cy="10.5" r="4.2" fill="#FF6000" />
            <text
              x="37.2"
              y="13.5"
              textAnchor="middle"
              fill="#1F2328"
              fontSize="7.4"
              fontWeight="900"
              fontFamily="Outfit, system-ui, sans-serif"
            >
              R
            </text>
          </svg>
        </div>
      );
    case 'diners':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 36 24" className="w-full h-auto" aria-hidden="true">
            <rect x="4" y="3" width="28" height="18" rx="9" fill="#0079BE" />
            <circle cx="14.5" cy="12" r="6.8" fill="#FFFFFF" />
            <path d="M12.5 7.4v9.2a5.2 5.2 0 0 1 0-9.2zM16.5 7.4a5.2 5.2 0 0 1 0 9.2V7.4z" fill="#0079BE" />
          </svg>
        </div>
      );
    case 'jcb':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 38 24" className="w-full h-auto" aria-hidden="true">
            <rect x="3" y="3" width="10" height="18" rx="2.5" fill="#0B4EA2" />
            <rect x="14" y="3" width="10" height="18" rx="2.5" fill="#D71920" />
            <rect x="25" y="3" width="10" height="18" rx="2.5" fill="#007A3D" />
            <text x="8" y="15.2" textAnchor="middle" fill="#FFFFFF" fontSize="9.2" fontWeight="900" fontFamily="Outfit, sans-serif">
              J
            </text>
            <text x="19" y="15.2" textAnchor="middle" fill="#FFFFFF" fontSize="9.2" fontWeight="900" fontFamily="Outfit, sans-serif">
              C
            </text>
            <text x="30" y="15.2" textAnchor="middle" fill="#FFFFFF" fontSize="9.2" fontWeight="900" fontFamily="Outfit, sans-serif">
              B
            </text>
          </svg>
        </div>
      );
    case 'unionpay':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 40 24" className="w-full h-auto" aria-hidden="true">
            <polygon points="8,3 19,3 15,21 4,21" fill="#E21836" />
            <polygon points="18,3 28,3 24,21 14,21" fill="#00447C" />
            <polygon points="27,3 36,3 32,21 23,21" fill="#007B84" />
            <text
              x="20"
              y="14.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="7.4"
              fontWeight="900"
              fontFamily="Outfit, sans-serif"
            >
              UPay
            </text>
          </svg>
        </div>
      );
    case 'applepay':
      return (
        <div
          className={`${boxDim} bg-[#111317] flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.18)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 42 20" className="w-full h-auto" aria-hidden="true">
            <path d="M12.6 5.6c.5-.6.9-1.5.8-2.3-.7 0-1.6.5-2.1 1.1-.5.5-.9 1.4-.8 2.2.8.1 1.6-.4 2.1-1zM13.4 6.9c-1.2-.1-2.2.7-2.8.7s-1.4-.6-2.4-.6c-1.2 0-2.4.7-3 1.8-1.3 2.2-.3 5.5.9 7.3.6.9 1.3 1.9 2.3 1.8.9 0 1.3-.6 2.4-.6s1.4.6 2.4.6c1 0 1.6-.9 2.2-1.8.7-1 1-2 1-2.1 0 0-1.9-.7-1.9-2.9 0-1.8 1.5-2.7 1.6-2.7-.9-1.3-2.2-1.5-2.7-1.5z" fill="#FFFFFF" transform="translate(2,0) scale(0.75)" />
            <text
              x="26.5"
              y="13.5"
              textAnchor="middle"
              fill="#FFFFFF"
              fontSize="10"
              fontWeight="700"
              fontFamily="Outfit, system-ui, sans-serif"
            >
              Pay
            </text>
          </svg>
        </div>
      );
    case 'googlepay':
      return (
        <div
          className={`${boxDim} bg-white flex items-center justify-center shrink-0 select-none shadow-[0_1px_2px_rgba(0,0,0,0.12)] overflow-hidden px-0.5`}
          aria-hidden="true"
        >
          <svg viewBox="0 0 42 20" className="w-full h-auto" aria-hidden="true">
            <text
              x="12"
              y="14.2"
              textAnchor="middle"
              fill="#4285F4"
              fontSize="12"
              fontWeight="900"
              fontFamily="Outfit, system-ui, sans-serif"
            >
              G
            </text>
            <text
              x="27.5"
              y="13.8"
              textAnchor="middle"
              fill="#3C4043"
              fontSize="10"
              fontWeight="700"
              fontFamily="Outfit, system-ui, sans-serif"
            >
              Pay
            </text>
          </svg>
        </div>
      );
    default:
      return null;
  }
}

export const PAYMENT_NETWORK_KEYS = new Set([
  'visa',
  'mastercard',
  'maestro',
  'bancomat',
  'vpay',
  'discover',
  'diners',
  'jcb',
  'unionpay',
  'applepay',
  'googlepay',
]);

export const PaymentNetworkLogo: React.FC<{ networkKey: string; size?: 'sm' | 'md' }> = ({
  networkKey,
  size = 'sm',
}) => {
  const key = networkKey.toLowerCase();
  if (key === 'amex') {
    return (
      <img
        src="/logos/amex.png"
        alt="American Express"
        className={`${size === 'sm' ? 'w-7 h-7' : 'w-9 h-9'} rounded-md object-cover shrink-0`}
      />
    );
  }
  if (key === 'paypal') {
    return (
      <img
        src="/logos/paypal.png"
        alt="PayPal"
        className={`${size === 'sm' ? 'w-7 h-7' : 'w-9 h-9'} rounded-md object-contain bg-white p-0.5 shrink-0`}
      />
    );
  }
  const boxDim = size === 'sm' ? 'w-7 h-7 rounded-md' : 'w-9 h-9 rounded-lg';
  return renderNetworkBadge(key, boxDim);
};

function resolveLogoDomain(key: string, logoDomain?: string): string | null {
  if (logoDomain && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(logoDomain.trim())) {
    return logoDomain.trim().toLowerCase();
  }
  return BRAND_DOMAINS[key] || null;
}

export const ProviderBadge: React.FC<ProviderBadgeProps> = ({
  iconKey,
  name,
  category,
  provider,
  logoDomain,
  size = 'md',
  surface = 'bare',
}) => {
  const key = normalizeBrandKey(iconKey, provider, name);
  const localLogo = LOCAL_LOGOS[key] || null;
  const domain = localLogo ? null : resolveLogoDomain(key, logoDomain);
  const [logoStatus, setLogoStatus] = useState<'loading' | 'ready' | 'error'>(
    domain ? 'loading' : 'error'
  );

  useEffect(() => {
    setLogoStatus(domain ? 'loading' : 'error');
  }, [domain]);

  const boxDim = size === 'sm' ? 'w-8 h-8 rounded-[10px]' : 'w-10 h-10 rounded-xl';
  const imgPad = size === 'sm' ? 'p-[5px]' : 'p-[6px]';
  const glyphDim = size === 'sm' ? 'w-5 h-5' : 'w-6 h-6';
  const iconDim = size === 'sm' ? 'w-[17px] h-[17px]' : 'w-5 h-5';
  const surfaceClass = surface === 'boxed' ? 'bg-white/16' : 'bg-white/14';

  const brandSvg = renderBrandSvg(key, glyphDim);

  let Icon = Receipt;
  if (key === 'home') Icon = Home;
  else if (key === 'building') Icon = Building2;
  else if (key === 'water') Icon = Droplets;
  else if (key === 'shield') Icon = Shield;
  else if (key === 'cloud') Icon = Cloud;
  else if (key === 'laptop') Icon = Laptop;
  else if (key === 'car') Icon = Car;
  else if (key === 'dumbbell') Icon = Dumbbell;
  else if (key === 'heart') Icon = HeartPulse;
  else if (key === 'card') Icon = CreditCard;
  else if (key === 'bank') Icon = Landmark;
  else if (category === 'energia') Icon = Zap;
  else if (category === 'telefonia') Icon = Smartphone;
  else if (category === 'casa') Icon = Home;
  else if (category === 'finanza') Icon = Landmark;
  else if (category === 'streaming') Icon = Tv;
  else if (category === 'software') Icon = Wifi;
  else if (category === 'auto') Icon = Car;
  else if (category === 'salute') Icon = Dumbbell;

  const networkBadge = renderNetworkBadge(key, boxDim);
  if (networkBadge) {
    return networkBadge;
  }

  if (localLogo) {
    return (
      <div
        className={`${boxDim} relative flex items-center justify-center shrink-0 select-none overflow-hidden shadow-[0_1px_2px_rgba(0,0,0,0.12)] ${
          localLogo.fullBleed ? 'bg-transparent' : `bg-white ${imgPad}`
        }`}
        aria-hidden="true"
      >
        <img
          src={localLogo.src}
          alt=""
          loading="lazy"
          decoding="async"
          className={
            localLogo.fullBleed
              ? 'w-full h-full object-cover'
              : 'w-full h-full object-contain'
          }
        />
      </div>
    );
  }

  if (domain && logoStatus !== 'error') {
    const logoUrl = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
    return (
      <div
        className={`${boxDim} relative flex items-center justify-center shrink-0 select-none overflow-hidden transition-colors ${
          logoStatus === 'ready'
            ? `bg-white shadow-[0_1px_2px_rgba(0,0,0,0.1)] ${imgPad}`
            : `${surfaceClass} text-white`
        }`}
        aria-hidden="true"
      >
        {logoStatus !== 'ready' && (brandSvg || <Icon className={iconDim} strokeWidth={1.9} />)}
        <img
          src={logoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={(e) => {
            // Reject tiny/blurry 16px fallback icons in favor of crisp vector mark
            if (e.currentTarget.naturalWidth >= 40 && e.currentTarget.naturalHeight >= 40) {
              setLogoStatus('ready');
            } else {
              setLogoStatus('error');
            }
          }}
          onError={() => setLogoStatus('error')}
          className={`w-full h-full object-contain rounded-[4px] ${
            logoStatus === 'ready' ? 'opacity-100' : 'opacity-0 absolute inset-0'
          }`}
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxDim} ${surfaceClass} text-white flex items-center justify-center shrink-0 select-none`}
      aria-hidden="true"
    >
      {brandSvg || <Icon className={iconDim} strokeWidth={1.9} />}
    </div>
  );
};

