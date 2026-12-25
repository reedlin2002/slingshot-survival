/** 五間的場景：每一間換一條街、一組霓虹。店名都是編的。 */
export interface Theme {
  name: string;
  /** 街上兩側的直式招牌：字和顏色 */
  signs: [string, string][];
  /** 安全屋旁邊那塊大招牌 */
  board: [string, string];
  /** 漆在路面上的大字 */
  road: string;
  kind: 'arcade' | 'market' | 'garage' | 'temple' | 'bridge';
  /** 主光、暗部、邊緣光、霧（線性 RGB） */
  key: [number, number, number];
  shade: [number, number, number];
  rim: [number, number, number];
  fog: [number, number, number];
  /** 牆面顏色 */
  walls: number[];
  /** 場邊燈條的顏色 */
  strip: number;
  /** 後製調色：暗部和亮部往哪個顏色偏 */
  low: [number, number, number];
  high: [number, number, number];
}

const PINK = '#ff3f9e';
const CYAN = '#29e3ff';
const AMBER = '#ffb22e';
const GREEN = '#4dffa1';
const RED = '#ff3b4a';
const VIOLET = '#a56bff';
const WHITE = '#e8f0ff';

export const THEMES: Theme[] = [
  {
    name: '老街騎樓',
    signs: [['阿春豆漿', AMBER], ['銀河網咖', CYAN], ['好運彩券', PINK], ['旅社', VIOLET], ['不睡藥局', GREEN], ['理髮廳', CYAN], ['金來當鋪', RED], ['卡拉永遠', PINK]],
    board: ['通宵鍋貼', AMBER],
    road: '慢',
    kind: 'arcade',
    key: [0.62, 0.7, 1.12],
    shade: [0.17, 0.12, 0.36],
    rim: [0.55, 0.95, 2.1],
    fog: [0.045, 0.02, 0.11],
    walls: [0x5a4a7c, 0x6e4a70, 0x4a5580],
    strip: 0xff3f9e,
    low: [0.02, 0.0, 0.075],
    high: [1.05, 0.98, 1.0],
  },
  {
    name: '夜市口',
    signs: [['鹽酥雞', AMBER], ['臭豆腐', GREEN], ['射氣球', PINK], ['烤玉米', RED], ['冬瓜茶', CYAN], ['彈珠台', VIOLET], ['滷味', AMBER], ['雞蛋糕', PINK]],
    board: ['越晚越旺', RED],
    road: '停',
    kind: 'market',
    key: [0.6, 0.62, 0.95],
    shade: [0.24, 0.11, 0.26],
    rim: [1.9, 0.95, 0.45],
    fog: [0.085, 0.028, 0.06],
    walls: [0x7a4a52, 0x6a5068, 0x80584a],
    strip: 0xffb22e,
    low: [0.05, 0.0, 0.04],
    high: [1.08, 0.99, 0.92],
  },
  {
    name: '機車街',
    signs: [['機車行', GREEN], ['補胎', WHITE], ['洗車', CYAN], ['五金', AMBER], ['改排氣', RED], ['安全帽', GREEN], ['電瓶', CYAN], ['輪胎', WHITE]],
    board: ['黑手之家', GREEN],
    road: '讓',
    kind: 'garage',
    key: [0.6, 0.78, 0.98],
    shade: [0.08, 0.17, 0.28],
    rim: [0.5, 1.9, 1.25],
    fog: [0.012, 0.055, 0.07],
    walls: [0x3f5f70, 0x4a5a78, 0x39685f],
    strip: 0x4dffa1,
    low: [0.0, 0.03, 0.055],
    high: [0.97, 1.04, 0.98],
  },
  {
    name: '廟口',
    signs: [['平安', RED], ['光明燈', AMBER], ['收驚', PINK], ['算命', VIOLET], ['金紙', AMBER], ['麵線', RED], ['豆花', WHITE], ['青草茶', GREEN]],
    board: ['有求必應', AMBER],
    road: '慢',
    kind: 'temple',
    key: [0.66, 0.6, 0.95],
    shade: [0.26, 0.07, 0.17],
    rim: [2.1, 0.7, 0.4],
    fog: [0.1, 0.018, 0.03],
    walls: [0x7c3a44, 0x7a4636, 0x5e3a5c],
    strip: 0xff3b4a,
    low: [0.055, 0.0, 0.025],
    high: [1.1, 0.98, 0.9],
  },
  {
    name: '高架橋下',
    signs: [['危險', RED], ['封鎖', AMBER], ['撤離', RED], ['限高', AMBER], ['施工', AMBER], ['勿近', RED], ['檢疫', CYAN], ['停電', WHITE]],
    board: ['最後一站', CYAN],
    road: '危',
    kind: 'bridge',
    key: [0.55, 0.72, 1.2],
    shade: [0.1, 0.12, 0.34],
    rim: [2.2, 0.45, 0.5],
    fog: [0.03, 0.03, 0.1],
    walls: [0x4a5270, 0x566080, 0x3e4664],
    strip: 0xff3b4a,
    low: [0.01, 0.01, 0.085],
    high: [1.02, 0.98, 1.04],
  },
];

export function themeOf(room: number): Theme {
  return THEMES[Math.max(0, Math.min(THEMES.length - 1, room - 1))]!;
}
