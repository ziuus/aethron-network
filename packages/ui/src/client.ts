import type {
  Delivery,
  DeliveryIssue,
  AuthorizationResult,
  LoginResponse,
  NetworkSnapshot,
  ReservationResult,
} from '@sc/contracts';

export interface DemoResult {
  results?: {
    stage: string;
    transfers: [string, number, string][];
    verified: number;
    outstanding: number;
    held: boolean;
    donorsProtected: boolean;
  }[];
  accepted?: number;
  now?:string;running?:boolean;reset?: boolean;
}
export interface UiClient {
  manifest(input: unknown): Promise<{ locations: number; shipments: number; requirements: number }>;
  switchEnvironment():Promise<{mode:'live'|'simulation';origin:string}>;
  authOptions(): Promise<{ demo: boolean;mode:'live'|'simulation';paired:boolean }>;
  delivery(): Promise<{ deliveries: Delivery[]; now: string }>;
  report(shipmentId: string, issue: DeliveryIssue): Promise<{ recorded: true }>;
  scenario(name: string): Promise<DemoResult>;
  audit(): Promise<{
    entries: { at: string; actor: string; subject: string; action: string; detail?: { issue?: string } }[];
  }>;
  login(email: string, password: string): Promise<LoginResponse>;
  snapshot(): Promise<NetworkSnapshot>;
  cycle(): Promise<unknown>;
  validate(planId: string): Promise<{ validation?: { passed: boolean; violations?: { code: string }[] } }>;
  reserve(planId: string): Promise<{ reservation: ReservationResult }>;
  authorize(planId: string): Promise<{ authorization: AuthorizationResult }>;
  dispatch(planId: string): Promise<{ intents: unknown[] }>;
  execute(planId: string, options?: { partialQty?: number }): Promise<unknown>;
  acknowledge(incidentId: string): Promise<unknown>;
}

export type PlanAction = 'validate' | 'reserve' | 'authorize' | 'dispatch' | 'execute';

export function createHttpClient(baseUrl: string, getToken: () => string | undefined): UiClient {
  const call = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
    const token = getToken();
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
    const text = await response.text();
    const body = text ? JSON.parse(text) : undefined;
    if (!response.ok) throw new Error((body as { error?: string })?.error ?? `HTTP ${response.status}`);
    return body as T;
  };
  const post = <T>(path: string, payload?: unknown) =>
    call<T>(path, { method: 'POST', body: JSON.stringify(payload ?? {}) });
  return {
    manifest: (input) => post('/api/manifest', input),
    switchEnvironment:()=>post('/api/environment/switch'),
    authOptions: () => call('/api/auth/options'),
    delivery: () => call('/api/delivery'),
    report: (shipmentId, issue) => post('/api/delivery/issues', { shipmentId, issue }),
    scenario: (name) => post<DemoResult>('/api/simulator/' + name),
    audit: () => call('/api/audit'),
    login: (email, password) => post<LoginResponse>('/api/auth/login', { email, password }),
    snapshot: () => call<NetworkSnapshot>('/api/dashboard'),
    cycle: () => post('/api/plans/_/replan'),
    validate: (planId) => post(`/api/plans/${planId}/validate`),
    reserve: (planId) => post(`/api/plans/${planId}/reserve`),
    authorize: (planId) => post(`/api/plans/${planId}/authorize`),
    dispatch: (planId) => post(`/api/plans/${planId}/dispatch`),
    execute: (planId, options = {}) => post(`/api/plans/${planId}/execute`, options),
    acknowledge: (incidentId) => post(`/api/alerts/${incidentId}/ack`),
  };
}
