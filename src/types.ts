export type Alarm = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  /** metre */
  radius: number;
  /** Takip ediliyor mu? Alarm çaldıktan sonra otomatik kapanır. */
  active: boolean;
  createdAt: number;
  /** Eski kayıtlarda yok. */
  starred?: boolean;
};

export type RingingState = {
  alarmId: string;
  alarmName: string;
  /** metre; test alarmında ve eski kayıtlarda yok ya da 0 */
  radius?: number;
  startedAt: number;
};
