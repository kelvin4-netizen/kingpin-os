export type Battery = { percent: number; charging: boolean };
export interface Adapter {
  storageRoot(): string;
  battery(): Promise<Battery | null>;
  gateway(): Promise<string | null>;
}

