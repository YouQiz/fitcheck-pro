export interface TelemetryPoint {
  tMs: number;
  primaryValue: number;
  secondaryValue?: number;
  phaseId: string;
  hasError: boolean;
}

export interface RepTelemetry {
  repIndex: number;
  isStandard: boolean;
  minMetric: number;
  maxMetric: number;
  eccentricMs: number;
  concentricMs: number;
  durationMs: number;
  stabilityJitterDeg: number;
  symmetryScore: number;
  failedCheckIds: string[];
  failedTags: string[];
  points: TelemetryPoint[];
}

export interface RadarScores {
  depth: number;      // 动作幅度 / 深度达标
  stability: number;  // 核心与关节稳定性
  symmetry: number;   // 左右对称与体态均衡
  tempo: number;      // 离心/向心节奏控制
  accuracy: number;   // 标准动作达标率
  overall: number;    // 综合评分 (0-100)
}
