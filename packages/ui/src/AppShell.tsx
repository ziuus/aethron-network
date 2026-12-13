import { DeliveryScreen } from './screens/DeliveryScreen';
import { NetworkScreen } from './screens/NetworkScreen';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import type { LoginResponse, NetworkSnapshot, RecoveryPlan } from '@sc/contracts';
import type { PlanAction } from './client';
import { createHttpClient, type UiClient } from './client';
import { Brand, Button, Row, T } from './components';
import { colors, space } from './theme';
import { SimulationScreen } from './screens/SimulationScreen';
import { InventoryScreen } from './screens/InventoryScreen';
import { OverviewScreen } from './screens/OverviewScreen';
import { RequirementsScreen } from './screens/RequirementsScreen';
import { PlansScreen } from './screens/PlansScreen';
import { ShipmentsScreen } from './screens/ShipmentsScreen';
import { AlertsScreen } from './screens/AlertsScreen';
import { LoginScreen, type LoginScreenProps } from './screens/LoginScreen';

export type Tab =
  'studio' | 'overview' | 'requirements' | 'plans' | 'shipments' | 'alerts' | 'inventory' | 'simulation';

/**
 * Context handed to platform-specific screen implementations. The shared React
 * Native screens remain the native fallback; the web shell can supply richer
 * DOM screens for the same tab and the same authoritative snapshot.
 */
export interface ScreenContext {
  role: LoginResponse['user']['role'];
  permissions: readonly string[];
  snapshot: NetworkSnapshot;
  client: UiClient;
  tab: Tab;
  busy: boolean;
  busyPlanId?: string;
  busyIncidentId?: string;
  focusPlanId?: string;
  replan: () => void;
  openPlan: (id: string) => void;
  openTab: (tab: Tab) => void;
  planAction: (planId: string, action: PlanAction) => void;
  acknowledge: (incidentId: string) => void;
  notify: (message: string) => void;
  refresh: () => Promise<void>;
}

export type ScreenSlots = Partial<Record<Tab, (ctx: ScreenContext) => React.ReactNode>>;

export type DemoRoleKey = 'supervisor' | 'dispatcher' | 'buyer' | 'driver';

export interface Workspace {
  tabs: { key: Tab; label: string; open: () => void }[];
  tab: Tab;
  connected: boolean;
  role: LoginResponse['user']['role'];
  modeLabel:string;
  switchMode? :()=>Promise<void>;
  switchDemoRole?: (role: DemoRoleKey) => Promise<void>;
  importManifest?: (input: unknown) => Promise<{ locations: number; shipments: number; requirements: number }>;
  client: UiClient;
  notify: (message: string) => void;
  refresh: () => Promise<void>;
  canReplan: boolean;
  reports: { subject: string; at: string; issue: string }[];
  logout: () => void;
  snapshot?: NetworkSnapshot;
  busy: boolean;
  replan: () => void;
  openPlan: (id: string) => void;
  children: React.ReactNode;
}
const landing = (role?: Session['user']['role']): Tab =>
  role === 'dispatcher' ? 'studio' : role === 'buyer' ? 'inventory' : 'overview';
interface Session {
  token: string;
  user: LoginResponse['user'];
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const STORAGE_KEY = 'sentinel.session';

function storage(): StorageLike | undefined {
  return (globalThis as unknown as { localStorage?: StorageLike }).localStorage;
}

export function AppShell({
  apiBase:initialBase,
  studio,
  tools,
  frame,
  screens,
  driverScreen,
  loginScreen,
}: {
  apiBase: string;
  studio?: (s: NetworkSnapshot, open: (id: string) => void) => React.ReactNode;
  frame?: (w: Workspace) => React.ReactNode;
  tools?: (tabs: { label: string; open: () => void }[]) => React.ReactNode;
  /** Optional richer per-tab implementations, resolved before the shared RN screens. */
  screens?: ScreenSlots;
  driverScreen?: (props: {
    modeLabel: string;
    client: UiClient;
    name: string;
    logout: () => void;
    notify: (message: string) => void;
    switchMode?: () => Promise<void>;
    switchDemoRole?: (role: DemoRoleKey) => Promise<void>;
  }) => React.ReactNode;
  loginScreen?: (props: LoginScreenProps) => React.ReactNode;
}) {
  const [apiBase,setBase]=useState(initialBase);
  const [environment,setEnvironment]=useState<Awaited<ReturnType<UiClient['authOptions']>>>();
  const { width } = useWindowDimensions();
  const compact = width < 1240;
  const [session, setSession] = useState<Session | undefined>(() => {
    try {
      const raw = storage()?.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Session) : undefined;
    } catch {
      return undefined;
    }
  });
  const [snapshot, setSnapshot] = useState<NetworkSnapshot | undefined>();
  const [tab, setTab] = useState<Tab>(() => landing(session?.user.role));
  const [demo, setDemo] = useState(false);
  const [reports, setReports] = useState<{ subject: string; issue: string; at: string }[]>([]);
  const driver = session?.user.role === 'driver';
  const epoch = useRef(0);
  const [focusPlanId, setFocusPlanId] = useState<string | undefined>();
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | undefined>();
  const [cycleBusy, setCycleBusy] = useState(false);
  const [busyPlanId, setBusyPlanId] = useState<string | undefined>();
  const [busyIncidentId, setBusyIncidentId] = useState<string | undefined>();
  const [toast, setToast] = useState<string | undefined>();
  const [connected, setConnected] = useState(false);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(undefined), 5200);
  }, []);

  const client: UiClient = useMemo(() => createHttpClient(apiBase, () => session?.token), [apiBase, session?.token]);

  useEffect(() => {
    let live = true;
    client
      .authOptions()
      .then((options) => {
        if(live){setEnvironment(options);setDemo(options.demo===true)}
      })
      .catch(() => {
        if (live) setDemo(false);
      });
    return () => {
      live = false;
    };
  }, [client]);
  const refresh = useCallback(async () => {
    if (!session || driver) return;
    const id = epoch.current;
    try {
      const data = await client.snapshot();
      if (id !== epoch.current) return;
      setSnapshot(data);
      if (session.user.permissions.includes('audit:read') || session.user.permissions.includes('admin')) {
        const audit = await client.audit().catch(() => undefined);
        if (id === epoch.current && audit)
          setReports(
            audit.entries
              .filter((e) => e.action === 'driver.issue')
              .sort((a, b) => b.at.localeCompare(a.at))
              .slice(0, 5)
              .map((e) => ({ at: e.at, subject: e.subject, issue: e.detail?.issue ?? 'Driver report' })),
          );
      }
    } catch (error) {
      if (id !== epoch.current) return;
      if (error instanceof Error && error.message === 'authentication required') {
        storage()?.removeItem(STORAGE_KEY);
        setSession(undefined);
        setSnapshot(undefined);
        setTab('overview');
      } else notify(error instanceof Error ? error.message : 'Snapshot failed');
    }
  }, [client, session, notify]);

  useEffect(() => {
    void refresh();
    if (!session || driver) return;
    const timer = setInterval(() => void refresh(), 15_000);
    return () => clearInterval(timer);
  }, [refresh, session]);

  useEffect(() => {
    if (!session || driver) {
      setConnected(false);
      return;
    }
    const wsBase = apiBase.replace(/^http/, 'ws');
    let socket: WebSocket | undefined;
    try {
      socket = new WebSocket(`${wsBase}/ws?token=${encodeURIComponent(session.token)}`);
      socket.onopen = () => setConnected(true);
      socket.onclose = () => setConnected(false);
      socket.onerror = () => setConnected(false);
      socket.onmessage = (event) => {
        try {
          const message = JSON.parse(String(event.data)) as { type?: string };
          if (message.type && message.type !== 'hello') void refresh();
        } catch {
          /* ignore malformed push */
        }
      };
    } catch {
      setConnected(false);
    }
    return () => socket?.close();
  }, [apiBase, session, refresh]);

  const demoLogin = async (nextRole: DemoRoleKey) => {
    setLoginBusy(true);
    setLoginError(undefined);
    try {
      const response = await client.demoLogin(nextRole);
      storage()?.setItem(STORAGE_KEY, JSON.stringify(response));
      epoch.current++;
      setReports([]);
      setSnapshot(undefined);
      setTab(landing(response.user.role));
      setSession({ token: response.token, user: response.user });
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Demo sign-in failed');
    } finally {
      setLoginBusy(false);
    }
  };

  const login = async (email: string, password: string) => {
    setLoginBusy(true);
    setLoginError(undefined);
    try {
      const response = await client.login(email, password);
      storage()?.setItem(STORAGE_KEY, JSON.stringify(response));
      epoch.current++;
      setReports([]);
      setSnapshot(undefined);
      setTab(landing(response.user.role));
      setSession({ token: response.token, user: response.user });
    } catch (error) {
      setLoginError(error instanceof Error ? error.message : 'Login failed');
    } finally {
      setLoginBusy(false);
    }
  };

  const logout = () => {
    epoch.current++;
    setReports([]);
    setToast(undefined);
    storage()?.removeItem(STORAGE_KEY);
    setTab('overview');
    setFocusPlanId(undefined);
    setSession(undefined);
    setSnapshot(undefined);
  };

  const replan = async () => {
    setCycleBusy(true);
    try {
      await client.cycle();
      await refresh();
      notify('Recovery plans updated.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Cycle failed');
    } finally {
      setCycleBusy(false);
    }
  };

  const planAction = async (planId: string, action: PlanAction) => {
    setBusyPlanId(planId);
    setTab('plans');
    try {
      if (action === 'validate') {
        const result = await client.validate(planId);
        notify(
          result.validation?.passed
            ? 'Independent validator: PASS. Reservation unlocked.'
            : `Validator rejected: ${result.validation?.violations?.[0]?.code ?? 'see gates'}`,
        );
      } else if (action === 'reserve') {
        const result = await client.reserve(planId);
        notify(
          result.reservation.status === 'reserved'
            ? 'Resources reserved.'
            : `Reservation rejected: ${result.reservation.reason ?? 'conflict'}`,
        );
      } else if (action === 'authorize') {
        const result = await client.authorize(planId);
        notify(`Authorization ${result.authorization.decision}: ${result.authorization.reason}`);
      } else if (action === 'dispatch') {
        const result = await client.dispatch(planId);
        notify(`${result.intents.length} simulated dispatches.`);
      } else {
        await client.execute(planId);
        notify('Simulation complete. Check demand for receipts.');
      }
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Command failed');
    } finally {
      setBusyPlanId(undefined);
    }
  };

  const acknowledge = async (incidentId: string) => {
    setBusyIncidentId(incidentId);
    try {
      await client.acknowledge(incidentId);
      notify('Alert acknowledged.');
      await refresh();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Acknowledge failed');
    } finally {
      setBusyIncidentId(undefined);
    }
  };

  const modeLabel=environment?.mode==='live'?'Live Operations':environment?.mode==='simulation'?'Simulation':'Connecting';
  const switchMode=environment?.paired&&['admin','supervisor'].includes(session?.user.role??'')?async()=>{
    try{
      const target=await client.switchEnvironment();
      logout();
      if(Platform.OS==='web')window.location.assign(target.origin+'/#enter');
      else{setEnvironment(undefined);setDemo(false);setBase(target.origin)}
    }catch(error){notify(error instanceof Error?error.message:'Environment unavailable')}
  }:undefined;
  const importManifest =
    environment?.mode === 'live' && ['supervisor', 'admin'].includes(session?.user.role ?? '')
      ? async (input: unknown) => {
          const result = await client.manifest(input);
          await refresh();
          notify(`Imported ${result.locations} locations, ${result.shipments} shipments, ${result.requirements} requirements.`);
          return result;
        }
      : undefined;
  const switchDemoRole = demo ? demoLogin : undefined;
  const switchEnvFromLogin =
    environment?.otherOrigin
      ? () => {
          if (Platform.OS === 'web') window.location.assign(environment.otherOrigin!);
          else {
            setEnvironment(undefined);
            setDemo(false);
            setBase(environment.otherOrigin!);
          }
        }
      : undefined;
  if (driver && session) {
    return driverScreen ? (
      driverScreen({ modeLabel, client, name: session.user.name, logout, notify, switchMode, switchDemoRole })
    ) : (
      <DeliveryScreen modeLabel={modeLabel} client={client} name={session.user.name} logout={logout} />
    );
  }
  if (!session) {
    const loginProps: LoginScreenProps = {
      modeLabel,
      demo,
      onLogin: login,
      onDemoLogin: demo ? demoLogin : undefined,
      onSwitchEnv: switchEnvFromLogin,
      busy: loginBusy,
      error: loginError,
    };
    return loginScreen ? loginScreen(loginProps) : <LoginScreen key={String(demo)} {...loginProps} />;
  }

  let tabs: { key: Tab; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'requirements', label: 'Demand' },
    { key: 'shipments', label: 'Shipments' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'plans', label: 'Recovery' },
    { key: 'alerts', label: 'Alerts' },
  ];
  if (studio || Platform.OS !== 'web') tabs.splice(3, 0, { key: 'studio', label: 'Explore' });
  if (environment?.mode==='simulation'&&session.user.permissions.includes('simulator:run')) tabs.push({ key: 'simulation', label: 'Demo' });
  const order: Tab[] | undefined =
    session.user.role === 'dispatcher'
      ? ['studio', 'shipments', 'alerts', 'plans', 'requirements']
      : session.user.role === 'buyer'
        ? ['inventory', 'alerts', 'shipments', 'plans', 'requirements']
        : undefined;
  if (order) tabs = order.flatMap((key) => tabs.filter((t) => t.key === key));
  const navigation = (
    <Row style={{ gap: compact ? 3 : 6 }}>
      {tabs.map((item) => (
        <Pressable
          accessibilityRole="tab"
          accessibilityState={{ selected: item.key === tab }}
          key={item.key}
          onPress={() => {
            setFocusPlanId(undefined);
            setTab(item.key);
          }}
          style={[styles.tab, item.key === tab && styles.tabActive]}
        >
          <T style={{ fontWeight: '500', fontSize: 13, color: item.key === tab ? colors.lime : colors.muted }}>
            {item.key === 'studio' && session.user.role === 'dispatcher'
              ? 'Fleet Control'
              : item.key === 'inventory' && session.user.role === 'buyer'
                ? 'Inventory Operations'
                : item.key === 'overview' && session.user.role === 'supervisor'
                  ? 'Command Center'
                  : item.label}
          </T>
        </Pressable>
      ))}
      {Platform.OS === 'web' && ['supervisor', 'admin'].includes(session.user.role) && (
        <Pressable
          accessibilityRole="link"
          style={styles.tab}
          onPress={() => {
            window.location.search = '?remote=assurance';
          }}
        >
          <T style={{ fontSize: 13, color: colors.muted }}>Assurance ↗</T>
        </Pressable>
      )}
    </Row>
  );
  const body = (
    <View style={styles.body}>
      {!snapshot ? (
        <View style={styles.loading}>
          <T variant="label">Synchronising ledger</T>
          <T variant="small">Loading…</T>
        </View>
      ) : snapshot.mode==='live'&&!snapshot.locations.length&&!screens?.[tab] ? (
        <View style={styles.loading}><T>No operational records yet</T><T variant="small">Import locations and stock to start monitoring.</T></View>
      ) : screens?.[tab] ? (
        screens[tab]({
          snapshot,
          role: session.user.role,
          permissions: session.user.permissions,
          client,
          tab,
          busy: cycleBusy,
          busyPlanId,
          busyIncidentId,
          focusPlanId,
          replan,
          openPlan: (id) => {
            setFocusPlanId(id);
            setTab('plans');
          },
          openTab: (next) => {
            setFocusPlanId(undefined);
            setTab(next);
          },
          planAction,
          acknowledge,
          notify,
          refresh,
        })
      ) : tab === 'studio' ? (
        studio ? (
          studio(snapshot, (id) => {
            setFocusPlanId(id);
            setTab('plans');
          })
        ) : (
          <NetworkScreen
            s={snapshot}
            open={(id) => {
              setFocusPlanId(id);
              setTab('plans');
            }}
          />
        )
      ) : tab === 'overview' ? (
        <OverviewScreen
          snapshot={snapshot}
          busy={cycleBusy}
          onReplan={session.user.permissions.includes('plan:replan') ? replan : undefined}
          onOpenPlan={(plan: RecoveryPlan) => {
            setFocusPlanId(plan.id);
            setTab('plans');
          }}
          onOpenAlerts={() => setTab('alerts')}
        />
      ) : tab === 'simulation' ? (
        <SimulationScreen client={client} refresh={refresh} snapshot={snapshot} />
      ) : tab === 'inventory' ? (
        <InventoryScreen snapshot={snapshot} />
      ) : tab === 'requirements' ? (
        <RequirementsScreen snapshot={snapshot} />
      ) : tab === 'plans' ? (
        <PlansScreen
          permissions={session.user.permissions}
          snapshot={snapshot}
          busyPlanId={busyPlanId}
          focusPlanId={focusPlanId}
          onAction={planAction}
        />
      ) : tab === 'shipments' ? (
        <ShipmentsScreen snapshot={snapshot} />
      ) : (
        <AlertsScreen supervisor={['supervisor','admin'].includes(session.user.role)} snapshot={snapshot} busyId={busyIncidentId} onAck={acknowledge} />
      )}
    </View>
  );
  return (
    <View style={styles.root}>
      {frame ? (
        frame({
          tabs: tabs.map((t) => ({
            ...t,
            open: () => {
              setFocusPlanId(undefined);
              setTab(t.key);
            },
          })),
          tab,
          connected,
          role: session.user.role,
          reports,modeLabel,switchMode,switchDemoRole,importManifest,
          client,
          notify,
          refresh,
          canReplan: session.user.permissions.includes('plan:replan'),
          logout,
          snapshot,
          busy: cycleBusy,
          replan,
          openPlan: (id) => {
            setFocusPlanId(id);
            setTab('plans');
          },
          children: body,
        })
      ) : (
        <>
          <View style={styles.header}>
            <Brand />
            {!compact && navigation}
            <Row style={{ gap: 12 }}>
              <View
                accessibilityLabel={connected ? 'Connected' : 'Polling'}
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: 5,
                  backgroundColor: connected ? colors.teal : colors.amber,
                }}
              />
              {tools?.(tabs.map((t) => ({ label: t.label, open: () => setTab(t.key) })))}
              {!compact && (
                <T variant="small">{session.user.role === 'buyer' ? 'Warehouse Manager' : session.user.role}</T>
              )}
              <Button label="Sign out" variant="quiet" compact onPress={logout} />
            </Row>
          </View>
          <Row style={{paddingHorizontal:16,backgroundColor:colors.panel,justifyContent:'space-between'}}>
           <T variant="small">{modeLabel}</T>
           {switchMode&&<Button compact label="Switch environment" onPress={switchMode}/>}
          </Row>
          {compact && (
            <View style={{ backgroundColor: colors.panel, padding: 8 }}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {navigation}
              </ScrollView>
            </View>
          )}
          {body}
        </>
      )}

      {toast ? (
        <View style={styles.toast}>
          <View style={styles.toastDot} />
          <T variant="small" style={{ color: colors.text, flexShrink: 1 }}>
            {toast}
          </T>
          <Button label="Dismiss" variant="quiet" compact onPress={() => setToast(undefined)} />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg, minHeight: '100%' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    backgroundColor: colors.panel,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSoft,
  },
  tab: { paddingHorizontal: 10, paddingVertical: 10, borderRadius: 8 },
  tabActive: { backgroundColor: colors.accentSoft },
  body: { flex: 1, minHeight: 0, width: '100%', alignSelf: 'center' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6, padding: space.xxl },
  toast: {
    position: 'absolute',
    bottom: 18,
    right: 18,
    left: 18,
    maxWidth: 620,
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.raised,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  toastDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.lime },
});
