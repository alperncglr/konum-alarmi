import type { ViewInstance } from 'react-native';

/** Tanıtım turunda sırayla aydınlanan yerler. */
export type TourStep =
  | 'ticket'
  | 'toggle'
  | 'swipe'
  | 'test'
  | 'new'
  | 'search'
  | 'map'
  | 'name'
  | 'distance'
  | 'save';

type Spot = {
  title: string;
  text: string;
  /** Aydınlanan alanın öğenin dışına taşması ve köşe yarıçapı. */
  pad: number;
  radius: number;
  /** Öğenin ortasında bu çapta bir daire aydınlanır. */
  round?: number;
};

export const SPOTS: Record<TourStep, Spot> = {
  ticket: {
    title: 'Aktif biletin',
    text: 'Otobüs sen yaklaştıkça ilerler, kalan yol da azalır.',
    pad: 6,
    radius: 20,
  },
  toggle: {
    title: 'Aç, kapat',
    text: 'Kapalı biletin alarmı çalmaz. İstediğin zaman yeniden açarsın.',
    pad: 8,
    radius: 24,
  },
  swipe: {
    title: 'Yıldızla ya da sil',
    text: 'Bileti sağa kaydır ya da ••• düğmesine bas. Düzenleme de ••• içinde.',
    pad: 6,
    radius: 20,
  },
  test: {
    title: 'Sesi dinle',
    text: 'Alarmın nasıl çalacağını yola çıkmadan buradan dene.',
    pad: 6,
    radius: 16,
  },
  new: {
    title: 'Yeni bilet',
    text: 'Uyanmak istediğin yer için buradan bilet kes. Şimdi o sayfaya geçiyoruz.',
    pad: 6,
    radius: 20,
  },
  search: { title: 'Önce yeri ara', text: 'Durağın, semtin ya da adresin adını yaz.', pad: 6, radius: 16 },
  map: {
    title: 'Ya da haritadan seç',
    text: 'Haritayı sürükle, gideceğin yere dokun. İğneyi de sürükleyebilirsin.',
    pad: 0,
    radius: 0,
    round: 180,
  },
  name: {
    title: 'Yerin adını değiştir',
    text: 'Seçtiğin yerin adına dokun, istediğin adı yaz. Bilette o ad görünür.',
    pad: 6,
    radius: 16,
  },
  distance: {
    title: 'Alarm çalma mesafesi',
    text: 'Mesafeyi seç. Haritadaki daireye girince alarm çalar.',
    pad: 8,
    radius: 16,
  },
  save: { title: 'Bileti kes', text: 'Biletin listeye eklenir ve takip başlar.', pad: 6, radius: 16 },
};

/** Kapalı bilette otobüs görünmez. */
export const CLOSED_TICKET = {
  title: 'Biletin',
  text: 'Açınca kalan yol ve sen yaklaştıkça ilerleyen otobüs görünür.',
};

const LIST: TourStep[] = ['ticket', 'toggle', 'swipe', 'test', 'new'];
const MAP: TourStep[] = ['search', 'map', 'name', 'distance', 'save'];
export const onMap = (step: TourStep) => MAP.includes(step);

/** Hiç bilet yoksa biletle ilgili adımlar atlanır. */
export const tourSteps = (hasTicket: boolean) => [...(hasTicket ? LIST : LIST.slice(3)), ...MAP];

/** Ad adımında örnek yerin aldığı yeni ad. */
export const SAMPLE_NAME = 'Ev';

/** Turda haritada gösterilen örnek yer; kaydedilmez. */
export const SAMPLE = { name: 'Kadıköy İskelesi', latitude: 40.9925, longitude: 29.0232, radius: 500 };

/** Aydınlanan öğeler, ekrandaki yerleri ölçülebilsin diye kendilerini buraya yazar. */
export const spots = new Map<TourStep, ViewInstance>();
