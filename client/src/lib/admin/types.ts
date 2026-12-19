// Shapes of the admin API's answers (see server/actions).

export interface TrafficInfo {
  up: number;
  down: number;
  totalUsed: number;
  upFormatted: string;
  downFormatted: string;
  totalUsedFormatted: string;
  totalLimit: number;
  totalLimitFormatted: string;
  percentUsed: number;
}

export interface ExpiryInfo {
  type: "fixed" | "after_first_use" | "unlimited" | string;
  date?: string | null;
  isExpired?: boolean;
  remainingDays?: number;
  durationDays?: number;
  durationMs?: number;
}

/** One client on one inbound, as the panel lists it. */
export interface ClientData {
  id: string;
  /** The client's credential (UUID or password). */
  xuiId: string;
  /** The panel's record id: stays the same through renames and edits. */
  clientId: number;
  /** Our link to a customer, or null while the client has none recorded yet. */
  linkId: string | null;
  inboundId: number;
  inboundIds: number[];
  /** The client's name on the panel. */
  email: string;
  customerId?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  enable: boolean;
  flow: string;
  limitIp: number;
  limitHwid: number;
  group: string;
  lastOnline: number;
  subId: string;
  comment: string;
  reset: number;
  tgId: number;
  totalGB: number;
  expiryTime: number;
  expiry: ExpiryInfo;
  traffic: TrafficInfo;
  isOnline: boolean;
  statsEnabled: boolean;
}

export interface InboundData {
  id: number;
  remark: string;
  protocol: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- passed through to the link builder as the panel sends it
  streamSettings: any;
  port: number;
  enable: boolean;
  up: number;
  down: number;
  total: number;
  upFormatted: string;
  downFormatted: string;
  totalFormatted: string;
  clients: ClientData[];
  clientCount: number;
}

export interface ServerStatus {
  cpu: number;
  cpuCores: number;
  mem: { current: number; total: number };
  disk: { current: number; total: number };
  xray: { state: string; errorMsg: string; version: string };
  panelVersion: string;
  uptime: number;
  loads: number[];
  tcpCount: number;
  udpCount: number;
  netIO: { up: number; down: number };
  netTraffic: { sent: number; recv: number };
}

export interface Preset {
  id: string;
  name: string;
  quotaGB: number;
  days: number;
  amount: number;
  currency: string;
  isActive: boolean;
}

export interface Payment {
  id: string;
  customerId: string | null;
  customerEmail: string | null;
  customerName: string | null;
  inboundId: number;
  quotaGB: number | null;
  amountPaid: number;
  currency: string;
  paymentDate: string | null;
  status: "PAID" | "UNPAID" | "REFUNDED" | string;
  cycleStart: string | null;
  cycleEnd: string | null;
  isNewClient: boolean;
  notes: string | null;
  presetId: string | null;
  createdAt: string;
  preset?: Preset | null;
}
