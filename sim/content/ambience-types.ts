export interface ZoneGrade {
  readonly exposure: number;
  readonly contrast: number;
  readonly saturation: number;
  readonly warmSaturation: number;
  readonly shadowTint: string;
  readonly shadowAmount: number;
  readonly highlightTint: string;
  readonly highlightAmount: number;
  readonly balance: number;
}

export interface ZoneHaze {
  readonly color: string;
  readonly density: number;
  readonly height: number;
  readonly depth: number;
  readonly glow: number;
  readonly drift: number;
  readonly scale: number;
  readonly clear: number;
  readonly lit: number;
}

export interface ZoneAmbience {
  readonly background: string;
  readonly abyss: string;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly skyColor: string;
  readonly groundColor: string;
  readonly skyIntensity: number;
  readonly keyColor: string;
  readonly keyIntensity: number;
  readonly grade: ZoneGrade;
  readonly haze: ZoneHaze;
}
