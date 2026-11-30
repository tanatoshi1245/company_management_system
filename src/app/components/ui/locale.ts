import { byLang } from '../../../shared/i18n/lang';

/** 共通 UI 部品（Help・Modal）が自分で持つ文言（日本語 / 英語）。使い方: 描画の中で `tUi().close` */
const ja = {
  /** 「?」ボタンの既定の読み上げ名 */
  help: '説明',
  close: '閉じる',
};

const en: typeof ja = {
  help: 'More info',
  close: 'Close',
};

export const t = () => byLang(ja, en);
