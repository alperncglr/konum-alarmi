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
};

export type RingingState = {
  alarmId: string;
  alarmName: string;
  startedAt: number;
};
